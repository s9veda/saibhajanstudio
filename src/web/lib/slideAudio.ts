import type { PresentationAudioOverlay, PresentationTemplateSlide } from './presentation';

export interface ResolvedAudioTrack {
  key: string;
  url: string;
  autoPlay: boolean;
  loop: boolean;
  volume: number;
  inRange: boolean;
  shouldPlay: boolean;
}

export interface ResolveSlideAudioOptions {
  slides: PresentationTemplateSlide[];
  currentSlideIndex: number;
  backgroundAudio?: PresentationAudioOverlay;
  totalDeckSlides?: number;
  referenceSlideIndex?: number;
  songCount?: number;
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
}: ResolveSlideAudioOptions): ResolvedAudioTrack[] {
  const tracks: ResolvedAudioTrack[] = [];

  if (backgroundAudio?.url?.trim()) {
    const autoPlay = backgroundAudio.autoPlay ?? true;
    tracks.push({
      key: `bg:${backgroundAudio.id || 'default'}`,
      url: backgroundAudio.url.trim(),
      autoPlay,
      loop: backgroundAudio.loop ?? true,
      volume: clampVolume(backgroundAudio.volume, 0.5),
      inRange: true,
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
      if (audio.playAcrossAllSlides) {
        inRange = true;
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
      } else {
        const startSlideNum = audio.startSlide ?? (templateSlideIndex + 1);
        const endSlideNum = audio.endSlide ?? totalSlides;
        inRange = currentSlideNumber >= startSlideNum && currentSlideNumber <= endSlideNum;
      }

      tracks.push({
        key,
        url,
        autoPlay,
        loop: Boolean(audio.loop),
        volume: clampVolume(audio.volume, 1),
        inRange,
        shouldPlay: inRange && autoPlay,
      });
    });
  });

  return tracks;
}
