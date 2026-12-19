import { kvStorage } from './kvStorage';
import { mediaBaseUrl } from './mediaUpload';
import { cacheMediaUrl, getOfflineMediaUriMap, pruneOfflineMedia } from './offlineMediaStore';
import {
  collectTemplateMediaUrls,
  isLargeMediaUrl,
  rewriteTemplateMediaUrls,
} from './offlineMediaUtils';
import {
  fetchPresentationSession,
  fetchPresentationSessions,
  fetchPresentationTemplates,
  filterTemplatesForUser,
  resolveSessionTemplate,
  type PresentationTemplate,
  type TemplateAccessUser,
} from './presentation';
import { apiBaseUrl, fetchSong } from './songs';

const OFFLINE_PRESENTATIONS_INDEX_KEY = 'sai-bhajans:offline:presentations:v1';

export interface OfflinePresentationRecord {
  sessionId: string;
  sessionName: string;
  savedAt: string;
  songCount: number;
  mediaCount: number;
  failedMediaCount: number;
  mediaUrls: string[];
}

export interface OfflineDownloadProgress {
  sessionId: string;
  phase: 'session' | 'songs' | 'templates' | 'media';
  completed: number;
  total: number;
}

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let nextIndex = 0;
  const workerCount = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const current = nextIndex;
        nextIndex += 1;
        if (current >= items.length) break;
        await worker(items[current], current);
      }
    }),
  );
}

/** Reads the index of presentations saved for offline playback. */
export async function getOfflinePresentationMap(): Promise<Record<string, OfflinePresentationRecord>> {
  try {
    const raw = await kvStorage.getItem(OFFLINE_PRESENTATIONS_INDEX_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    return parsed as Record<string, OfflinePresentationRecord>;
  } catch {
    return {};
  }
}

async function saveOfflinePresentationMap(
  map: Record<string, OfflinePresentationRecord>,
): Promise<void> {
  await kvStorage.setItem(OFFLINE_PRESENTATIONS_INDEX_KEY, JSON.stringify(map));
}

/**
 * Downloads and caches a presentation's session details, full song lyrics/meanings,
 * accessible templates, and referenced media files for offline playback.
 */
export async function takePresentationOffline(
  sessionId: string,
  options?: {
    user?: TemplateAccessUser | null;
    onProgress?: (progress: OfflineDownloadProgress) => void;
  },
): Promise<OfflinePresentationRecord> {
  const onProgress = options?.onProgress;

  if (typeof navigator !== 'undefined') {
    void navigator.storage?.persist?.().catch(() => undefined);
  }

  onProgress?.({ sessionId, phase: 'session', completed: 0, total: 1 });
  const session = await fetchPresentationSession(sessionId, { forceRefresh: true });
  void fetchPresentationSessions().catch(() => undefined);
  onProgress?.({ sessionId, phase: 'session', completed: 1, total: 1 });

  const songIds = Array.from(new Set(session.items.map((item) => item.songId).filter(Boolean)));
  let songsDone = 0;
  onProgress?.({ sessionId, phase: 'songs', completed: 0, total: songIds.length });
  await runWithConcurrency(songIds, 4, async (songId) => {
    await fetchSong(songId, { forceRefresh: true });
    songsDone += 1;
    onProgress?.({ sessionId, phase: 'songs', completed: songsDone, total: songIds.length });
  });

  onProgress?.({ sessionId, phase: 'templates', completed: 0, total: 1 });
  const allTemplates = await fetchPresentationTemplates({ forceRefresh: true });
  const accessibleTemplates = filterTemplatesForUser(allTemplates, options?.user ?? null);
  // Use the presentation's templateId (or global default) to determine which template's media to download
  const sessionTemplate = resolveSessionTemplate(session.templateId, accessibleTemplates);
  onProgress?.({ sessionId, phase: 'templates', completed: 1, total: 1 });

  const mediaUrls = sessionTemplate
    ? collectTemplateMediaUrls([sessionTemplate], apiBaseUrl, mediaBaseUrl)
    : [];
  const smallMediaUrls = mediaUrls.filter((url) => !isLargeMediaUrl(url));
  const largeMediaUrls = mediaUrls.filter((url) => isLargeMediaUrl(url));
  const cachedUrls: string[] = [];
  let failedMediaCount = 0;
  let mediaDone = 0;
  onProgress?.({ sessionId, phase: 'media', completed: 0, total: mediaUrls.length });

  const downloadOneMedia = async (url: string) => {
    try {
      await cacheMediaUrl(url);
      cachedUrls.push(url);
    } catch {
      failedMediaCount += 1;
    } finally {
      mediaDone += 1;
      onProgress?.({ sessionId, phase: 'media', completed: mediaDone, total: mediaUrls.length });
    }
  };

  await runWithConcurrency(smallMediaUrls, 3, downloadOneMedia);
  await runWithConcurrency(largeMediaUrls, 1, downloadOneMedia);

  const record: OfflinePresentationRecord = {
    sessionId,
    sessionName: session.name,
    savedAt: new Date().toISOString(),
    songCount: songIds.length,
    mediaCount: cachedUrls.length,
    failedMediaCount,
    mediaUrls: cachedUrls,
  };

  const currentMap = await getOfflinePresentationMap();
  const nextMap = { ...currentMap, [sessionId]: record };
  await saveOfflinePresentationMap(nextMap);
  return record;
}

/** Removes a presentation from the offline index and prunes unreferenced cached media files. */
export async function removePresentationOffline(
  sessionId: string,
): Promise<Record<string, OfflinePresentationRecord>> {
  const currentMap = await getOfflinePresentationMap();
  if (!(sessionId in currentMap)) return currentMap;
  const nextMap = { ...currentMap };
  delete nextMap[sessionId];
  await saveOfflinePresentationMap(nextMap);

  const keepUrls = new Set<string>();
  for (const entry of Object.values(nextMap)) {
    for (const url of entry.mediaUrls || []) {
      keepUrls.add(url);
    }
  }
  await pruneOfflineMedia(keepUrls);
  return nextMap;
}

/** Rewrites a template's media URLs to locally cached offline URIs when available. */
export async function resolveTemplateForOffline(
  template: PresentationTemplate | null,
): Promise<PresentationTemplate | null> {
  if (!template) return null;
  const urls = collectTemplateMediaUrls([template], apiBaseUrl, mediaBaseUrl);
  if (urls.length === 0) return template;
  const uriMap = await getOfflineMediaUriMap(urls);
  if (uriMap.size === 0) return template;
  return rewriteTemplateMediaUrls(template, uriMap, apiBaseUrl, mediaBaseUrl);
}
