import type { PresentationAudioOverlay, PresentationTemplateSlide } from './presentation';

export interface ResolvedAudioTrack {
  key: string;
  url: string;
  autoPlay: boolean;
  loop: boolean;
  volume: number;
  inRange: boolean;
  shouldLoad: boolean;
  shouldPlay: boolean;
}

export interface ResolveSlideAudioOptions {
  slides: PresentationTemplateSlide[];
  currentSlideIndex: number;
  backgroundAudio?: PresentationAudioOverlay;
  totalDeckSlides?: number;
  referenceSlideIndex?: number;
  songCount?: number;
  preloadLeadSlides?: number;
}

function clampVolume(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

/**
 * Resolves all template audio tracks and determines which tracks should play for `currentSlideIndex`,
 * supporting `backgroundAudio`, `playAcrossAllSlides`, explicit `startSlide..endSlide` ranges, and
 * reference-slide song expansion during live/saved session presentations.
 */
export function resolveSlideAudioTracks({
  slides,
  currentSlideIndex,
  backgroundAudio,
  totalDeckSlides,
  referenceSlideIndex,
  songCount,
  preloadLeadSlides = 1,
}: ResolveSlideAudioOptions): ResolvedAudioTrack[] {
  const tracks: ResolvedAudioTrack[] = [];
  const leadSlides = Math.max(0, Math.floor(preloadLeadSlides ?? 1));

  if (backgroundAudio?.url?.trim()) {
    const autoPlay = backgroundAudio.autoPlay ?? true;
    tracks.push({
      key: `bg:${backgroundAudio.id || 'default'}`,
      url: backgroundAudio.url.trim(),
      autoPlay,
      loop: backgroundAudio.loop ?? true,
      volume: clampVolume(backgroundAudio.volume, 0.5),
      inRange: true,
      shouldLoad: true,
      shouldPlay: autoPlay,
    });
  }

  const totalSlides = Math.max(1, totalDeckSlides ?? slides.length);
  const currentSlideNumber = currentSlideIndex + 1;

  slides.forEach((slide, templateSlideIndex) => {
    (slide.audios || []).forEach((audio, audioIndex) => {
      const url = audio.url?.trim();
      if (!url) return;

      const autoPlay = audio.autoPlay !== false;
      const key = `${templateSlideIndex}_${audio.id || audioIndex}`;

      let inRange = false;
      let shouldLoad = false;
      if (audio.playAcrossAllSlides) {
        inRange = true;
        shouldLoad = true;
      } else if (
        referenceSlideIndex !== undefined
        && songCount !== undefined
        && songCount > 0
        && templateSlideIndex === referenceSlideIndex
        && audio.startSlide === templateSlideIndex + 1
        && audio.endSlide === templateSlideIndex + 1
      ) {
        // An audio attached directly to the reference song slide plays across every expanded song slide.
        const songStart = referenceSlideIndex + 1;
        const songEnd = referenceSlideIndex + songCount;
        inRange = currentSlideNumber >= songStart && currentSlideNumber <= songEnd;
        shouldLoad = inRange || (currentSlideNumber < songStart && songStart <= currentSlideNumber + leadSlides);
      } else {
        const startSlideNum = audio.startSlide ?? (templateSlideIndex + 1);
        const endSlideNum = audio.endSlide ?? totalSlides;
        inRange = currentSlideNumber >= startSlideNum && currentSlideNumber <= endSlideNum;
        shouldLoad = inRange || (currentSlideNumber < startSlideNum && startSlideNum <= currentSlideNumber + leadSlides);
      }

      tracks.push({
        key,
        url,
        autoPlay,
        loop: Boolean(audio.loop),
        volume: clampVolume(audio.volume, 1),
        inRange,
        shouldLoad,
        shouldPlay: inRange && autoPlay,
      });
    });
  });

  return tracks;
}

/** Formats an elapsed or total audio duration in seconds as `M:SS` (or `H:MM:SS` when >= 1 hour). */
export function formatAudioTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/** Clamps a target seek timestamp into `[0, duration]` (when duration > 0) or `>= 0`. */
export function clampSeekTime(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds)) return 0;
  const nonNegative = Math.max(0, seconds);
  if (Number.isFinite(duration) && duration > 0) {
    return Math.min(duration, nonNegative);
  }
  return nonNegative;
}

/** Picks the primary in-range audio track for the scrubber UI (preferring slide tracks over `bg:`). */
export function pickPrimaryActiveAudioTrack(
  tracks: readonly ResolvedAudioTrack[],
): ResolvedAudioTrack | null {
  const inRange = tracks.filter((track) => track.inRange);
  if (inRange.length === 0) return null;
  return inRange.find((track) => !track.key.startsWith('bg:')) ?? inRange[0];
}

/** Extracts a readable filename from an audio URL, stripping query strings and upload prefixes. */
export function extractAudioTrackLabel(url: string): string {
  const raw = String(url || '').trim().split(/[?#]/, 1)[0];
  if (!raw) return 'Audio';
  const lastSegment = raw.split('/').filter(Boolean).pop() || 'Audio';
  let decoded = lastSegment;
  try {
    decoded = decodeURIComponent(lastSegment);
  } catch {
    decoded = lastSegment;
  }
  return decoded.replace(/^\d{10,}-[0-9a-f]{6,}-/i, '') || decoded;
}
