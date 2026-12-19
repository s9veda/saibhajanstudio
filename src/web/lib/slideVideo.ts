const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,20}$/;

function cleanVideoId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().split(/[/?#&]/, 1)[0];
  return YOUTUBE_ID_PATTERN.test(trimmed) ? trimmed : null;
}

/** Extracts the YouTube video ID from Watch, Shorts, Embed, or `youtu.be` URLs. */
export function extractYouTubeVideoId(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    return cleanVideoId(parsed.pathname.replace(/^\/+/, ''));
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const queryId = cleanVideoId(parsed.searchParams.get('v'));
    if (queryId) return queryId;

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live')
    ) {
      return cleanVideoId(segments[1]);
    }
  }

  return null;
}

/** Returns true when a URL points to a YouTube video. */
export function isYouTubeUrl(url: string | null | undefined): boolean {
  return extractYouTubeVideoId(url) !== null;
}

export interface YouTubeEmbedOptions {
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  controls?: boolean;
}

/** Builds a YouTube `/embed/...` URL configured for inline slide playback. */
export function buildYouTubeEmbedUrl(
  url: string,
  options: YouTubeEmbedOptions = {},
): string {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) return url;

  const autoPlay = options.autoPlay ?? true;
  const loop = options.loop ?? false;
  const muted = options.muted ?? false;
  const controls = options.controls ?? true;

  const params = new URLSearchParams({
    autoplay: autoPlay ? '1' : '0',
    mute: muted ? '1' : '0',
    loop: loop ? '1' : '0',
    controls: controls ? '1' : '0',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    enablejsapi: '1',
  });
  if (loop) {
    params.set('playlist', videoId);
  }

  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}

/** Returns a thumbnail image URL for a YouTube video, or `null` for non-YouTube URLs. */
export function getYouTubeThumbnailUrl(url: string | null | undefined): string | null {
  const videoId = extractYouTubeVideoId(url);
  return videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null;
}
