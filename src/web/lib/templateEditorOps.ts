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

export const AVAILABLE_TEMPLATE_FONTS: Array<{ label: string; value: string }> = [
  { label: 'Default', value: '' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", serif' },
  { label: 'Verdana', value: 'Verdana, sans-serif' },
  { label: 'Courier New', value: '"Courier New", monospace' },
  { label: 'Devanagari', value: '"Noto Sans Devanagari", sans-serif' },
  { label: 'Telugu', value: '"Noto Sans Telugu", sans-serif' },
  { label: 'Tamil', value: '"Noto Sans Tamil", sans-serif' },
];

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

export function updateElementBounds(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  patch: Partial<ElementBox>,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const clampWidth = patch.width !== undefined ? Math.max(40, Math.round(patch.width)) : undefined;
  const clampHeight = patch.height !== undefined ? Math.max(24, Math.round(patch.height)) : undefined;

  if (ref.kind === 'text') {
    return {
      ...slide,
      text: (slide.text || []).map((item): PresentationTextOverlay =>
        item.id === ref.id ? patchPositionedOverlay(item, patch, clampWidth, clampHeight) : item,
      ),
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
    const box = getCanvasElementBox(nextSlide, ref, aspectRatio);
    if (!box) continue;
    const nextX = Math.max(0, Math.min(Math.max(0, slideW - box.width), Math.round(box.x + dx)));
    const nextY = Math.max(0, Math.min(Math.max(0, slideH - box.height), Math.round(box.y + dy)));
    nextSlide = updateElementBounds(nextSlide, ref, { x: nextX, y: nextY }, aspectRatio);
  }
  return nextSlide;
}

export function applyElementAlignment(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  alignment: SlideAlignment,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const box = getCanvasElementBox(slide, ref, aspectRatio);
  if (!box) return slide;
  const { width: slideW, height: slideH } = getSlideDimensions(aspectRatio);

  switch (alignment) {
    case 'left':
      return updateElementBounds(slide, ref, { x: 0 }, aspectRatio);
    case 'center':
      return updateElementBounds(slide, ref, { x: Math.round((slideW - box.width) / 2) }, aspectRatio);
    case 'right':
      return updateElementBounds(slide, ref, { x: Math.round(slideW - box.width) }, aspectRatio);
    case 'top':
      return updateElementBounds(slide, ref, { y: 0 }, aspectRatio);
    case 'middle':
      return updateElementBounds(slide, ref, { y: Math.round((slideH - box.height) / 2) }, aspectRatio);
    case 'bottom':
      return updateElementBounds(slide, ref, { y: Math.round(slideH - box.height) }, aspectRatio);
  }
}

export function applyGroupAlignment(
  slide: PresentationTemplateSlide,
  refs: CanvasElementRef[],
  alignment: SlideAlignment,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  if (refs.length === 0) return slide;
  if (refs.length === 1) {
    return applyElementAlignment(slide, refs[0], alignment, aspectRatio);
  }
  const boxes = refs
    .map((ref) => ({ ref, box: getCanvasElementBox(slide, ref, aspectRatio) }))
    .filter((entry): entry is { ref: CanvasElementRef; box: ElementBox } => entry.box !== null);
  if (boxes.length <= 1) {
    return boxes.length === 1
      ? applyElementAlignment(slide, boxes[0].ref, alignment, aspectRatio)
      : slide;
  }

  const minX = Math.min(...boxes.map((b) => b.box.x));
  const maxX = Math.max(...boxes.map((b) => b.box.x + b.box.width));
  const minY = Math.min(...boxes.map((b) => b.box.y));
  const maxY = Math.max(...boxes.map((b) => b.box.y + b.box.height));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  let nextSlide = slide;
  for (const { ref, box } of boxes) {
    if (alignment === 'left') nextSlide = updateElementBounds(nextSlide, ref, { x: minX }, aspectRatio);
    else if (alignment === 'center') nextSlide = updateElementBounds(nextSlide, ref, { x: Math.round(centerX - box.width / 2) }, aspectRatio);
    else if (alignment === 'right') nextSlide = updateElementBounds(nextSlide, ref, { x: Math.round(maxX - box.width) }, aspectRatio);
    else if (alignment === 'top') nextSlide = updateElementBounds(nextSlide, ref, { y: minY }, aspectRatio);
    else if (alignment === 'middle') nextSlide = updateElementBounds(nextSlide, ref, { y: Math.round(centerY - box.height / 2) }, aspectRatio);
    else if (alignment === 'bottom') nextSlide = updateElementBounds(nextSlide, ref, { y: Math.round(maxY - box.height) }, aspectRatio);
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
      nextText.push({ ...entry.data, id, x, y });
      pastedRefs.push({ kind: 'text', id });
    } else if (entry.kind === 'image') {
      nextImages.push({ ...entry.data, id, x, y });
      pastedRefs.push({ kind: 'image', id });
    } else if (entry.kind === 'video') {
      nextVideos.push({ ...entry.data, id, x, y });
      pastedRefs.push({ kind: 'video', id });
    } else {
      nextAudios.push({ ...entry.data, id, x, y });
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

export function adjustElementZIndex(
  slide: PresentationTemplateSlide,
  ref: CanvasElementRef,
  direction: 'front' | 'back' | 'forward' | 'backward',
  isReferenceSlide: boolean,
  aspectRatio: AspectRatio,
): PresentationTemplateSlide {
  const box = getCanvasElementBox(slide, ref, aspectRatio);
  if (!box) return slide;
  const range = getSlideZIndexRange(slide, isReferenceSlide, aspectRatio);
  let nextZ = box.zIndex;
  if (direction === 'front') nextZ = range.max + 1;
  else if (direction === 'back') nextZ = Math.max(0, range.min - 1);
  else if (direction === 'forward') nextZ = box.zIndex + 1;
  else nextZ = Math.max(0, box.zIndex - 1);
  return updateElementBounds(slide, ref, { zIndex: nextZ }, aspectRatio);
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
