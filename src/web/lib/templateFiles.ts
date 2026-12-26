import { apiAuthHeaders } from './apiAuth';
import type { PresentationAudioOverlay, PresentationTemplateSlide } from './presentation';
import { normalizeDownloadableMediaUrl } from './offlineMediaUtils';
import { appCache, CACHE_KEYS, CACHE_TTLS, fetchConditionalJson } from './cache';
import { apiBaseUrl } from './songs';
import { mediaBaseUrl } from './mediaUpload';

/** A media resource stored in R2, as returned by GET /media?prefix=... */
export interface TemplateMediaObject {
  key: string;
  url?: string;
  size?: number;
  uploaded?: string | null;
  contentType?: string | null;
}

export type TemplateMediaType = 'image' | 'video' | 'audio' | 'unknown';

/** Kind of slide element that references a media URL. */
export type SlideMediaElementKind = 'background' | 'image' | 'video' | 'audio' | 'backgroundAudio';

/** Identifies the slide element that uses a media URL. */
export interface SlideMediaElementRef {
  kind: SlideMediaElementKind;
  /** 1-based position within the slide's array of that element kind. */
  index?: number;
  /** 1-based slide number where the element sits. */
  slide: number;
}

/** A media URL referenced by a slide, with the 1-based slide numbers that use it. */
export interface SlideMediaRef {
  id: string;
  rawUrl: string;
  name: string;
  url: string;
  internal: boolean;
  key: string | null;
  mediaType: TemplateMediaType;
  slides: number[];
  elements: SlideMediaElementRef[];
}

/** One row in the Files tab table (internal or external). */
export interface TemplateFileRow {
  id: string;
  name: string;
  url: string;
  /** URL shown in the table: relative path for internal files, full URL for external resources. */
  displayUrl: string;
  key: string | null;
  internal: boolean;
  mediaType: TemplateMediaType;
  used: boolean;
  slides: number[];
  elements: SlideMediaElementRef[];
  canDelete: boolean;
  size?: number;
  contentType?: string | null;
}

export interface MediaLocationOptions {
  apiBase?: string;
  mediaBase?: string;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function encodeMediaKey(key: string): string {
  return key
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function stripMediaPrefix(pathname: string): string | null {
  const normalized = pathname.replace(/^\/api(?=\/(?:media|pptx-media)\/)/, '');
  if (normalized.startsWith('/media/')) {
    return safeDecode(normalized.slice('/media/'.length).replace(/\/+$/, ''));
  }
  if (normalized.startsWith('/pptx-media/')) {
    const rest = safeDecode(normalized.slice('/pptx-media/'.length).replace(/\/+$/, ''));
    return rest ? `pptx-media/${rest}` : null;
  }
  return null;
}

/**
 * Returns the R2 media key when the URL points at our server's media storage
 * (`/media/*`, `/pptx-media/*`, the API origin, or the public media base URL).
 * Returns null for external URLs.
 */
export function getMediaKeyFromUrl(
  rawUrl: string,
  options: MediaLocationOptions = {},
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const apiBase = (options.apiBase ?? apiBaseUrl).replace(/\/+$/, '');
  const mediaBase = (options.mediaBase ?? mediaBaseUrl).replace(/\/+$/, '');

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return stripMediaPrefix(trimmed.split(/[?#]/, 1)[0]) || null;
  }

  if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('//')) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed);
  } catch {
    return null;
  }

  if (mediaBase) {
    try {
      const publicBase = new URL(mediaBase);
      const basePath = publicBase.pathname.replace(/\/+$/, '');
      if (parsed.origin === publicBase.origin) {
        const prefix = basePath ? `${basePath}/` : '/';
        if (parsed.pathname.startsWith(prefix)) {
          const rest = parsed.pathname.slice(prefix.length).replace(/\/+$/, '');
          const key = safeDecode(rest);
          return key || null;
        }
      }
    } catch {
      // Ignore malformed media base URL.
    }
  }

  if (apiBase) {
    try {
      if (parsed.origin === new URL(apiBase).origin) {
        return stripMediaPrefix(parsed.pathname);
      }
    } catch {
      // Ignore malformed API base URL.
    }
  }

  return null;
}

/** Returns true when a raw slide value looks like a loadable resource URL. */
export function isMediaResourceUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^(data|blob):/i.test(trimmed)) return false;
  return /^https?:\/\//i.test(trimmed) || trimmed.startsWith('//') || trimmed.startsWith('/');
}

