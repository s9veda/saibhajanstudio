import type {
  PresentationAudioOverlay,
  PresentationImageOverlay,
  PresentationTemplate,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationTextStyle,
  PresentationVideoOverlay,
} from './presentation';

export interface TemplateAccessUser {
  role: 'viewer' | 'editor' | 'admin';
  centerIds?: number[];
  editorFor?: number[];
}

export function parseCenterIds(raw: unknown): number[] {
  let candidates: unknown[] = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) candidates = parsed;
    } catch {
      candidates = raw.split(',');
    }
  }
  const unique = new Set<number>();
  for (const item of candidates) {
    const parsed = typeof item === 'number' ? item : Number(String(item).trim());
    if (Number.isInteger(parsed) && parsed > 0) unique.add(parsed);
  }
  return Array.from(unique);
}

export function filterTemplatesForUser(
  templates: PresentationTemplate[],
  user?: TemplateAccessUser | null,
): PresentationTemplate[] {
  if (user?.role === 'admin') return templates;
  if (user) {
    const accessible = new Set<number>([...(user.centerIds || []), ...(user.editorFor || [])]);
    return templates.filter((template) => {
      const centerIds = template.centerIds || [];
      return centerIds.length === 0 || centerIds.some((centerId) => accessible.has(centerId));
    });
  }
  return templates.filter((template) => !template.centerIds || template.centerIds.length === 0);
}

export function canUserEditTemplate(
  template: PresentationTemplate,
  user?: Pick<TemplateAccessUser, 'role' | 'editorFor'> | null,
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'editor') {
    const centerIds = template.centerIds || [];
    if (centerIds.length === 0) return true;
    const editorFor = user.editorFor || [];
    return centerIds.some((centerId) => editorFor.includes(centerId));
  }
  return false;
}

export type AspectRatio = '16:9' | '4:3';

export interface SlideDimensions {
  width: number;
  height: number;
}

export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatio, SlideDimensions> = {
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1600, height: 1200 },
};

export interface PositionedElement {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  position?: string;
  opacity?: number;
  zIndex?: number;
  rotation?: number;
}

export const DEFAULT_SONG_TITLE_STYLE: PresentationTextStyle = {
  x: 40,
  y: 54,
  width: 1840,
  height: 100,
  zIndex: 20,
  fontSize: '48px',
  fontWeight: 'bold',
  textAlign: 'center',
  color: '#ffffff',
};

export const DEFAULT_SONG_LYRICS_STYLE: PresentationTextStyle = {
  x: 40,
  y: 216,
  width: 1840,
  height: 500,
  zIndex: 21,
  fontSize: '36px',
  fontWeight: 'bold',
  textAlign: 'center',
  color: '#ffffff',
};

export const DEFAULT_SONG_TRANSLATION_STYLE: PresentationTextStyle = {
  x: 40,
  y: 810,
  width: 1840,
  height: 200,
  zIndex: 22,
  fontSize: '24px',
  fontWeight: 'normal',
  textAlign: 'center',
  color: '#ffffff',
};

export function getSlideDimensions(aspectRatio?: AspectRatio): SlideDimensions {
  return aspectRatio === '4:3' ? ASPECT_RATIO_DIMENSIONS['4:3'] : ASPECT_RATIO_DIMENSIONS['16:9'];
}

function scaleSongStyle(
  style: PresentationTextStyle,
  scaleX: number,
  scaleY: number,
): PresentationTextStyle {
  return {
    ...style,
    x: typeof style.x === 'number' ? Math.round(style.x * scaleX) : style.x,
    y: typeof style.y === 'number' ? Math.round(style.y * scaleY) : style.y,
    width: typeof style.width === 'number' ? Math.round(style.width * scaleX) : style.width,
    height: typeof style.height === 'number' ? Math.round(style.height * scaleY) : style.height,
  };
}

/**
 * Ensures the song reference slide has title, lyrics, and translation styles with aspect-scaled defaults.
 */
