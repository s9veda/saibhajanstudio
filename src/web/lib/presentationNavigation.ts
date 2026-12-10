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
