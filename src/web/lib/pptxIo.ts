import { Platform } from 'react-native';
import { runWithConcurrency } from './concurrency';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  buildTemplateMediaFolder,
  mediaBaseUrl,
  resolveMediaUrl,
  uploadTemplateMediaBytes,
} from './mediaUpload';
import { getOfflineMediaUriMap } from './offlineMediaStore';
import { collectTemplateMediaUrls } from './offlineMediaUtils';
import { formatSongSlidePitchDisplay } from './pitch';
import {
  base64ToUint8Array,
  buildPresentationPptxBytes,
  buildTemplateDraftFromPptx,
  buildTemplatePptxBytes,
  parsePptxBytes,
  type PptxExportMedia,
  type PptxMediaLoader,
  type PptxSongSlideData,
} from './pptxCodec';
import type { PresentationSession, PresentationTemplate } from './presentation';
import { apiBaseUrl, fetchSong, type Song } from './songs';
import type { NormalizedTemplateDraft } from './templateLayout';

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const PPTX_UTI = 'org.openxmlformats.presentationml.presentation';
const MAX_EXPORT_MEDIA_BYTES = 25 * 1024 * 1024;

function shortHash(value: string): string {
  let hash = 0;
  const clean = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (let i = 0; i < clean.length; i += 1) {
    hash = ((hash << 5) - hash) + clean.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36).slice(0, 8) || 'pptx';
}

function sanitizePptxFilename(rawName: string): string {
  const base = rawName
    .trim()
    .replace(/\.pptx$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return `${base || 'presentation'}.pptx`;
}

function isCrossOriginUrl(url: string): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const parsed = new URL(url, window.location.href);
    const apiOrigin = new URL(apiBaseUrl, window.location.href).origin;
    const mediaOrigin = mediaBaseUrl ? new URL(mediaBaseUrl, window.location.href).origin : '';
    return (
      parsed.origin !== window.location.origin &&
      parsed.origin !== apiOrigin &&
      (!mediaOrigin || parsed.origin !== mediaOrigin)
    );
  } catch {
    return false;
  }
}

export async function createPptxMediaLoader(urls: readonly string[] = []): Promise<PptxMediaLoader> {
  const offlineMap = urls.length > 0
    ? await getOfflineMediaUriMap(urls).catch(() => new Map<string, string>())
    : new Map<string, string>();

  return async (rawUrl: string): Promise<PptxExportMedia | null> => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;

    // Inline data URL
    if (trimmed.startsWith('data:')) {
      const commaIdx = trimmed.indexOf(',');
      if (commaIdx === -1) return null;
      const meta = trimmed.slice(5, commaIdx);
      if (!meta.includes(';base64')) return null;
      const mimeType = meta.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
      const bytes = base64ToUint8Array(trimmed.slice(commaIdx + 1));
      if (bytes.length === 0 || bytes.length > MAX_EXPORT_MEDIA_BYTES) return null;
      return { bytes, mimeType };
    }

    const resolvedUrl = resolveMediaUrl(trimmed, apiBaseUrl, mediaBaseUrl);
    if (!resolvedUrl || resolvedUrl.startsWith('#')) return null;
    if (/youtube\.com|youtu\.be/i.test(resolvedUrl)) return null;

    // Check offline cached file first
    const offlineUri = offlineMap.get(trimmed) ?? offlineMap.get(resolvedUrl);
    if (offlineUri && !offlineUri.startsWith('http')) {
      try {
        if (offlineUri.startsWith('data:')) {
          const commaIdx = offlineUri.indexOf(',');
          const meta = offlineUri.slice(5, commaIdx);
          const mimeType = meta.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
          const bytes = base64ToUint8Array(offlineUri.slice(commaIdx + 1));
          if (bytes.length > 0 && bytes.length <= MAX_EXPORT_MEDIA_BYTES) {
            return { bytes, mimeType };
          }
        } else if (Platform.OS !== 'web') {
          const file = new File(offlineUri);
          if (file.exists) {
            const bytes = await file.bytes();
            if (bytes.length > 0 && bytes.length <= MAX_EXPORT_MEDIA_BYTES) {
              const ext = offlineUri.split('.').pop()?.toLowerCase();
              return { bytes, mimeType: 'application/octet-stream', ext };
            }
          }
        }
      } catch {
        // Fall through to network fetch.
      }
    }

    const fetchUrl = isCrossOriginUrl(resolvedUrl)
      ? `${apiBaseUrl}/offline/proxy-media?url=${encodeURIComponent(resolvedUrl)}`
      : resolvedUrl;

    try {
      const response = await fetch(fetchUrl);
      if (!response.ok) return null;
      const mimeType = (response.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.length === 0 || bytes.length > MAX_EXPORT_MEDIA_BYTES) return null;
      let ext: string | undefined;
      try {
        const pathname = new URL(resolvedUrl).pathname;
        const candidate = pathname.split('.').pop()?.toLowerCase();
        if (candidate && /^[a-z0-9]{2,5}$/.test(candidate)) ext = candidate;
      } catch {
        // Ignore URL parse failures.
      }
      return { bytes, mimeType, ext };
    } catch {
      return null;
    }
  };
}

