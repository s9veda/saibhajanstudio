import type {
  PresentationAudioOverlay,
  PresentationImageOverlay,
  PresentationTemplateSlide,
  PresentationTextOverlay,
  PresentationTextStyle,
  PresentationVideoOverlay,
} from './presentation';
import type { AspectRatio } from './templateLayout';

const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1600, height: 1200 },
};

export interface TemplateFontGroup {
  label: string;
  options: Array<{ label: string; value: string }>;
}

export const TEMPLATE_FONT_GROUPS: TemplateFontGroup[] = [
  {
    label: 'Default',
    options: [{ label: 'Default', value: '' }],
  },
  {
    label: 'Sans-Serif',
    options: [
      { label: 'Arial', value: 'Arial, sans-serif' },
      { label: 'Calibri', value: 'Calibri, Arial, sans-serif' },
      { label: 'Verdana', value: 'Verdana, sans-serif' },
      { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
      { label: 'Inter', value: 'Inter, sans-serif' },
      { label: 'Roboto', value: 'Roboto, sans-serif' },
      { label: 'Open Sans', value: '"Open Sans", sans-serif' },
      { label: 'Lato', value: 'Lato, sans-serif' },
      { label: 'Montserrat', value: 'Montserrat, sans-serif' },
      { label: 'Poppins', value: 'Poppins, sans-serif' },
    ],
  },
  {
    label: 'Serif',
    options: [
      { label: 'Constantia', value: 'Constantia, Georgia, serif' },
      { label: 'Georgia', value: 'Georgia, serif' },
      { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
      { label: 'Palatino Linotype', value: '"Palatino Linotype", Palatino, Georgia, serif' },
      { label: 'Cambria', value: 'Cambria, Georgia, serif' },
      { label: 'Playfair Display', value: '"Playfair Display", serif' },
      { label: 'Merriweather', value: 'Merriweather, serif' },
      { label: 'Lora', value: 'Lora, serif' },
    ],
  },
  {
    label: 'Display',
    options: [
      { label: 'Oswald', value: 'Oswald, sans-serif' },
      { label: 'Bebas Neue', value: '"Bebas Neue", sans-serif' },
    ],
  },
  {
    label: 'Handwriting',
    options: [
      { label: 'Pacifico', value: 'Pacifico, cursive' },
      { label: 'Dancing Script', value: '"Dancing Script", cursive' },
    ],
  },
  {
    label: 'Indic Languages',
    options: [
      { label: 'Noto Sans Devanagari', value: '"Noto Sans Devanagari", sans-serif' },
      { label: 'Noto Sans Telugu', value: '"Noto Sans Telugu", sans-serif' },
      { label: 'Noto Sans Tamil', value: '"Noto Sans Tamil", sans-serif' },
    ],
  },
];

export const AVAILABLE_TEMPLATE_FONTS: Array<{ label: string; value: string }> =
  TEMPLATE_FONT_GROUPS.flatMap((group) => group.options);

/** Normalize stored fontFamily strings (CSS stack or bare font name) to an option value. */
export function resolveTemplateFontValue(fontFamily?: string): string {
  const trimmed = fontFamily?.trim();
  if (!trimmed) return '';
  const exact = AVAILABLE_TEMPLATE_FONTS.find((font) => font.value === trimmed);
  if (exact) return exact.value;

  const primaryToken = trimmed.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
  if (!primaryToken) return '';
  const byToken = AVAILABLE_TEMPLATE_FONTS.find((font) => {
    if (font.label.toLowerCase() === primaryToken) return true;
    const optToken = font.value.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
    return Boolean(optToken) && optToken === primaryToken;
  });
  return byToken ? byToken.value : trimmed;
}

function getSlideDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  return aspectRatio === '4:3' ? ASPECT_DIMENSIONS['4:3'] : ASPECT_DIMENSIONS['16:9'];
}

function scaleStyleForAspect(style: PresentationTextStyle, scaleX: number, scaleY: number): PresentationTextStyle {
  return {
    ...style,
    x: typeof style.x === 'number' ? Math.round(style.x * scaleX) : style.x,
    y: typeof style.y === 'number' ? Math.round(style.y * scaleY) : style.y,
    width: typeof style.width === 'number' ? Math.round(style.width * scaleX) : style.width,
    height: typeof style.height === 'number' ? Math.round(style.height * scaleY) : style.height,
  };
}

function ensureSongContentStyles(
  slide: PresentationTemplateSlide,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const { width, height } = getSlideDimensions(aspectRatio);
  const scaleX = width / 1920;
  const scaleY = height / 1080;
  return {
    ...slide,
    songTitleStyle: slide.songTitleStyle || scaleStyleForAspect(
      { x: 40, y: 54, width: 1840, height: 100, zIndex: 20, fontSize: '48px', fontWeight: 'bold', textAlign: 'center', color: '#ffffff' },
      scaleX,
      scaleY,
    ),
    songLyricsStyle: slide.songLyricsStyle || scaleStyleForAspect(
      { x: 40, y: 216, width: 1840, height: 500, zIndex: 21, fontSize: '36px', fontWeight: 'bold', textAlign: 'center', color: '#ffffff' },
      scaleX,
      scaleY,
    ),
    songTranslationStyle: slide.songTranslationStyle || scaleStyleForAspect(
      { x: 40, y: 810, width: 1840, height: 200, zIndex: 22, fontSize: '24px', fontWeight: 'normal', textAlign: 'center', color: '#ffffff' },
      scaleX,
      scaleY,
    ),
  };
}

export type SongStyleKey =
  | 'songTitleStyle'
  | 'songLyricsStyle'
  | 'songTranslationStyle'
  | 'bottomLeftTextStyle'
  | 'bottomRightTextStyle';

export type CanvasElementRef =
  | { kind: 'text'; id: string }
  | { kind: 'image'; id: string }
  | { kind: 'video'; id: string }
  | { kind: 'audio'; id: string }
  | { kind: 'songStyle'; key: SongStyleKey };

export type SlideAlignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface ElementBox {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export type ClipboardOverlayItem =
  | { kind: 'text'; data: PresentationTextOverlay }
  | { kind: 'image'; data: PresentationImageOverlay }
  | { kind: 'video'; data: PresentationVideoOverlay }
  | { kind: 'audio'; data: PresentationAudioOverlay };

export function elementRefKey(ref: CanvasElementRef): string {
  return ref.kind === 'songStyle' ? `songStyle:${ref.key}` : `${ref.kind}:${ref.id}`;
}

export function isSameElementRef(a: CanvasElementRef | null, b: CanvasElementRef | null): boolean {
  if (!a || !b) return false;
  return elementRefKey(a) === elementRefKey(b);
}

export function isOverlayRef(ref: CanvasElementRef): ref is Exclude<CanvasElementRef, { kind: 'songStyle' }> {
  return ref.kind !== 'songStyle';
}

export function parseSlideDimension(
  value: number | string | undefined,
  axisSize: number,
  fallback: number,
): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.endsWith('%')) {
      const pct = Number.parseFloat(trimmed);
      if (Number.isFinite(pct)) return Math.round((pct / 100) * axisSize);
    }
    const parsed = Number.parseFloat(trimmed.replace(/px$/i, ''));
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return fallback;
}

