import type { PresentationTemplate, PresentationTemplateSlide } from './presentation';

const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
};

const LARGE_MEDIA_EXTENSIONS = new Set(['wav', 'mp3', 'm4a', 'aac', 'ogg', 'flac', 'mp4', 'webm', 'mov', 'm4v']);

/** Returns true when a URL points to a large audio or video asset that should download sequentially offline. */
export function isLargeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const pathname = new URL(trimmed, 'https://placeholder.invalid').pathname;
    const ext = pathname.split('.').pop()?.toLowerCase() || '';
    return LARGE_MEDIA_EXTENSIONS.has(ext);
  } catch {
    return false;
  }
}

const STREAMING_PAGE_HOSTS = new Set(['youtube.com', 'youtu.be', 'youtube-nocookie.com']);

/**
 * Returns true for streaming-service page URLs (e.g. YouTube) that are embedded as players
 * rather than files, so they cannot be downloaded for offline playback.
 */
export function isStreamingPageUrl(url: string): boolean {
  try {
    const host = new URL(url.trim().replace(/^\/\//, 'https://')).hostname
      .toLowerCase()
      .replace(/^(www|m|music)\./, '');
    return STREAMING_PAGE_HOSTS.has(host);
  } catch {
    return false;
  }
}

/** Returns true when a URL points to a remote or hostless `/...` downloadable media file. */
export function isDownloadableMediaUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (isStreamingPageUrl(trimmed)) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/')
  );
}

function rewriteWorkerMediaPathToPublicBase(pathname: string, cleanMediaBase: string): string | null {
  const normalizedPath = pathname.replace(/^\/api(?=\/(?:media|pptx-media)\/)/, '');
  if (normalizedPath.startsWith('/pptx-media/')) {
    return `${cleanMediaBase}${normalizedPath}`;
  }
  if (normalizedPath.startsWith('/media/')) {
    const rest = normalizedPath.slice('/media/'.length);
    return rest ? `${cleanMediaBase}/${rest}` : null;
  }
  return null;
}

/**
 * Normalizes protocol-relative (`//...`) and hostless (`/path`) URLs against the API base URL,
 * optionally routing R2 media paths (`/media/*`, `/pptx-media/*`) to a public R2 custom domain.
 */
export function normalizeDownloadableMediaUrl(
  url: string,
  apiBaseUrl?: string,
  mediaBaseUrl?: string,
): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  const cleanMedia = mediaBaseUrl?.trim().replace(/\/+$/, '') || '';
  if (trimmed.startsWith('/')) {
    if (cleanMedia) {
      const publicUrl = rewriteWorkerMediaPathToPublicBase(trimmed, cleanMedia);
      if (publicUrl) return publicUrl;
    }
    if (apiBaseUrl) {
      return `${apiBaseUrl.replace(/\/+$/, '')}${trimmed}`;
    }
    return trimmed;
  }

  if (cleanMedia && apiBaseUrl && (trimmed.startsWith('https://') || trimmed.startsWith('http://'))) {
    try {
      const parsed = new URL(trimmed);
      const apiOrigin = new URL(apiBaseUrl).origin;
      if (parsed.origin === apiOrigin) {
        const publicUrl = rewriteWorkerMediaPathToPublicBase(parsed.pathname, cleanMedia);
        if (publicUrl) return `${publicUrl}${parsed.search}`;
      }
    } catch {
      // Fall back to returning the original URL if parsing fails.
    }
  }

  return trimmed;
}

/**
 * Builds the dedicated R2 folder path for a template's uploaded media (`templates/<id>`
 * for saved templates or `templates/<slug>-<draftKey>` while creating a new template).
 */