export async function savePptxFile(
  bytes: Uint8Array,
  rawName: string,
  dialogTitle: string,
): Promise<string> {
  const filename = sanitizePptxFilename(rawName);

  if (Platform.OS === 'web') {
    const blob = new Blob([bytes as BlobPart], { type: PPTX_MIME });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return filename;
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(bytes);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: PPTX_MIME,
      dialogTitle,
      UTI: PPTX_UTI,
    });
  }
  return filename;
}

export interface ImportedPptxTemplateResult {
  draft: NormalizedTemplateDraft;
  slideCount: number;
  uploadedMediaCount: number;
  failedMediaCount: number;
}

/**
 * Lets the user pick a `.pptx` file, parses its slides & assets, uploads extracted
 * media to R2 storage, and returns an unsaved `NormalizedTemplateDraft` ready for editing.
 */
export async function pickAndImportPptxTemplate(options?: {
  centerIds?: number[];
  onProgress?: (step: 'parsing' | 'uploading', current?: number, total?: number) => void;
}): Promise<ImportedPptxTemplateResult | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === 'web' ? ['.pptx', PPTX_MIME] : '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) {
    return null;
  }

  const asset = result.assets[0];
  const fileName = asset.name || 'imported.pptx';
  if (!fileName.toLowerCase().endsWith('.pptx') && asset.mimeType !== PPTX_MIME) {
    throw new Error('Please select a PowerPoint (.pptx) file.');
  }

  options?.onProgress?.('parsing');
  let bytes: Uint8Array;
  if (Platform.OS === 'web') {
    if (asset.file) {
      bytes = new Uint8Array(await asset.file.arrayBuffer());
    } else {
      const response = await fetch(asset.uri);
      bytes = new Uint8Array(await response.arrayBuffer());
    }
  } else {
    bytes = await new File(asset.uri).bytes();
  }

  const parsed = await parsePptxBytes(bytes);
  const templateName = fileName.replace(/\.pptx$/i, '').trim() || 'Imported Template';
  const folder = buildTemplateMediaFolder(null, shortHash(fileName), templateName);

  const mediaEntries = Array.from(parsed.media.values());
  const mediaUrlMap = new Map<string, string>();
  let uploadedMediaCount = 0;
  let failedMediaCount = 0;
  let completed = 0;

  if (mediaEntries.length > 0) {
    options?.onProgress?.('uploading', 0, mediaEntries.length);
    await runWithConcurrency(mediaEntries, 3, async (entry) => {
      try {
        const uploaded = await uploadTemplateMediaBytes(
          entry.bytes,
          entry.filename,
          entry.mimeType,
          folder,
        );
        mediaUrlMap.set(entry.filename, uploaded.url);
        uploadedMediaCount += 1;
      } catch {
        failedMediaCount += 1;
      } finally {
        completed += 1;
        options?.onProgress?.('uploading', completed, mediaEntries.length);
      }
    });
  }

  const draft = buildTemplateDraftFromPptx(parsed, {
    templateName,
    fileName,
    mediaUrlMap,
    centerIds: options?.centerIds ?? [],
  });

  return {
    draft,
    slideCount: draft.slides.length,
    uploadedMediaCount,
    failedMediaCount,
  };
}