export function defaultBottomStyle(
  key: 'bottomLeftTextStyle' | 'bottomRightTextStyle',
  aspectRatio: AspectRatio,
): PresentationTextStyle {
  const { width, height } = getSlideDimensions(aspectRatio);
  const halfWidth = Math.round((width - 120) / 2);
  return {
    x: key === 'bottomLeftTextStyle' ? 40 : Math.round(width / 2),
    y: Math.round(height * 0.92),
    width: halfWidth,
    height: 54,
    zIndex: key === 'bottomLeftTextStyle' ? 23 : 24,
    fontSize: '20px',
    fontWeight: 'normal',
    textAlign: key === 'bottomLeftTextStyle' ? 'left' : 'right',
    color: '#ffffff',
  };
}

export function resolveSongStyleForKey(
  slide: PresentationTemplateSlide,
  key: SongStyleKey,
  aspectRatio: AspectRatio,
): PresentationTextStyle {
  const ensured = ensureSongContentStyles(slide, aspectRatio);
  if (key === 'bottomLeftTextStyle' || key === 'bottomRightTextStyle') {
    return ensured[key] || defaultBottomStyle(key, aspectRatio);
  }
  return ensured[key] || ensureSongContentStyles({}, aspectRatio)[key]!;
}

function resolvePositionedBox(
  item: {
    x?: number | string;
    y?: number | string;
    width?: number | string;
    height?: number | string;
    position?: string;
    zIndex?: number;
  },
  slideW: number,
  slideH: number,
  fallbackWidth: number,
  fallbackHeight: number,
): ElementBox {
  const width = parseSlideDimension(item.width, slideW, fallbackWidth);
  const height = parseSlideDimension(item.height, slideH, fallbackHeight);
  const x = item.x !== undefined
    ? parseSlideDimension(item.x, slideW, 40)
    : item.position?.endsWith('right')
      ? slideW - width
      : item.position?.endsWith('center')
        ? Math.round((slideW - width) / 2)
        : 0;
  const y = item.y !== undefined
    ? parseSlideDimension(item.y, slideH, 40)
    : item.position?.startsWith('bottom')
      ? slideH - height
      : item.position?.startsWith('center')
        ? Math.round((slideH - height) / 2)
        : 0;
  return { x, y, width, height, zIndex: item.zIndex ?? 0 };
}

export function getCanvasElementBox(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  aspectRatio: AspectRatio,
): ElementBox | null {
  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);

  if (ref.kind === 'text') {
    const item = (slide.text || []).find((txt) => txt.id === ref.id);
    if (!item) return null;
    return resolvePositionedBox(
      { ...item, width: item.width ?? item.maxWidth },
      slideW,
      slideH,
      Math.round(slideW * 0.5),
      96,
    );
  }

  if (ref.kind === 'image') {
    const item = (slide.images || []).find((img) => img.id === ref.id);
    if (!item) return null;
    return resolvePositionedBox(item, slideW, slideH, 240, 180);
  }

  if (ref.kind === 'video') {
    const item = (slide.videos || []).find((vid) => vid.id === ref.id);
    if (!item) return null;
    return resolvePositionedBox(item, slideW, slideH, 320, 180);
  }

  if (ref.kind === 'audio') {
    const item = (slide.audios || []).find((aud) => aud.id === ref.id);
    if (!item) return null;
    return resolvePositionedBox(item, slideW, slideH, 160, 80);
  }

  const style = resolveSongStyleForKey(slide, ref.key, aspectRatio);
  const fallbackZ = ref.key === 'songTitleStyle'
    ? 20
    : ref.key === 'songLyricsStyle'
      ? 21
      : ref.key === 'songTranslationStyle'
        ? 22
        : ref.key === 'bottomLeftTextStyle'
          ? 23
          : 24;
  return {
    x: parseSlideDimension(style.x, slideW, 40),
    y: parseSlideDimension(style.y, slideH, 54),
    width: parseSlideDimension(style.width, slideW, slideW - 80),
    height: parseSlideDimension(style.height, slideH, ref.key === 'songLyricsStyle' ? 500 : 90),
    zIndex: style.zIndex ?? fallbackZ,
  };
}