export function ensureSongContentStyles(
  slide: PresentationTemplateSlide,
  aspectRatio: AspectRatio = '16:9',
): PresentationTemplateSlide {
  const { width, height } = getSlideDimensions(aspectRatio);
  const scaleX = width / 1920;
  const scaleY = height / 1080;

  return {
    ...slide,
    songTitleStyle: slide.songTitleStyle || scaleSongStyle(DEFAULT_SONG_TITLE_STYLE, scaleX, scaleY),
    songLyricsStyle: slide.songLyricsStyle || scaleSongStyle(DEFAULT_SONG_LYRICS_STYLE, scaleX, scaleY),
    songTranslationStyle: slide.songTranslationStyle || scaleSongStyle(DEFAULT_SONG_TRANSLATION_STYLE, scaleX, scaleY),
    bottomLeftTextStyle: slide.bottomLeftTextStyle,
    bottomRightTextStyle: slide.bottomRightTextStyle,
  };
}

export function createDefaultSlide(
  aspectRatio: AspectRatio = '16:9',
  includeSongStyles = false,
): PresentationTemplateSlide {
  const base: PresentationTemplateSlide = {
    background: { type: 'color', value: '#152D33', opacity: 1 },
    images: [],
    videos: [],
    audios: [],
    text: [],
  };
  return includeSongStyles ? ensureSongContentStyles(base, aspectRatio) : base;
}

export function duplicateSlideWithFreshIds(slide: PresentationTemplateSlide, suffix = Date.now().toString(36)): PresentationTemplateSlide {
  const cloned = JSON.parse(JSON.stringify(slide)) as PresentationTemplateSlide;
  return {
    ...cloned,
    images: (cloned.images || []).map((img: PresentationImageOverlay, idx: number) => ({
      ...img,
      id: `image-${suffix}-${idx}`,
    })),
    videos: (cloned.videos || []).map((vid: PresentationVideoOverlay, idx: number) => ({
      ...vid,
      id: `video-${suffix}-${idx}`,
    })),
    audios: (cloned.audios || []).map((aud: PresentationAudioOverlay, idx: number) => ({
      ...aud,
      id: `audio-${suffix}-${idx}`,
    })),
    text: (cloned.text || []).map((txt: PresentationTextOverlay, idx: number) => ({
      ...txt,
      id: `text-${suffix}-${idx}`,
    })),
  };
}

export interface NormalizedTemplateDraft {
  name: string;
  description: string;
  aspectRatio: AspectRatio;
  referenceSlideIndex: number;
  slides: PresentationTemplateSlide[];
  backgroundAudio?: PresentationAudioOverlay;
  centerIds: number[];
  isDefault: boolean;
}

export function createEmptyTemplateDraft(
  aspectRatio: AspectRatio = '16:9',
  centerIds: number[] = [],
): NormalizedTemplateDraft {
  return {
    name: '',
    description: '',
    aspectRatio,
    referenceSlideIndex: 0,
    slides: [createDefaultSlide(aspectRatio, true)],
    centerIds: [...centerIds],
    isDefault: false,
  };
}

export function draftFromTemplate(template: PresentationTemplate): NormalizedTemplateDraft {
  const aspectRatio: AspectRatio = template.aspectRatio === '4:3' ? '4:3' : '16:9';
  const rawSlides = template.slides && template.slides.length > 0
    ? template.slides
    : [{
      background: template.background || { type: 'color', value: '#152D33', opacity: 1 },
      images: template.images || [],
      videos: template.videos || [],
      audios: template.audios || [],
      text: template.text || [],
      songTitleStyle: template.songTitleStyle,
      songLyricsStyle: template.songLyricsStyle,
      songTranslationStyle: template.songTranslationStyle,
      bottomLeftTextStyle: template.bottomLeftTextStyle,
      bottomRightTextStyle: template.bottomRightTextStyle,
    }];
  const referenceSlideIndex = Math.min(
    Math.max(template.referenceSlideIndex ?? 0, 0),
    rawSlides.length - 1,
  );
  const slides = rawSlides.map((slide, index) => (
    index === referenceSlideIndex ? ensureSongContentStyles(slide, aspectRatio) : { ...slide }
  ));

  return {
    name: template.name,
    description: template.description || '',
    aspectRatio,
    referenceSlideIndex,
    slides,
    ...(template.backgroundAudio ? { backgroundAudio: template.backgroundAudio } : {}),
    centerIds: Array.isArray(template.centerIds) ? [...template.centerIds] : [],
    isDefault: Boolean(template.isDefault),
  };
}