export async function exportTemplateToPptx(
  template: PresentationTemplate,
  options?: { dialogTitle?: string },
): Promise<string> {
  const mediaUrls = collectTemplateMediaUrls([template], apiBaseUrl, mediaBaseUrl);
  const loadMedia = await createPptxMediaLoader(mediaUrls);
  const bytes = await buildTemplatePptxBytes(template, { loadMedia });
  return savePptxFile(bytes, template.name || 'Template', options?.dialogTitle || template.name || 'Export PowerPoint');
}

export async function exportPresentationToPptx(
  session: PresentationSession,
  options: {
    template: PresentationTemplate | null;
    songsById?: ReadonlyMap<string, Song>;
    labels: {
      currentPrefix: string;
      nextPrefix: string;
      gentsLabel: string;
      ladiesLabel: string;
      dialogTitle: string;
    };
  },
): Promise<string> {
  const songsMap = new Map<string, Song>(options.songsById ? Array.from(options.songsById.entries()) : []);
  const missingSongIds = Array.from(
    new Set(
      session.items
        .map((item) => item.songId)
        .filter((id): id is string => Boolean(id) && !songsMap.has(id)),
    ),
  );

  await runWithConcurrency(missingSongIds, 4, async (songId) => {
    try {
      const song = await fetchSong(songId);
      songsMap.set(songId, song);
    } catch {
      // Allow partial exports even if a song cannot be fetched.
    }
  });

  const songs: PptxSongSlideData[] = session.items.map((item, idx) => {
    const song = songsMap.get(item.songId);
    const nextItem = session.items[idx + 1];
    const nextSong = nextItem ? songsMap.get(nextItem.songId) : undefined;
    const pitchDisplay = formatSongSlidePitchDisplay({
      singerName: item.singerName,
      pitch: item.pitch,
      refGents: song?.refGents,
      refLadies: song?.refLadies,
      gentsLabel: options.labels.gentsLabel,
      ladiesLabel: options.labels.ladiesLabel,
    });
    const currentParts = [pitchDisplay.singerLabel, pitchDisplay.pitchLabel].filter(Boolean);
    const bottomLeftText = currentParts.length > 0
      ? `${options.labels.currentPrefix} ${currentParts.join(' - ')}`
      : undefined;

    const nextPitchDisplay = nextItem
      ? formatSongSlidePitchDisplay({
          singerName: nextItem.singerName,
          pitch: nextItem.pitch,
          refGents: nextSong?.refGents,
          refLadies: nextSong?.refLadies,
          gentsLabel: options.labels.gentsLabel,
          ladiesLabel: options.labels.ladiesLabel,
        })
      : {};
    const nextParts = nextItem
      ? [nextSong?.name || nextItem.songName, nextPitchDisplay.singerLabel, nextPitchDisplay.pitchLabel].filter(Boolean)
      : [];
    const bottomRightText = nextParts.length > 0
      ? `${options.labels.nextPrefix} ${nextParts.join(' - ')}`
      : undefined;

    return {
      title: song?.name || item.songName || '',
      lyrics: song?.lyrics || '',
      meaning: song?.meaning || '',
      bottomLeftText,
      bottomRightText,
    };
  });

  const mediaUrls = options.template
    ? collectTemplateMediaUrls([options.template], apiBaseUrl, mediaBaseUrl)
    : [];
  const loadMedia = await createPptxMediaLoader(mediaUrls);
  const bytes = await buildPresentationPptxBytes({
    sessionName: session.name || 'Presentation',
    template: options.template,
    songs,
    loadMedia,
  });
  return savePptxFile(bytes, session.name || 'Presentation', options.labels.dialogTitle);
}