function patchPositionedOverlay<
  T extends {
    id: string;
    x?: number | string;
    y?: number | string;
    width?: number | string;
    height?: number | string;
    position?: string;
    zIndex?: number;
  },
>(item: T, patch: Partial<ElementBox>, clampWidth?: number, clampHeight?: number): T {
  const next: T = { ...item };
  if (patch.x !== undefined) {
    next.x = `${Math.round(patch.x)}px`;
    delete next.position;
  }
  if (patch.y !== undefined) {
    next.y = `${Math.round(patch.y)}px`;
    delete next.position;
  }
  if (clampWidth !== undefined) next.width = `${clampWidth}px`;
  if (clampHeight !== undefined) next.height = `${clampHeight}px`;
  if (patch.zIndex !== undefined) next.zIndex = Math.round(patch.zIndex);
  return next;
}

export function isElementLocked(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
): boolean {
  if (ref.kind === 'text') {
    return Boolean((slide.text || []).find((item) => item.id === ref.id)?.locked);
  }
  if (ref.kind === 'image') {
    return Boolean((slide.images || []).find((item) => item.id === ref.id)?.locked);
  }
  if (ref.kind === 'video') {
    return Boolean((slide.videos || []).find((item) => item.id === ref.id)?.locked);
  }
  if (ref.kind === 'audio') {
    return Boolean((slide.audios || []).find((item) => item.id === ref.id)?.locked);
  }
  return Boolean(slide[ref.key]?.locked);
}

export function setElementsLocked(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  locked: boolean,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  if (refs.length === 0) return slide;
  let nextSlide = slide;

  for (const ref of refs) {
    if (ref.kind === 'text') {
      nextSlide = {
        ...nextSlide,
        text: (nextSlide.text || []).map((item): PresentationTextOverlay => {
          if (item.id !== ref.id) return item;
          const nextItem: PresentationTextOverlay = { ...item };
          if (locked) nextItem.locked = true;
          else delete nextItem.locked;
          return nextItem;
        }),
      };
      continue;
    }

    if (ref.kind === 'image') {
      nextSlide = {
        ...nextSlide,
        images: (nextSlide.images || []).map((item): PresentationImageOverlay => {
          if (item.id !== ref.id) return item;
          const nextItem: PresentationImageOverlay = { ...item };
          if (locked) nextItem.locked = true;
          else delete nextItem.locked;
          return nextItem;
        }),
      };
      continue;
    }

    if (ref.kind === 'video') {
      nextSlide = {
        ...nextSlide,
        videos: (nextSlide.videos || []).map((item): PresentationVideoOverlay => {
          if (item.id !== ref.id) return item;
          const nextItem: PresentationVideoOverlay = { ...item };
          if (locked) nextItem.locked = true;
          else delete nextItem.locked;
          return nextItem;
        }),
      };
      continue;
    }

    if (ref.kind === 'audio') {
      nextSlide = {
        ...nextSlide,
        audios: (nextSlide.audios || []).map((item): PresentationAudioOverlay => {
          if (item.id !== ref.id) return item;
          const nextItem: PresentationAudioOverlay = { ...item };
          if (locked) nextItem.locked = true;
          else delete nextItem.locked;
          return nextItem;
        }),
      };
      continue;
    }

    const current = resolveSongStyleForKey(nextSlide, ref.key, aspectRatio);
    const ensured = ensureSongContentStyles(nextSlide, aspectRatio);
    const nextStyle: PresentationTextStyle = { ...current };
    if (locked) nextStyle.locked = true;
    else delete nextStyle.locked;
    nextSlide = {
      ...ensured,
      [ref.key]: nextStyle,
    };
  }

  return nextSlide;
}

export function updateElementBounds(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  patch: Partial<ElementBox>,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const changesGeometry =
    patch.x !== undefined
    || patch.y !== undefined
    || patch.width !== undefined
    || patch.height !== undefined;
  if (changesGeometry && isElementLocked(slide, ref)) return slide;
  const clampWidth = patch.width !== undefined ? Math.max(40, Math.round(patch.width)) : undefined;
  const clampHeight = patch.height !== undefined ? Math.max(24, Math.round(patch.height)) : undefined;

  if (ref.kind === 'text') {
    return {
      ...slide,
      text: (slide.text || []).map((item): PresentationTextOverlay => {
        if (item.id !== ref.id) return item;
        const updated = patchPositionedOverlay(item, patch, clampWidth, clampHeight);
        if (clampWidth !== undefined) updated.maxWidth = `${clampWidth}px`;
        return updated;
      }),
    };
  }

  if (ref.kind === 'image') {
    return {
      ...slide,
      images: (slide.images || []).map((item): PresentationImageOverlay =>
        item.id === ref.id ? patchPositionedOverlay(item, patch, clampWidth, clampHeight) : item,
      ),
    };
  }

  if (ref.kind === 'video') {
    return {
      ...slide,
      videos: (slide.videos || []).map((item): PresentationVideoOverlay =>
        item.id === ref.id ? patchPositionedOverlay(item, patch, clampWidth, clampHeight) : item,
      ),
    };
  }

  if (ref.kind === 'audio') {
    return {
      ...slide,
      audios: (slide.audios || []).map((item): PresentationAudioOverlay =>
        item.id === ref.id ? patchPositionedOverlay(item, patch, clampWidth, clampHeight) : item,
      ),
    };
  }

  const current = resolveSongStyleForKey(slide, ref.key, aspectRatio);
  const ensured = ensureSongContentStyles(slide, aspectRatio);
  return {
    ...ensured,
    [ref.key]: {
      ...current,
      ...(patch.x !== undefined ? { x: Math.round(patch.x) } : {}),
      ...(patch.y !== undefined ? { y: Math.round(patch.y) } : {}),
      ...(clampWidth !== undefined ? { width: clampWidth } : {}),
      ...(clampHeight !== undefined ? { height: clampHeight } : {}),
      ...(patch.zIndex !== undefined ? { zIndex: Math.round(patch.zIndex) } : {}),
    },
  };
}