export function serializeTemplateLayout(
  draft: Pick<NormalizedTemplateDraft, 'aspectRatio' | 'referenceSlideIndex' | 'slides' | 'backgroundAudio'> & {
    centerIds?: number[];
  },
): string {
  const aspectRatio: AspectRatio = draft.aspectRatio === '4:3' ? '4:3' : '16:9';
  const slides = draft.slides.length > 0 ? draft.slides : [createDefaultSlide(aspectRatio, true)];
  const referenceSlideIndex = Math.min(Math.max(draft.referenceSlideIndex, 0), slides.length - 1);
  const normalizedSlides = slides.map((slide, index) => (
    index === referenceSlideIndex ? ensureSongContentStyles(slide, aspectRatio) : slide
  ));

  return JSON.stringify(
    {
      aspectRatio,
      referenceSlideIndex,
      ...(draft.backgroundAudio?.url?.trim() ? { backgroundAudio: draft.backgroundAudio } : {}),
      ...(draft.centerIds && draft.centerIds.length > 0 ? { centerIds: draft.centerIds } : {}),
      slides: normalizedSlides,
    },
    null,
    2,
  );
}

export function parseTemplateLayoutJson(
  rawJson: string,
): {
  aspectRatio: AspectRatio;
  referenceSlideIndex: number;
  slides: PresentationTemplateSlide[];
  backgroundAudio?: PresentationAudioOverlay;
  centerIds?: number[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Template layout must be valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Template layout JSON must be an object.');
  }

  const record = parsed as Record<string, unknown>;
  const aspectRatio: AspectRatio = record.aspectRatio === '4:3' ? '4:3' : '16:9';
  const rawSlides = Array.isArray(record.slides) && record.slides.length > 0
    ? (record.slides as PresentationTemplateSlide[])
    : record.background || record.images || record.text || record.songLyricsStyle
      ? [record as unknown as PresentationTemplateSlide]
      : null;

  if (!rawSlides || rawSlides.length === 0) {
    throw new Error('Template layout must include a non-empty slides array.');
  }

  const rawRef = typeof record.referenceSlideIndex === 'number' ? record.referenceSlideIndex : 0;
  const referenceSlideIndex = Math.min(Math.max(Math.trunc(rawRef), 0), rawSlides.length - 1);
  const slides = rawSlides.map((slide, index) => (
    index === referenceSlideIndex ? ensureSongContentStyles(slide, aspectRatio) : slide
  ));
  const backgroundAudio =
    record.backgroundAudio && typeof record.backgroundAudio === 'object' && !Array.isArray(record.backgroundAudio)
      ? (record.backgroundAudio as PresentationAudioOverlay)
      : undefined;
  const centerIds = Array.isArray(record.centerIds)
    ? record.centerIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
    : undefined;

  return {
    aspectRatio,
    referenceSlideIndex,
    slides,
    ...(backgroundAudio ? { backgroundAudio } : {}),
    ...(centerIds !== undefined ? { centerIds } : {}),
  };
}

export function rgbaFromHex(value: string, opacity: number): string {
  const match = value.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!match) return value;
  const [, red, green, blue] = match;
  return `rgba(${parseInt(red, 16)}, ${parseInt(green, 16)}, ${parseInt(blue, 16)}, ${opacity})`;
}

export function templateFontSize(value: string | undefined, fallback: number, scale: number): number {
  const match = value?.trim().match(/^([\d.]+)(px|rem|em)?$/i);
  if (!match) return fallback * scale;
  const size = Number.parseFloat(match[1]) * (match[2] === 'rem' || match[2] === 'em' ? 16 : 1);
  return Number.isFinite(size) ? size * scale : fallback * scale;
}

export const SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO = 1.15;
export const SLIDE_TITLE_LINE_HEIGHT_RATIO = 1.1;
export const SLIDE_LYRICS_LINE_HEIGHT_RATIO = 1.25;
export const SLIDE_MEANING_LINE_HEIGHT_RATIO = 1.25;

/** Computes the slide canvas scale factor capped at 1x for displays wider/taller than the design surface. */
export function computeSlideCanvasScale(
  availableWidth: number,
  availableHeight: number,
  slideDimensions: SlideDimensions,
): number {
  if (availableWidth <= 0 || availableHeight <= 0 || slideDimensions.width <= 0 || slideDimensions.height <= 0) {
    return 0;
  }
  return Math.min(1, availableWidth / slideDimensions.width, availableHeight / slideDimensions.height);
}

