export type PresentationKeyAction =
  | 'next'
  | 'previous'
  | 'first'
  | 'last'
  | 'exitPresentation'
  | 'closeTemplatePicker'
  | 'toggleFullscreen'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset';

export interface WebKeyEventInput {
  key: string;
  code?: string;
  keyCode?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  isEditableTarget?: boolean;
  showTemplatePicker?: boolean;
  isSongSlide?: boolean;
}

export function isEscapeKey(input: Pick<WebKeyEventInput, 'key' | 'code' | 'keyCode'>): boolean {
  return input.key === 'Escape' || input.key === 'Esc' || input.code === 'Escape' || input.keyCode === 27;
}

export function clampSlideIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(total - 1, Math.max(0, index));
}

export function nextSlideIndex(current: number, total: number): number {
  return clampSlideIndex(current + 1, total);
}

export function previousSlideIndex(current: number, total: number): number {
  return clampSlideIndex(current - 1, total);
}

export function adjustLyricsZoom(current: number, delta: number): number {
  const next = Math.round((current + delta) * 10) / 10;
  return Math.min(1.5, Math.max(0.5, next));
}

export interface ZoomableSlideBox {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex?: number;
}

/**
 * Adjusts lyrics and translation boxes with independent zooms:
 * - Lyrics stay top-anchored (`lyrics.y` unchanged); translations stay bottom-anchored (`bottomLimitY`).
 * - Lyrics zoom (`lyricsZoom`) controls lyrics font size and box height.
 * - Translation zoom (`meaningZoom`) controls translation font size and box height independently.
 * - The divider between lyrics and translation can be dragged to adjust box sizes further.
 */
export function resolveZoomedSlideBoxes(params: {
  lyricsZoom: number;
  meaningZoom: number;
  slideHeight: number;
  hasMeaning: boolean;
  titleY: number;
  titleFontSize: number;
  lyrics: ZoomableSlideBox;
  lyricsFontSize: number;
  meaning: ZoomableSlideBox;
  meaningFontSize: number;
  bottomLimitY?: number;
}): { lyrics: ZoomableSlideBox; meaning: ZoomableSlideBox } {
  const { lyricsZoom, meaningZoom, slideHeight, hasMeaning, lyrics, meaning, meaningFontSize } = params;
  const bottomLimitY = params.bottomLimitY ?? slideHeight * 0.9;
  const lyricsTopY = lyrics.y;

  let adjustedMeaningY = meaning.y;
  let adjustedMeaningHeight = meaning.height;
  if (hasMeaning) {
    const meaningBottomY = Math.min(Math.max(meaning.y + meaning.height, meaning.y), bottomLimitY);
    const minLyricsReserve = Math.round(lyrics.height * Math.min(1, lyricsZoom));
    const maxMeaningHeight = Math.max(0, Math.round(meaningBottomY - lyricsTopY - minLyricsReserve - 12));
    const maxBaseMeaningHeight = Math.max(0, Math.round(meaningBottomY - meaning.y));
    const desiredMeaningHeight = lyricsZoom === 1 && meaningZoom === 1
      ? Math.min(meaning.height, maxBaseMeaningHeight)
      : Math.max(
          Math.round(meaning.height * meaningZoom),
          Math.min(meaning.height, Math.round(meaningFontSize * meaningZoom * 4)),
        );
    adjustedMeaningHeight = Math.min(desiredMeaningHeight, maxMeaningHeight);
    adjustedMeaningY = Math.round(meaningBottomY - adjustedMeaningHeight);
  }

  const maxBottomY = hasMeaning
    ? adjustedMeaningY - 12
    : bottomLimitY - 12;
  const maxLyricsHeight = Math.max(0, Math.round(Math.min(slideHeight * 0.85, maxBottomY - lyricsTopY)));
  const expandedLyricsHeight = lyricsZoom > 1 || !hasMeaning
    ? Math.max(Math.min(lyrics.height, maxLyricsHeight), maxLyricsHeight)
    : Math.min(lyrics.height, maxLyricsHeight);

  return {
    lyrics: {
      ...lyrics,
      y: Math.round(lyricsTopY),
      height: expandedLyricsHeight,
    },
    meaning: {
      ...meaning,
      y: adjustedMeaningY,
      height: adjustedMeaningHeight,
    },
  };
}

/**
 * Captures horizontal swipes early so child ScrollViews do not steal them,
 * while letting vertical scrolling and taps pass through.
 */
export function shouldCaptureHorizontalSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2;
}

/**
 * Resolves a completed or terminated swipe gesture into a slide direction.
 * Supports both deliberate drags and quick flicks.
 */
export function resolveSwipeDirection(dx: number, dy: number, vx = 0): 'next' | 'previous' | null {
  if (Math.abs(dx) <= Math.abs(dy) * 1.2) return null;
  const passedDistance = Math.abs(dx) >= 36;
  const passedQuickFlick = Math.abs(dx) >= 16 && Math.abs(vx) >= 0.25;
  if (!passedDistance && !passedQuickFlick) return null;
  return dx < 0 ? 'next' : 'previous';
}

/**
 * True for form controls with no text to edit (dropdowns, color swatches, sliders, checkboxes).
 * They keep focus after use, so Escape should still reach the surrounding editor.
 */
export function isPickerEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as { tagName?: string; type?: string };
  const tagName = element.tagName?.toUpperCase();
  if (tagName === 'SELECT') return true;
  return tagName === 'INPUT' && ['color', 'range', 'checkbox', 'radio'].includes(element.type?.toLowerCase() ?? '');
}

export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (element.isContentEditable) return true;
  const tagName = element.tagName?.toUpperCase();
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }
  const role = element.getAttribute?.('role')?.toLowerCase();
  return role === 'textbox' || role === 'combobox';
}

export function resolveWebPresentationKeyAction(input: WebKeyEventInput): PresentationKeyAction | null {
  if (input.metaKey || input.ctrlKey || input.altKey) {
    return null;
  }

  if (isEscapeKey(input)) {
    return input.showTemplatePicker ? 'closeTemplatePicker' : 'exitPresentation';
  }

  if (input.showTemplatePicker || input.isEditableTarget) {
    return null;
  }

  switch (input.key) {
    case 'ArrowRight':
    case 'ArrowDown':
    case 'PageDown':
    case ' ':
      return 'next';
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'PageUp':
    case 'Backspace':
      return 'previous';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    case 'f':
    case 'F':
      return 'toggleFullscreen';
    case '+':
    case '=':
      return input.isSongSlide ? 'zoomIn' : null;
    case '-':
    case '_':
      return input.isSongSlide ? 'zoomOut' : null;
    case '0':
      return input.isSongSlide ? 'zoomReset' : null;
    default:
      return null;
  }
}
