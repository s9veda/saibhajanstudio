import { Platform } from 'react-native';
import type { PresentationTextOverlay } from './presentation';
import { nativeHtml, sanitizeSlideHtml } from './presentationHtml';
import type { MeasuredTextSize } from './templateEditorOps';
import { SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO, templateTextStyle } from './templateLayout';

/**
 * Measures the tight rendered pixel bounds of a text overlay in the browser DOM
 * at full 1x slide scale so trimming keeps line wraps intact without clipping.
 * Returns `null` on non-web platforms so callers can fall back to estimation.
 */
export function measureTextOverlayInDom(
  overlay: PresentationTextOverlay,
  maxWidth: number,
): MeasuredTextSize | null {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || !document.body) {
    return null;
  }
  if (!overlay.content?.trim()) {
    return null;
  }

  const textStyle = templateTextStyle(
    overlay,
    { fontSize: 16, color: '#ffffff', fontWeight: '400' },
    1,
  );
  const clampedMaxWidth = Math.max(40, Math.round(maxWidth));
  const lineHeight = Math.max(8, textStyle.fontSize * SLIDE_OVERLAY_TEXT_LINE_HEIGHT_RATIO);

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '-99999px';
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.display = 'inline-block';
  host.style.width = 'fit-content';
  host.style.maxWidth = `${clampedMaxWidth}px`;
  host.style.textAlign = 'left';
  host.style.fontSize = `${textStyle.fontSize}px`;
  host.style.lineHeight = `${lineHeight}px`;
  host.style.fontWeight = String(textStyle.fontWeight);
  host.style.fontStyle = textStyle.fontStyle;
  if (textStyle.fontFamily) {
    host.style.fontFamily = textStyle.fontFamily;
  }
  host.style.wordBreak = 'break-word';
  host.style.overflowWrap = 'break-word';
  host.style.boxSizing = 'border-box';
  host.style.margin = '0';
  host.style.padding = '0';

  host.innerHTML = sanitizeSlideHtml(nativeHtml(overlay.content));
  for (const paragraph of host.querySelectorAll('p')) {
    paragraph.style.marginTop = '0';
    paragraph.style.marginBottom = '0';
  }

  document.body.appendChild(host);
  try {
    const hostRect = host.getBoundingClientRect();
    let tightWidth = hostRect.width;
    let tightHeight = hostRect.height;

    if (typeof document.createRange === 'function') {
      const range = document.createRange();
      range.selectNodeContents(host);
      const rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0,
      );
      if (rects.length > 0) {
        let minLeft = Infinity;
        let maxRight = -Infinity;
        let minTop = Infinity;
        let maxBottom = -Infinity;
        for (const rect of rects) {
          if (rect.left < minLeft) minLeft = rect.left;
          if (rect.right > maxRight) maxRight = rect.right;
          if (rect.top < minTop) minTop = rect.top;
          if (rect.bottom > maxBottom) maxBottom = rect.bottom;
        }
        if (maxRight > minLeft) {
          tightWidth = maxRight - minLeft;
        }
        if (maxBottom > minTop) {
          tightHeight = Math.max(hostRect.height, maxBottom - minTop);
        }
      }
    }

    if (tightWidth <= 0 || tightHeight <= 0) {
      return null;
    }

    const padX = Math.max(20, Math.ceil(tightWidth * 0.06), Math.ceil(textStyle.fontSize * 0.6));
    const padY = Math.max(10, Math.ceil(textStyle.fontSize * 0.25));
    return {
      width: Math.ceil(tightWidth + padX),
      height: Math.ceil(tightHeight + padY),
    };
  } finally {
    host.remove();
  }
}