/** Smallest part of an element, as a fraction of its size, that stays on the slide when moved. */
export const MIN_ON_SLIDE_FRACTION = 0.2;

/**
 * Returns the allowed top-left range for an element, allowing it to move partly
 * off the slide as long as at least MIN_ON_SLIDE_FRACTION of it stays visible.
 */
export function getSlideMovableBounds(
  slideWidth: number,
  slideHeight: number,
  width: number,
  height: number,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const keepX = width > 0 ? Math.min(width, Math.max(1, Math.round(width * MIN_ON_SLIDE_FRACTION))) : 0;
  const keepY = height > 0 ? Math.min(height, Math.max(1, Math.round(height * MIN_ON_SLIDE_FRACTION))) : 0;
  return {
    minX: keepX - width,
    maxX: slideWidth - keepX,
    minY: keepY - height,
    maxY: slideHeight - keepY,
  };
}

export function moveElementsByDelta(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  dx: number,
  dy: number,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  if (refs.length === 0 || (dx === 0 && dy === 0)) return slide;
  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);
  let nextSlide = slide;
  for (const ref of refs) {
    if (isElementLocked(nextSlide, ref)) continue;
    const box = getCanvasElementBox(nextSlide, ref, aspectRatio);
    if (!box) continue;
    const { minX, maxX, minY, maxY } = getSlideMovableBounds(slideW, slideH, box.width, box.height);
    const nextX = Math.max(minX, Math.min(maxX, Math.round(box.x + dx)));
    const nextY = Math.max(minY, Math.min(maxY, Math.round(box.y + dy)));
    nextSlide = updateElementBounds(nextSlide, ref, { x: nextX, y: nextY }, aspectRatio);
  }
  return nextSlide;
}

export function applyElementAlignment(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  alignment: SlideAlignment,
  aspectRatio: AspectRatio,
  edgeInset = 0,
): PresentationTemplateSlide {
  if (isElementLocked(slide, ref)) return slide;
  const box = getCanvasElementBox(slide, ref, aspectRatio);
  if (!box) return slide;
  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);
  const inset = Math.max(0, Math.round(edgeInset));

  switch (alignment) {
    case 'left':
      return updateElementBounds(slide, ref, { x: inset }, aspectRatio);
    case 'center':
      return updateElementBounds(slide, ref, { x: Math.round((slideW - box.width) / 2) }, aspectRatio);
    case 'right':
      return updateElementBounds(slide, ref, { x: Math.round(slideW - box.width) - inset }, aspectRatio);
    case 'top':
      return updateElementBounds(slide, ref, { y: inset }, aspectRatio);
    case 'middle':
      return updateElementBounds(slide, ref, { y: Math.round((slideH - box.height) / 2) }, aspectRatio);
    case 'bottom':
      return updateElementBounds(slide, ref, { y: Math.round(slideH - box.height) - inset }, aspectRatio);
  }
}

export function centerElementsInSlide(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  axis: 'horizontal' | 'vertical',
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const entries = refs
    .filter((ref) => !isElementLocked(slide, ref))
    .map((ref) => ({ ref, box: getCanvasElementBox(slide, ref, aspectRatio) }))
    .filter((entry): entry is { ref: CanvasElementRef; box: ElementBox } => entry.box !== null);

  if (entries.length === 0) return slide;
  if (entries.length === 1) {
    return applyElementAlignment(
      slide,
      entries[0].ref,
      axis === 'horizontal' ? 'center' : 'middle',
      aspectRatio,
    );
  }

  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);
  let nextSlide = slide;

  if (axis === 'horizontal') {
    const minX = Math.min(...entries.map((entry) => entry.box.x));
    const maxX = Math.max(...entries.map((entry) => entry.box.x + entry.box.width));
    const targetMinX = Math.round((slideW - (maxX - minX)) / 2);
    const dx = targetMinX - minX;
    if (dx === 0) return slide;
    for (const { ref, box } of entries) {
      nextSlide = updateElementBounds(
        nextSlide,
        ref,
        { x: Math.round(box.x + dx) },
        aspectRatio,
      );
    }
    return nextSlide;
  }

  const minY = Math.min(...entries.map((entry) => entry.box.y));
  const maxY = Math.max(...entries.map((entry) => entry.box.y + entry.box.height));
  const targetMinY = Math.round((slideH - (maxY - minY)) / 2);
  const dy = targetMinY - minY;
  if (dy === 0) return slide;
  for (const { ref, box } of entries) {
    nextSlide = updateElementBounds(
      nextSlide,
      ref,
      { y: Math.round(box.y + dy) },
      aspectRatio,
    );
  }
  return nextSlide;
}