function deriveExternalName(url: string, rawUrl: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) return safeDecode(last);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function detectTypeFromName(nameOrUrl: string): TemplateMediaType {
  const clean = nameOrUrl.split(/[?#]/, 1)[0].toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/.test(clean)) return 'image';
  if (/\.(mp4|webm|mov|m4v|avi|mkv)$/.test(clean)) return 'video';
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/.test(clean)) return 'audio';
  return 'unknown';
}

export function detectMediaTypeFromContentType(contentType: string | null | undefined): TemplateMediaType {
  const normalized = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (normalized.startsWith('image/')) return 'image';
  if (normalized.startsWith('video/')) return 'video';
  if (normalized.startsWith('audio/')) return 'audio';
  return 'unknown';
}

function resolveMediaRef(
  rawUrl: string,
  options: MediaLocationOptions,
  mediaType: TemplateMediaType,
): Omit<SlideMediaRef, 'slides' | 'rawUrl' | 'elements'> {
  const key = getMediaKeyFromUrl(rawUrl, options);
  if (key) {
    const url = normalizeDownloadableMediaUrl(
      rawUrl,
      options.apiBase ?? apiBaseUrl,
      options.mediaBase ?? mediaBaseUrl,
    );
    const segments = key.split('/').filter(Boolean);
    const name = safeDecode(segments[segments.length - 1] || key);
    return {
      id: `internal:${key}`,
      internal: true,
      key,
      mediaType: mediaType === 'unknown' ? detectTypeFromName(name) : mediaType,
      name,
      url,
    };
  }
  const url = normalizeDownloadableMediaUrl(
    rawUrl,
    options.apiBase ?? apiBaseUrl,
    options.mediaBase ?? mediaBaseUrl,
  );
  return {
    id: `external:${url}`,
    internal: false,
    key: null,
    mediaType: mediaType === 'unknown' ? detectTypeFromName(url) : mediaType,
    name: deriveExternalName(url, rawUrl),
    url,
  };
}

/**
 * Collects every unique media resource referenced by the template slides,
 * mapped to the 1-based slide numbers that use it.
 */
export function collectSlideMediaRefs(
  slides: PresentationTemplateSlide[],
  backgroundAudio: PresentationAudioOverlay | undefined,
  options: MediaLocationOptions = {},
): SlideMediaRef[] {
  const byId = new Map<string, SlideMediaRef>();
  const add = (
    rawUrl: unknown,
    mediaType: TemplateMediaType,
    slideNumber: number,
    element: SlideMediaElementRef,
  ) => {
    if (!isMediaResourceUrl(rawUrl)) return;
    const resolved = resolveMediaRef(rawUrl.trim(), options, mediaType);
    const existing = byId.get(resolved.id);
    if (existing) {
      if (existing.mediaType === 'unknown' && resolved.mediaType !== 'unknown') {
        existing.mediaType = resolved.mediaType;
      }
      if (!existing.slides.includes(slideNumber)) existing.slides.push(slideNumber);
      if (!existing.elements.some((item) => item.kind === element.kind && item.index === element.index && item.slide === element.slide)) {
        existing.elements.push(element);
      }
      return;
    }
    byId.set(resolved.id, {
      ...resolved,
      rawUrl: rawUrl.trim(),
      slides: [slideNumber],
      elements: [element],
    });
  };

  slides.forEach((slide, index) => {
    const slideNumber = index + 1;
    const background = slide.background;
    if (background && (background.type === 'image' || background.type === 'video')) {
      add(background.value, background.type, slideNumber, { kind: 'background', slide: slideNumber });
    }
    (slide.images || []).forEach((image, itemIndex) => {
      add(image?.url, 'image', slideNumber, { kind: 'image', index: itemIndex + 1, slide: slideNumber });
    });
    (slide.videos || []).forEach((video, itemIndex) => {
      add(video?.url, 'video', slideNumber, { kind: 'video', index: itemIndex + 1, slide: slideNumber });
    });
    (slide.audios || []).forEach((audio, itemIndex) => {
      add(audio?.url, 'audio', slideNumber, { kind: 'audio', index: itemIndex + 1, slide: slideNumber });
    });
  });

  if (backgroundAudio?.url && slides.length > 0) {
    for (let index = 0; index < slides.length; index += 1) {
      const slideNumber = index + 1;
      add(backgroundAudio.url, 'audio', slideNumber, { kind: 'backgroundAudio', slide: slideNumber });
    }
  }

  const refs = Array.from(byId.values());
  for (const ref of refs) ref.slides.sort((a, b) => a - b);
  return refs;
}

/** Builds one combined table of internal and external resources for the Files tab. */
export function buildTemplateFileRows(
  templateFolder: string,
  storedObjects: TemplateMediaObject[],
  refs: SlideMediaRef[],
  options: MediaLocationOptions = {},
): TemplateFileRow[] {
  const folder = templateFolder.trim().replace(/^\/+|\/+$/g, '');
  const folderPrefix = folder ? `${folder}/` : '';
  const refsByKey = new Map<string, SlideMediaRef>();
  for (const ref of refs) {
    if (ref.internal && ref.key) refsByKey.set(ref.key, ref);
  }

  const rows: TemplateFileRow[] = [];
  const seenKeys = new Set<string>();
  for (const object of storedObjects) {
    const key = object.key;
    if (!key || seenKeys.has(key)) continue;
    if (folderPrefix && !key.startsWith(folderPrefix)) continue;
    seenKeys.add(key);
    const ref = refsByKey.get(key);
    const used = Boolean(ref);
    const segments = key.split('/').filter(Boolean);
    const name = safeDecode(segments[segments.length - 1] || key);
    const contentMediaType = detectMediaTypeFromContentType(object.contentType);
    rows.push({
      id: `internal:${key}`,
      name,
      url: object.url || normalizeDownloadableMediaUrl(
        `/media/${encodeMediaKey(key)}`,
        options.apiBase ?? apiBaseUrl,
        options.mediaBase ?? mediaBaseUrl,
      ),
      displayUrl: `/media/${encodeMediaKey(key)}`,
      key,
      internal: true,
      mediaType: ref && ref.mediaType !== 'unknown'
        ? ref.mediaType
        : contentMediaType !== 'unknown'
          ? contentMediaType
          : detectTypeFromName(name),
      used,
      slides: ref ? [...ref.slides] : [],
      elements: ref ? [...ref.elements] : [],
      canDelete: !used,
      size: object.size,
      contentType: object.contentType ?? null,
    });
  }

  // Include internal files referenced by the slides but not present in the folder listing.
  for (const [key, ref] of refsByKey) {
    if (seenKeys.has(key)) continue;
    rows.push({
      id: `internal:${key}`,
      name: ref.name,
      url: ref.url,
      displayUrl: `/media/${encodeMediaKey(key)}`,
      key: null,
      internal: true,
      mediaType: ref.mediaType,
      used: true,
      slides: [...ref.slides],
      elements: [...ref.elements],
      canDelete: false,
    });
  }

  // External resources referenced by the slides.
  for (const ref of refs) {
    if (ref.internal) continue;
    rows.push({
      id: ref.id,
      name: ref.name,
      url: ref.url,
      displayUrl: ref.url,
      key: null,
      internal: false,
      mediaType: ref.mediaType,
      used: true,
      slides: [...ref.slides],
      elements: [...ref.elements],
      canDelete: false,
    });
  }

  rows.sort((a, b) => {
    if (a.internal !== b.internal) return a.internal ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return rows;
}

function normalizeFolder(folder: string): string {
  return folder.trim().replace(/^\/+|\/+$/g, '');
}

interface MediaListPage {
  objects?: unknown;
  truncated?: boolean;
  cursor?: string | null;
  error?: string;
}

function collectMediaObjects(payload: unknown, objects: TemplateMediaObject[]): MediaListPage | null {
  if (!payload || typeof payload !== 'object') return null;
  const page = payload as MediaListPage;
  if (Array.isArray(page.objects)) {
    for (const item of page.objects as TemplateMediaObject[]) {
      if (item && typeof item.key === 'string') objects.push(item);
    }
  }
  return page;
}

/** Returns the cached folder listing synchronously when it is already in memory. */
export function getCachedTemplateFolderMediaSync(templateFolder: string): TemplateMediaObject[] | null {
  const folder = normalizeFolder(templateFolder);
  return appCache.getSync<TemplateMediaObject[]>(CACHE_KEYS.templateMedia(folder))?.value ?? null;
}

/** Removes the cached folder listing after a file is uploaded or deleted. */
export async function invalidateTemplateFolderMedia(templateFolder: string): Promise<void> {
  const folder = normalizeFolder(templateFolder);
  await appCache.invalidate(CACHE_KEYS.templateMedia(folder));
}

/** Lists all R2 media objects stored under the template's media folder (cached with ETag revalidation). */
export async function fetchTemplateFolderMedia(
  templateFolder: string,
  baseUrl: string = apiBaseUrl,
): Promise<TemplateMediaObject[]> {
  const folder = normalizeFolder(templateFolder);
  const prefix = `${folder}/`;
  const base = baseUrl.replace(/\/+$/, '');

  return appCache.fetch<TemplateMediaObject[]>(
    CACHE_KEYS.templateMedia(folder),
    async ({ cached }) => {
      const firstParams = new URLSearchParams({ prefix, limit: '1000' });
      const result = await fetchConditionalJson<unknown>({
        url: `${base}/media?${firstParams.toString()}`,
        init: { credentials: 'include', headers: { Accept: 'application/json', ...(await apiAuthHeaders()) } },
        etag: cached?.etag,
        fallbackError: 'Failed to load files',
      });
      if (result.notModified) return result;

      const objects: TemplateMediaObject[] = [];
      let page = collectMediaObjects(result.value, objects);
      let truncated = Boolean(page?.truncated && page.cursor);
      let cursor = page?.cursor ?? null;

      for (let index = 0; truncated && cursor && index < 20; index += 1) {
        const params = new URLSearchParams({ prefix, limit: '1000', cursor });
        const response = await fetch(`${base}/media?${params.toString()}`, {
          credentials: 'include',
          headers: { Accept: 'application/json', ...(await apiAuthHeaders()) },
        });
        const payload = (await response.json().catch(() => null)) as MediaListPage | null;
        if (!response.ok) {
          throw new Error(payload?.error || `Failed to load files (${response.status}).`);
        }
        page = collectMediaObjects(payload, objects);
        truncated = Boolean(page?.truncated && page.cursor);
        cursor = page?.cursor ?? null;
      }

      return { value: objects, etag: truncated ? undefined : result.etag };
    },
    { ttlMs: CACHE_TTLS.templateMediaMs },
  );
}

/** Deletes one R2 media object by key. */
export async function deleteTemplateMediaObject(
  key: string,
  baseUrl: string = apiBaseUrl,
): Promise<void> {
  const base = baseUrl.replace(/\/+$/, '');
  const response = await fetch(`${base}/media/${encodeMediaKey(key)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json', ...(await apiAuthHeaders()) },
    credentials: 'include',
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || `Failed to delete file (${response.status}).`);
  }
  const slash = key.lastIndexOf('/');
  if (slash > 0) {
    await appCache.invalidate(CACHE_KEYS.templateMedia(normalizeFolder(key.slice(0, slash))));
  }
}
