import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { isEscapeKey } from './presentationNavigation';

export function hasOpenModalDialog(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('[aria-modal="true"][role="dialog"]'));
}

const handledKeyEvents = new WeakSet<KeyboardEvent>();
let escapeHandledInKeyDown = false;
let escapeKeyUpResetAttached = false;

function detachEscapeKeyUpReset() {
  if (!escapeKeyUpResetAttached || typeof window === 'undefined') return;
  escapeKeyUpResetAttached = false;
  window.removeEventListener('keyup', handleEscapeKeyUpReset, false);
}

function handleEscapeKeyUpReset(event: KeyboardEvent) {
  if (!isEscapeKey(event)) return;
  escapeHandledInKeyDown = false;
  detachEscapeKeyUpReset();
}

function markEscapeHandledInKeyDown() {
  escapeHandledInKeyDown = true;
  if (!escapeKeyUpResetAttached && typeof window !== 'undefined') {
    escapeKeyUpResetAttached = true;
    window.addEventListener('keyup', handleEscapeKeyUpReset, false);
  }
}

/**
 * Registers capture-phase `keydown` listeners across `window` and `document` on web,
 * plus an `Escape` `keyup` fallback when a browser/webview skips `keydown` for `Escape`.
 * `onKeyEvent` returns `true` when it consumed the event.
 */
export function useWebKeyEvents(onKeyEvent: (event: KeyboardEvent) => boolean, enabled = true) {
  const handlerRef = useRef(onKeyEvent);
  useEffect(() => {
    handlerRef.current = onKeyEvent;
  });

  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined') return;

    const tryHandle = (event: KeyboardEvent): boolean => {
      if (handledKeyEvents.has(event)) return false;
      const handled = handlerRef.current(event);
      if (!handled) return false;
      handledKeyEvents.add(event);
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      return true;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEscapeKey(event) && !handledKeyEvents.has(event)) {
        escapeHandledInKeyDown = false;
        detachEscapeKeyUpReset();
      }
      if (tryHandle(event) && isEscapeKey(event)) {
        markEscapeHandledInKeyDown();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!isEscapeKey(event) || handledKeyEvents.has(event)) return;
      if (escapeHandledInKeyDown) {
        handledKeyEvents.add(event);
        escapeHandledInKeyDown = false;
        detachEscapeKeyUpReset();
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        return;
      }
      tryHandle(event);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    const hasDocument = typeof document !== 'undefined';
    if (hasDocument) {
      document.addEventListener('keydown', handleKeyDown, true);
      document.addEventListener('keyup', handleKeyUp, true);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      if (hasDocument) {
        document.removeEventListener('keydown', handleKeyDown, true);
        document.removeEventListener('keyup', handleKeyUp, true);
      }
    };
  }, [enabled]);
}

/**
 * Registers a web-only `Escape` key handler while ignoring modifier chords
 * and open modal dialogs.
 */
export function useWebEscape(onEscape: () => void, enabled = true) {
  const onEscapeRef = useRef(onEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useWebKeyEvents((event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (!isEscapeKey(event) || hasOpenModalDialog()) return false;
    onEscapeRef.current();
    return true;
  }, enabled);
}