export function buildTemplateMediaFolder(
  templateId: string | null | undefined,
  draftFolderKey?: string | null,
  templateName?: string | null,
): string {
  const cleanedId = String(templateId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleanedId) {
    return `templates/${cleanedId}`;
  }

  const slug = String(templateName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
  const cleanedDraft = String(draftFolderKey || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'draft';

  return `templates/${slug ? `${slug}-${cleanedDraft}` : `draft-${cleanedDraft}`}`;
}

function fnv1aHex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** Builds a collision-resistant local filename for a cached media URL. */
export function mediaStorageFilename(url: string, contentType?: string): string {
  const h1 = fnv1aHex(url, 0x811c9dc5);
  const h2 = fnv1aHex(url.split('').reverse().join(''), 0x9e3779b1);

  const normalizedMime = String(contentType || '').split(';')[0].trim().toLowerCase();
  let ext = MIME_EXT_MAP[normalizedMime] || '';
  if (!ext) {
    try {
      const pathname = new URL(url, 'https://placeholder.invalid').pathname;
      const candidate = pathname.split('.').pop()?.toLowerCase() || '';
      if (/^[a-z0-9]{2,5}$/.test(candidate)) {
        ext = candidate;
      }
    } catch {
      // Ignore malformed URLs and fall back to .bin.
    }
  }
  return `m_${h1}${h2}.${ext || 'bin'}`;
}

function collectSlideUrls(
  slide: PresentationTemplateSlide | undefined,
  apiBaseUrl: string | undefined,
  mediaBaseUrl: string | undefined,
  seen: Set<string>,
): void {
  if (!slide) return;
  if (
    slide.background &&
    (slide.background.type === 'image' || slide.background.type === 'video') &&
    isDownloadableMediaUrl(slide.background.value)
  ) {
    seen.add(normalizeDownloadableMediaUrl(slide.background.value, apiBaseUrl, mediaBaseUrl));
  }
  for (const img of slide.images || []) {
    if (isDownloadableMediaUrl(img?.url)) {
      seen.add(normalizeDownloadableMediaUrl(img.url, apiBaseUrl, mediaBaseUrl));
    }
  }
  for (const video of slide.videos || []) {
    if (isDownloadableMediaUrl(video?.url)) {
      seen.add(normalizeDownloadableMediaUrl(video.url, apiBaseUrl, mediaBaseUrl));
    }
  }
  for (const audio of slide.audios || []) {
    if (isDownloadableMediaUrl(audio?.url)) {
      seen.add(normalizeDownloadableMediaUrl(audio.url, apiBaseUrl, mediaBaseUrl));
    }
  }
}

/** Collects all unique downloadable media URLs referenced by one or more templates. */
export function collectTemplateMediaUrls(
  templates: readonly PresentationTemplate[],
  apiBaseUrl?: string,
  mediaBaseUrl?: string,
): string[] {
  const seen = new Set<string>();
  for (const template of templates) {
    if (
      template.background &&
      (template.background.type === 'image' || template.background.type === 'video') &&
      isDownloadableMediaUrl(template.background.value)
    ) {
      seen.add(normalizeDownloadableMediaUrl(template.background.value, apiBaseUrl, mediaBaseUrl));
    }
    for (const img of template.images || []) {
      if (isDownloadableMediaUrl(img?.url)) {
        seen.add(normalizeDownloadableMediaUrl(img.url, apiBaseUrl, mediaBaseUrl));
      }
    }
    for (const video of template.videos || []) {
      if (isDownloadableMediaUrl(video?.url)) {
        seen.add(normalizeDownloadableMediaUrl(video.url, apiBaseUrl, mediaBaseUrl));
      }
    }
    for (const audio of template.audios || []) {
      if (isDownloadableMediaUrl(audio?.url)) {
        seen.add(normalizeDownloadableMediaUrl(audio.url, apiBaseUrl, mediaBaseUrl));
      }
    }
    if (isDownloadableMediaUrl(template.backgroundAudio?.url)) {
      seen.add(normalizeDownloadableMediaUrl(template.backgroundAudio.url, apiBaseUrl, mediaBaseUrl));
    }
    for (const slide of template.slides || []) {
      collectSlideUrls(slide, apiBaseUrl, mediaBaseUrl, seen);
    }
  }
  return Array.from(seen);
}

function lookupLocalUrl(
  rawUrl: string | undefined,
  urlMap: ReadonlyMap<string, string>,
  apiBaseUrl?: string,
  mediaBaseUrl?: string,
): string | undefined {
  if (!rawUrl) return undefined;
  const direct = urlMap.get(rawUrl);
  if (direct) return direct;
  const trimmed = rawUrl.trim();
  const normalizedPublic = normalizeDownloadableMediaUrl(trimmed, apiBaseUrl, mediaBaseUrl);
  const normalizedApi = normalizeDownloadableMediaUrl(trimmed, apiBaseUrl);
  return urlMap.get(trimmed) ?? urlMap.get(normalizedPublic) ?? urlMap.get(normalizedApi);
}

function rewriteSlideUrls(
  slide: PresentationTemplateSlide,
  urlMap: ReadonlyMap<string, string>,
  apiBaseUrl?: string,
  mediaBaseUrl?: string,
): { slide: PresentationTemplateSlide; changed: boolean } {
  let changed = false;
  let nextBackground = slide.background;
  if (
    slide.background &&
    (slide.background.type === 'image' || slide.background.type === 'video')
  ) {
    const mapped = lookupLocalUrl(slide.background.value, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== slide.background.value) {
      nextBackground = { ...slide.background, value: mapped };
      changed = true;
    }
  }

  const nextImages = slide.images?.map((item) => {
    const mapped = lookupLocalUrl(item.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== item.url) {
      changed = true;
      return { ...item, url: mapped };
    }
    return item;
  });

  const nextVideos = slide.videos?.map((item) => {
    const mapped = lookupLocalUrl(item.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== item.url) {
      changed = true;
      return { ...item, url: mapped };
    }
    return item;
  });

  const nextAudios = slide.audios?.map((item) => {
    const mapped = lookupLocalUrl(item.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== item.url) {
      changed = true;
      return { ...item, url: mapped };
    }
    return item;
  });

  if (!changed) {
    return { slide, changed: false };
  }

  return {
    changed: true,
    slide: {
      ...slide,
      ...(nextBackground !== slide.background ? { background: nextBackground } : {}),
      ...(nextImages ? { images: nextImages } : {}),
      ...(nextVideos ? { videos: nextVideos } : {}),
      ...(nextAudios ? { audios: nextAudios } : {}),
    },
  };
}

/**
 * Replaces remote media URLs in a template with offline local URIs from `urlMap`.
 * Returns the original `template` reference unchanged if no URLs match.
 */
export function rewriteTemplateMediaUrls(
  template: PresentationTemplate,
  urlMap: ReadonlyMap<string, string>,
  apiBaseUrl?: string,
  mediaBaseUrl?: string,
): PresentationTemplate {
  if (urlMap.size === 0) return template;
  let changed = false;

  let nextBackground = template.background;
  if (
    template.background &&
    (template.background.type === 'image' || template.background.type === 'video')
  ) {
    const mapped = lookupLocalUrl(template.background.value, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== template.background.value) {
      nextBackground = { ...template.background, value: mapped };
      changed = true;
    }
  }

  const nextImages = template.images?.map((item) => {
    const mapped = lookupLocalUrl(item.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== item.url) {
      changed = true;
      return { ...item, url: mapped };
    }
    return item;
  });

  const nextVideos = template.videos?.map((item) => {
    const mapped = lookupLocalUrl(item.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== item.url) {
      changed = true;
      return { ...item, url: mapped };
    }
    return item;
  });

  const nextAudios = template.audios?.map((item) => {
    const mapped = lookupLocalUrl(item.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== item.url) {
      changed = true;
      return { ...item, url: mapped };
    }
    return item;
  });

  let nextBackgroundAudio = template.backgroundAudio;
  if (template.backgroundAudio?.url) {
    const mapped = lookupLocalUrl(template.backgroundAudio.url, urlMap, apiBaseUrl, mediaBaseUrl);
    if (mapped && mapped !== template.backgroundAudio.url) {
      nextBackgroundAudio = { ...template.backgroundAudio, url: mapped };
      changed = true;
    }
  }

  let nextSlides = template.slides;
  if (template.slides) {
    const mappedSlides = template.slides.map((slide) => {
      const res = rewriteSlideUrls(slide, urlMap, apiBaseUrl, mediaBaseUrl);
      if (res.changed) changed = true;
      return res.slide;
    });
    if (changed) nextSlides = mappedSlides;
  }

  if (!changed) return template;

  return {
    ...template,
    ...(nextBackground !== template.background ? { background: nextBackground } : {}),
    ...(nextImages ? { images: nextImages } : {}),
    ...(nextVideos ? { videos: nextVideos } : {}),
    ...(nextAudios ? { audios: nextAudios } : {}),
    ...(nextBackgroundAudio !== template.backgroundAudio ? { backgroundAudio: nextBackgroundAudio } : {}),
    ...(nextSlides ? { slides: nextSlides } : {}),
  };
}