export function applyGroupAlignment(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  alignment: SlideAlignment,
  aspectRatio: AspectRatio,
  edgeInset = 0,
): PresentationTemplateSlide {
  if (refs.length === 0) return slide;
  if (refs.length === 1) {
    return applyElementAlignment(slide, refs[0], alignment, aspectRatio, edgeInset);
  }
  const boxes = refs
    .map((ref) => ({ ref, box: getCanvasElementBox(slide, ref, aspectRatio) }))
    .filter((entry): entry is { ref: CanvasElementRef; box: ElementBox } => entry.box !== null);
  if (boxes.length <= 1) {
    return boxes.length === 1
      ? applyElementAlignment(slide, boxes[0].ref, alignment, aspectRatio)
      : slide;
  }

  const referenceBox = boxes[0].box;

  let nextSlide = slide;
  for (const { ref, box } of boxes.slice(1)) {
    if (isElementLocked(nextSlide, ref)) continue;
    if (alignment === 'left') nextSlide = updateElementBounds(nextSlide, ref, { x: referenceBox.x }, aspectRatio);
    else if (alignment === 'center') nextSlide = updateElementBounds(nextSlide, ref, { x: Math.round(referenceBox.x + referenceBox.width / 2 - box.width / 2) }, aspectRatio);
    else if (alignment === 'right') nextSlide = updateElementBounds(nextSlide, ref, { x: Math.round(referenceBox.x + referenceBox.width - box.width) }, aspectRatio);
    else if (alignment === 'top') nextSlide = updateElementBounds(nextSlide, ref, { y: referenceBox.y }, aspectRatio);
    else if (alignment === 'middle') nextSlide = updateElementBounds(nextSlide, ref, { y: Math.round(referenceBox.y + referenceBox.height / 2 - box.height / 2) }, aspectRatio);
    else if (alignment === 'bottom') nextSlide = updateElementBounds(nextSlide, ref, { y: Math.round(referenceBox.y + referenceBox.height - box.height) }, aspectRatio);
  }
  return nextSlide;
}

export function applySameDimension(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  dimension: 'width' | 'height',
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  if (refs.length < 2) return slide;
  const referenceBox = getCanvasElementBox(slide, refs[0], aspectRatio);
  if (!referenceBox) return slide;
  const targetValue = dimension === 'width' ? referenceBox.width : referenceBox.height;
  let nextSlide = slide;
  for (const ref of refs.slice(1)) {
    if (isElementLocked(nextSlide, ref)) continue;
    nextSlide = updateElementBounds(
      nextSlide,
      ref,
      dimension === 'width' ? { width: targetValue } : { height: targetValue },
      aspectRatio,
    );
  }
  return nextSlide;
}

export function deleteSelectedElements(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
): PresentationTemplateSlide {
  const removeText = new Set<string>();
  const removeImages = new Set<string>();
  const removeVideos = new Set<string>();
  const removeAudios = new Set<string>();

  for (const ref of refs) {
    if (ref.kind === 'text') removeText.add(ref.id);
    else if (ref.kind === 'image') removeImages.add(ref.id);
    else if (ref.kind === 'video') removeVideos.add(ref.id);
    else if (ref.kind === 'audio') removeAudios.add(ref.id);
  }

  return {
    ...slide,
    ...(removeText.size ? { text: (slide.text || []).filter((item) => !removeText.has(item.id)) } : {}),
    ...(removeImages.size ? { images: (slide.images || []).filter((item) => !removeImages.has(item.id)) } : {}),
    ...(removeVideos.size ? { videos: (slide.videos || []).filter((item) => !removeVideos.has(item.id)) } : {}),
    ...(removeAudios.size ? { audios: (slide.audios || []).filter((item) => !removeAudios.has(item.id)) } : {}),
  };
}

export function cloneClipboardItems(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
): ClipboardOverlayItem[] {
  const items: ClipboardOverlayItem[] = [];
  for (const ref of refs) {
    if (ref.kind === 'text') {
      const found = (slide.text || []).find((i) => i.id === ref.id);
      if (found) items.push({ kind: 'text', data: { ...found } });
    } else if (ref.kind === 'image') {
      const found = (slide.images || []).find((i) => i.id === ref.id);
      if (found) items.push({ kind: 'image', data: { ...found } });
    } else if (ref.kind === 'video') {
      const found = (slide.videos || []).find((i) => i.id === ref.id);
      if (found) items.push({ kind: 'video', data: { ...found } });
    } else if (ref.kind === 'audio') {
      const found = (slide.audios || []).find((i) => i.id === ref.id);
      if (found) items.push({ kind: 'audio', data: { ...found } });
    }
  }
  return items;
}

export function pasteClipboardItems(
  slide: PresentationTemplateSlide,
  clipboard: ClipboardOverlayItem[],
  aspectRatio: AspectRatio,
  suffix = Date.now().toString(36),
): { slide: PresentationTemplateSlide; pastedRefs: CanvasElementRef[] } {
  if (clipboard.length === 0) return { slide, pastedRefs: [] };
  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);
  const nextText = [...(slide.text || [])];
  const nextImages = [...(slide.images || [])];
  const nextVideos = [...(slide.videos || [])];
  const nextAudios = [...(slide.audios || [])];
  const pastedRefs: CanvasElementRef[] = [];

  clipboard.forEach((entry, index) => {
    const id = `${entry.kind}-${suffix}-${index}`;
    const currentX = parseSlideDimension(entry.data.x, slideW, 40);
    const currentY = parseSlideDimension(entry.data.y, slideH, 40);
    const x = `${Math.min(slideW - 40, currentX + 20)}px`;
    const y = `${Math.min(slideH - 24, currentY + 20)}px`;

    if (entry.kind === 'text') {
      const nextItem = { ...entry.data, id, x, y };
      delete nextItem.position;
      delete nextItem.locked;
      nextText.push(nextItem);
      pastedRefs.push({ kind: 'text', id });
    } else if (entry.kind === 'image') {
      const nextItem = { ...entry.data, id, x, y };
      delete nextItem.position;
      delete nextItem.locked;
      nextImages.push(nextItem);
      pastedRefs.push({ kind: 'image', id });
    } else if (entry.kind === 'video') {
      const nextItem = { ...entry.data, id, x, y };
      delete nextItem.position;
      delete nextItem.locked;
      nextVideos.push(nextItem);
      pastedRefs.push({ kind: 'video', id });
    } else {
      const nextItem = { ...entry.data, id, x, y };
      delete nextItem.position;
      delete nextItem.locked;
      nextAudios.push(nextItem);
      pastedRefs.push({ kind: 'audio', id });
    }
  });

  return {
    slide: {
      ...slide,
      text: nextText,
      images: nextImages,
      videos: nextVideos,
      audios: nextAudios,
    },
    pastedRefs,
  };
}