/** Computes scaled padding for bottom-left / bottom-right status tags matching full-scale 8x4 px padding. */
export function scaledBottomTagPadding(scale: number): { paddingHorizontal: number; paddingVertical: number } {
  return {
    paddingHorizontal: Math.max(2, Math.round(8 * scale)),
    paddingVertical: Math.max(1, Math.round(4 * scale)),
  };
}

export function templateTextStyle(
  style: PresentationTextStyle | undefined,
  fallback: { fontSize: number; color: string; fontWeight?: '400' | '700' },
  scale = 1,
) {
  const rawWeight = style?.fontWeight;
  const fontWeight = rawWeight === 'normal'
    ? '400' as const
    : rawWeight === 'bold'
      ? '700' as const
      : ['100', '200', '300', '400', '500', '600', '700', '800', '900'].includes(rawWeight || '')
        ? rawWeight as '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900'
        : fallback.fontWeight || '400' as const;
  return {
    color: style?.color || fallback.color,
    fontSize: templateFontSize(style?.fontSize, fallback.fontSize, scale),
    fontWeight,
    fontStyle: style?.fontStyle || 'normal',
    textAlign: style?.textAlign || 'center',
    ...(style?.fontFamily ? { fontFamily: style.fontFamily } : {}),
  };
}

/** Map `verticalAlign` ('top' | 'middle' | 'bottom') to Flexbox `justifyContent`. */
export function templateVerticalJustify(
  verticalAlign?: 'top' | 'middle' | 'bottom',
): 'flex-start' | 'center' | 'flex-end' {
  if (verticalAlign === 'middle') return 'center';
  if (verticalAlign === 'bottom') return 'flex-end';
  return 'flex-start';
}

export function scaleCanvasValue(value: number | string | undefined, sourceSize: number, canvasSize: number) {
  if (value === undefined || sourceSize <= 0) return undefined;
  if (typeof value === 'string' && value.trim().endsWith('%')) {
    return (Number.parseFloat(value) / 100) * canvasSize;
  }
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value.replace(/px$/i, '').trim());
  return Number.isFinite(parsed) ? (parsed * canvasSize) / sourceSize : undefined;
}

export function positionedElementStyle(
  element: PositionedElement,
  source: SlideDimensions,
  canvas: SlideDimensions,
  fallbackWidth?: number | null,
  fallbackHeight?: number | null,
  fallbackPosition = 'top-left',
) {
  const width = scaleCanvasValue(element.width, source.width, canvas.width)
    ?? (fallbackWidth === null ? undefined : scaleCanvasValue(fallbackWidth ?? source.width, source.width, canvas.width));
  const height = scaleCanvasValue(element.height, source.height, canvas.height)
    ?? (fallbackHeight === null || fallbackHeight === undefined ? undefined : scaleCanvasValue(fallbackHeight, source.height, canvas.height));
  const x = scaleCanvasValue(element.x, source.width, canvas.width);
  const y = scaleCanvasValue(element.y, source.height, canvas.height);
  const position = element.position || fallbackPosition;
  const horizontal = position.split('-').at(-1);
  const vertical = position.split('-')[0];
  const left = x ?? (horizontal === 'right'
    ? canvas.width - (width ?? 0)
    : horizontal === 'center'
      ? (canvas.width - (width ?? 0)) / 2
      : 0);
  const top = y ?? (vertical === 'bottom'
    ? canvas.height - (height ?? 0)
    : vertical === 'center'
      ? (canvas.height - (height ?? 0)) / 2
      : 0);
  return {
    position: 'absolute' as const,
    left,
    top,
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    opacity: element.opacity ?? 1,
    zIndex: element.zIndex ?? 0,
    ...(element.rotation ? { transform: [{ rotate: `${element.rotation}deg` }] } : {}),
  };
}

export function templateContentBox(
  style: PresentationTextStyle | undefined,
  fallback: Required<Pick<PresentationTextStyle, 'x' | 'y' | 'width'>> & Pick<PresentationTextStyle, 'height' | 'zIndex'>,
  source: SlideDimensions,
  canvas: SlideDimensions,
  includeHeight = true,
) {
  return positionedElementStyle({
    x: style?.x ?? fallback.x,
    y: style?.y ?? fallback.y,
    width: style?.width ?? fallback.width,
    height: includeHeight ? style?.height ?? fallback.height : undefined,
    zIndex: (style?.zIndex ?? fallback.zIndex ?? 0) + 1,
  }, source, canvas);
}
