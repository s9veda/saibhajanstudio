import { Platform } from 'react-native';

/**
 * On web, mouse/touch clicks focus pressable elements and some browsers draw
 * a focus ring around them. Hide that ring for pointer input only, and keep it
 * for keyboard (Tab) navigation.
 */
export function installWebFocusRingSuppression() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return () => {};

  const style = document.createElement('style');
  style.setAttribute('data-focus-ring', '');
  style.textContent = 'body[data-input="pointer"] :focus { outline: none !important; }';
  document.head.appendChild(style);

  const markPointer = () => {
    document.body?.setAttribute('data-input', 'pointer');
  };
  const markKeyboard = (event: KeyboardEvent) => {
    if (event.key === 'Tab') document.body?.removeAttribute('data-input');
  };

  window.addEventListener('pointerdown', markPointer, true);
  window.addEventListener('mousedown', markPointer, true);
  window.addEventListener('touchstart', markPointer, true);
  window.addEventListener('keydown', markKeyboard, true);

  return () => {
    window.removeEventListener('pointerdown', markPointer, true);
    window.removeEventListener('mousedown', markPointer, true);
    window.removeEventListener('touchstart', markPointer, true);
    window.removeEventListener('keydown', markKeyboard, true);
    style.remove();
  };
}