export function getSlideZIndexRange(
  slide: PresentationTemplateSlide,
  isReferenceSlide: boolean,
  aspectRatio: AspectRatio,
): { min: number; max: number } {
  const values: number[] = [];
  for (const img of slide.images || []) values.push(img.zIndex ?? 0);
  for (const vid of slide.videos || []) values.push(vid.zIndex ?? 0);
  for (const aud of slide.audios || []) values.push(aud.zIndex ?? 0);
  for (const txt of slide.text || []) values.push(txt.zIndex ?? 0);
  if (isReferenceSlide) {
    const keys: SongStyleKey[] = [
      'songTitleStyle',
      'songLyricsStyle',
      'songTranslationStyle',
      'bottomLeftTextStyle',
      'bottomRightTextStyle',
    ];
    for (const key of keys) {
      const box = getCanvasElementBox(slide, { kind: 'songStyle', key }, aspectRatio);
      if (box) values.push(box.zIndex);
    }
  }
  if (!values.length) return { min: 0, max: 0 };
  return { min: Math.min(...values), max: Math.max(...values) };
}

const SONG_STYLE_ORDER: SongStyleKey[] = [
  'songTitleStyle',
  'songLyricsStyle',
  'songTranslationStyle',
  'bottomLeftTextStyle',
  'bottomRightTextStyle',
];

function getOrderedSlideLayerRefs(
  slide: PresentationTemplateSlide,
  isReferenceSlide: boolean,
  aspectRatio: AspectRatio,
): Array<{ ref: CanvasElementRef; zIndex: number; paintOrder: number }> {
  const entries: Array<{ ref: CanvasElementRef; zIndex: number; paintOrder: number }> = [];
  let paintOrder = 0;

  for (const img of slide.images || []) {
    entries.push({ ref: { kind: 'image', id: img.id }, zIndex: img.zIndex ?? 0, paintOrder });
    paintOrder += 1;
  }
  for (const vid of slide.videos || []) {
    entries.push({ ref: { kind: 'video', id: vid.id }, zIndex: vid.zIndex ?? 0, paintOrder });
    paintOrder += 1;
  }
  for (const aud of slide.audios || []) {
    entries.push({ ref: { kind: 'audio', id: aud.id }, zIndex: aud.zIndex ?? 0, paintOrder });
    paintOrder += 1;
  }
  for (const txt of slide.text || []) {
    entries.push({ ref: { kind: 'text', id: txt.id }, zIndex: txt.zIndex ?? 0, paintOrder });
    paintOrder += 1;
  }
  if (isReferenceSlide) {
    for (const key of SONG_STYLE_ORDER) {
      const ref: CanvasElementRef = { kind: 'songStyle', key };
      const box = getCanvasElementBox(slide, ref, aspectRatio);
      if (box) {
        entries.push({ ref, zIndex: box.zIndex, paintOrder });
        paintOrder += 1;
      }
    }
  }

  return entries.sort((a, b) => a.zIndex - b.zIndex || a.paintOrder - b.paintOrder);
}

export function adjustElementZIndex(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  direction: 'front' | 'back' | 'forward' | 'backward',
  isReferenceSlide: boolean,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const ordered = getOrderedSlideLayerRefs(slide, isReferenceSlide, aspectRatio);
  const currentIndex = ordered.findIndex((item) => isSameElementRef(item.ref, ref));
  if (currentIndex === -1 || ordered.length <= 1) return slide;

  const targetIndex =
    direction === 'front'
      ? ordered.length - 1
      : direction === 'back'
        ? 0
        : direction === 'forward'
          ? Math.min(ordered.length - 1, currentIndex + 1)
          : Math.max(0, currentIndex - 1);

  const nextOrdered = [...ordered];
  if (targetIndex !== currentIndex) {
    const [moved] = nextOrdered.splice(currentIndex, 1);
    nextOrdered.splice(targetIndex, 0, moved);
  }

  let nextSlide = slide;
  for (let i = 0; i < nextOrdered.length; i += 1) {
    const item = nextOrdered[i];
    const desiredZ = i + 1;
    if (item.zIndex !== desiredZ) {
      nextSlide = updateElementBounds(nextSlide, item.ref, { zIndex: desiredZ }, aspectRatio);
    }
  }
  return nextSlide;
}

export function reorderSlidesKeepRef(
  slides: PresentationTemplateSlide[],
  referenceSlideIndex: number,
  fromIndex: number,
  toIndex: number,
): { slides: PresentationTemplateSlide[]; referenceSlideIndex: number } {
  if (
    fromIndex === toIndex
    || fromIndex < 0
    || toIndex < 0
    || fromIndex >= slides.length
    || toIndex >= slides.length
  ) {
    return { slides, referenceSlideIndex };
  }
  const nextSlides = [...slides];
  const [moved] = nextSlides.splice(fromIndex, 1);
  nextSlides.splice(toIndex, 0, moved);

  let nextRef = referenceSlideIndex;
  if (referenceSlideIndex === fromIndex) {
    nextRef = toIndex;
  } else if (fromIndex < referenceSlideIndex && toIndex >= referenceSlideIndex) {
    nextRef = referenceSlideIndex - 1;
  } else if (fromIndex > referenceSlideIndex && toIndex <= referenceSlideIndex) {
    nextRef = referenceSlideIndex + 1;
  }
  return { slides: nextSlides, referenceSlideIndex: nextRef };
}

/**
 * Inserts a blank slide after `atIndex`, inheriting the reference slide's background
 * and shifting `referenceSlideIndex` if needed (matching saisongs slideOperations).
 */
export function insertBlankSlideAfter(
  slides: PresentationTemplateSlide[],
  atIndex: number,
  referenceSlideIndex: number,
): { slides: PresentationTemplateSlide[]; referenceSlideIndex: number; newSlideIndex: number } {
  const refSlide = slides[referenceSlideIndex] || slides[0];
  const newSlide: PresentationTemplateSlide = {
    background: refSlide?.background
      ? { ...refSlide.background }
      : { type: 'color', value: '#1a1a2e', opacity: 1 },
    images: [],
    videos: [],
    audios: [],
    text: [],
  };
  const insertAt = atIndex + 1;
  const nextSlides = [
    ...slides.slice(0, insertAt),
    newSlide,
    ...slides.slice(insertAt),
  ];
  const nextReferenceIndex = atIndex < referenceSlideIndex
    ? referenceSlideIndex + 1
    : referenceSlideIndex;
  return {
    slides: nextSlides,
    referenceSlideIndex: nextReferenceIndex,
    newSlideIndex: insertAt,
  };
}

export function buildImportedSongOverlays(
  song: { name: string; lyrics?: string | null; meaning?: string | null },
  aspectRatio: AspectRatio,
  startZIndex: number,
  suffix = Date.now().toString(36),
): PresentationTextOverlay[] {
  const { width, height } = getSlideDimensions(aspectRatio);
  const scaleX = width / 1920;
  const scaleY = height / 1080;
  const marginX = Math.round(40 * scaleX);
  const boxWidth = width - marginX * 2;
  const overlays: PresentationTextOverlay[] = [
    {
      id: `text-${suffix}-title`,
      content: song.name,
      x: `${marginX}px`,
      y: `${Math.round(54 * scaleY)}px`,
      width: `${boxWidth}px`,
      height: `${Math.round(100 * scaleY)}px`,
      fontSize: `${Math.round(48 * scaleY)}px`,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#ffffff',
      opacity: 1,
      zIndex: startZIndex + 1,
    },
  ];

  const lyrics = song.lyrics?.trim();
  if (lyrics) {
    overlays.push({
      id: `text-${suffix}-lyrics`,
      content: lyrics,
      x: `${marginX}px`,
      y: `${Math.round(200 * scaleY)}px`,
      width: `${boxWidth}px`,
      height: `${Math.round(520 * scaleY)}px`,
      fontSize: `${Math.round(38 * scaleY)}px`,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#ffffff',
      opacity: 1,
      zIndex: startZIndex + 2,
    });
  }

  const meaning = song.meaning?.trim();
  if (meaning) {
    overlays.push({
      id: `text-${suffix}-meaning`,
      content: meaning,
      x: `${marginX}px`,
      y: `${Math.round(790 * scaleY)}px`,
      width: `${boxWidth}px`,
      height: `${Math.round(200 * scaleY)}px`,
      fontSize: `${Math.round(24 * scaleY)}px`,
      fontWeight: 'normal',
      fontStyle: 'italic',
      textAlign: 'center',
      color: '#cccccc',
      opacity: 1,
      zIndex: startZIndex + 3,
    });
  }

  return overlays;
}

export interface MeasuredTextSize {
  width: number;
  height: number;
}

export type TextOverlayMeasurer = (
  overlay: PresentationTextOverlay,
  maxWidth: number,
) => MeasuredTextSize | null;

function parseOverlayFontSize(raw: string | undefined, fallback = 16): number {
  const match = raw?.trim().match(/^([\d.]+)(px|rem|em)?$/i);
  if (!match) return fallback;
  const size = Number.parseFloat(match[1]) * (match[2] === 'rem' || match[2] === 'em' ? 16 : 1);
  return Number.isFinite(size) && size > 0 ? size : fallback;
}

function isOverlayBoldWeight(raw: string | undefined): boolean {
  if (!raw) return false;
  if (raw === 'bold') return true;
  const numeric = Number.parseInt(raw, 10);
  return Number.isFinite(numeric) && numeric >= 600;
}

function htmlToPlainLines(content: string): string[] {
  const normalized = content
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n?/g, '\n')
    .replace(/<br\b[^>]*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

  const lines = normalized.split('\n');
  while (lines.length > 0 && lines[0].trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  return lines;
}

function estimateStringWidth(text: string, fontSize: number, isBold: boolean): number {
  const latinFactor = isBold ? 0.62 : 0.56;
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    width += fontSize * (code > 0x024f ? 0.88 : ch === ' ' ? 0.3 : latinFactor);
  }
  return width;
}

/**
 * Pure cross-platform fallback estimator for a text overlay's tight pixel bounds
 * when DOM text measurement is unavailable (e.g. native platforms or unit tests).
 */
export function estimateTextOverlaySize(
  overlay: PresentationTextOverlay,
  maxWidth: number,
): MeasuredTextSize | null {
  if (!overlay.content?.trim()) return null;
  const plainLines = htmlToPlainLines(overlay.content);
  if (plainLines.length === 0) return null;

  const fontSize = parseOverlayFontSize(overlay.fontSize, 16);
  const isBold = isOverlayBoldWeight(overlay.fontWeight);
  const lineHeight = Math.max(8, fontSize * 1.15);
  const clampMax = Math.max(40, maxWidth);

  let maxLineWidth = 0;
  let totalLines = 0;

  for (const rawLine of plainLines) {
    const line = rawLine.trim();
    if (!line) {
      totalLines += 1;
      continue;
    }
    const lineWidth = estimateStringWidth(line, fontSize, isBold);
    if (lineWidth <= clampMax) {
      totalLines += 1;
      if (lineWidth > maxLineWidth) maxLineWidth = lineWidth;
      continue;
    }

    const words = line.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      const candidateWidth = estimateStringWidth(candidate, fontSize, isBold);
      if (candidateWidth <= clampMax || !current) {
        current = candidate;
        const clampedCandidate = Math.min(clampMax, candidateWidth);
        if (clampedCandidate > maxLineWidth) maxLineWidth = clampedCandidate;
      } else {
        totalLines += 1;
        current = word;
        const wordWidth = Math.min(clampMax, estimateStringWidth(word, fontSize, isBold));
        if (wordWidth > maxLineWidth) maxLineWidth = wordWidth;
      }
    }
    if (current) {
      totalLines += 1;
    }
  }

  const padX = Math.max(20, Math.ceil(maxLineWidth * 0.06), Math.ceil(fontSize * 0.6));
  const padY = Math.max(10, Math.ceil(fontSize * 0.25));
  return {
    width: Math.ceil(maxLineWidth + padX),
    height: Math.ceil(Math.max(1, totalLines) * lineHeight + padY),
  };
}

/**
 * Trims one or more text overlays tightly around their rendered text content,
 * preserving each overlay's horizontal and vertical alignment anchors.
 * Non-text elements and empty text overlays are left unchanged.
 */
export function trimTextOverlaysToContent(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  aspectRatio: AspectRatio,
  measurer?: TextOverlayMeasurer,
): PresentationTemplateSlide {
  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);
  let nextSlide = slide;

  for (const ref of refs) {
    if (ref.kind !== 'text') continue;
    if (isElementLocked(nextSlide, ref)) continue;
    const overlay = (nextSlide.text || []).find((item) => item.id === ref.id);
    if (!overlay || !overlay.content?.trim()) continue;
    const box = getCanvasElementBox(nextSlide, ref, aspectRatio);
    if (!box) continue;

    const maxMeasureWidth = Math.min(slideW, Math.max(40, box.width));
    const measured = measurer?.(overlay, maxMeasureWidth)
      ?? estimateTextOverlaySize(overlay, maxMeasureWidth);
    if (!measured) continue;

    const nextWidth = Math.max(40, Math.min(slideW, Math.ceil(measured.width)));
    const nextHeight = Math.max(24, Math.min(slideH, Math.ceil(measured.height)));

    const textAlign = overlay.textAlign || 'center';
    const rawX = textAlign === 'left'
      ? box.x
      : textAlign === 'right'
        ? box.x + box.width - nextWidth
        : Math.round(box.x + (box.width - nextWidth) / 2);

    const verticalAlign = overlay.verticalAlign || 'top';
    const rawY = verticalAlign === 'middle'
      ? Math.round(box.y + (box.height - nextHeight) / 2)
      : verticalAlign === 'bottom'
        ? box.y + box.height - nextHeight
        : box.y;

    const nextX = Math.max(0, Math.min(Math.max(0, slideW - nextWidth), rawX));
    const nextY = Math.max(0, Math.min(Math.max(0, slideH - nextHeight), rawY));

    nextSlide = updateElementBounds(
      nextSlide,
      ref,
      { x: nextX, y: nextY, width: nextWidth, height: nextHeight },
      aspectRatio,
    );
  }

  return nextSlide;
}

export type ResizeDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/**
 * Computes clamped element bounds after dragging any of the 8 resize anchor points,
 * pinning the opposite edge/corner and keeping the element inside slide bounds.
 */
export function computeResizedBounds(
  start: { x: number; y: number; width: number; height: number },
  direction: ResizeDirection,
  dx: number,
  dy: number,
  slideWidth: number,
  slideHeight: number,
  minWidth = 40,
  minHeight = 24,
): { x: number; y: number; width: number; height: number } {
  const right = start.x + start.width;
  const bottom = start.y + start.height;

  let nextX = start.x;
  let nextY = start.y;
  let nextWidth = start.width;
  let nextHeight = start.height;

  if (direction.includes('w')) {
    const maxLeft = Math.max(0, right - minWidth);
    nextX = Math.round(Math.max(0, Math.min(maxLeft, start.x + dx)));
    nextWidth = Math.max(minWidth, Math.round(right - nextX));
  } else if (direction.includes('e')) {
    const maxW = Math.max(minWidth, slideWidth - start.x);
    nextWidth = Math.round(Math.max(minWidth, Math.min(maxW, start.width + dx)));
  }

  if (direction.includes('n')) {
    const maxTop = Math.max(0, bottom - minHeight);
    nextY = Math.round(Math.max(0, Math.min(maxTop, start.y + dy)));
    nextHeight = Math.max(minHeight, Math.round(bottom - nextY));
  } else if (direction.includes('s')) {
    const maxH = Math.max(minHeight, slideHeight - start.y);
    nextHeight = Math.round(Math.max(minHeight, Math.min(maxH, start.height + dy)));
  }

  return { x: nextX, y: nextY, width: nextWidth, height: nextHeight };
}
