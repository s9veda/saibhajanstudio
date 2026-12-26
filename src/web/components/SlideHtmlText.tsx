import { createElement, memo, useMemo, type CSSProperties } from 'react';
import RenderHtml from '@native-html/render';
import { Platform } from 'react-native';
import { sanitizeSlideHtml, SLIDE_HTML_TAGS_STYLES } from '../lib/presentationHtml';
import { DEFAULT_TEMPLATE_FONT_FAMILY } from '../lib/templateFonts';

const DEFAULT_NATIVE_TEXT_PROPS = { selectable: false, allowFontScaling: false };
const WEB_RESET_STYLE_ID = 'sbs-slide-html-reset';

let webResetInjected = false;

function ensureWebResetStyle(): void {
  if (webResetInjected || typeof document === 'undefined' || !document.head) return;
  webResetInjected = true;
  if (document.getElementById(WEB_RESET_STYLE_ID)) return;
  const styleEl = document.createElement('style');
  styleEl.id = WEB_RESET_STYLE_ID;
  styleEl.textContent = '.sbs-slide-html p{margin-top:0;margin-bottom:0;}';
  document.head.appendChild(styleEl);
}

export interface SlideHtmlTextProps {
  html: string;
  contentWidth: number;
  color: string;
  fontSize: number;
  fontWeight: CSSProperties['fontWeight'];
  fontStyle: 'normal' | 'italic';
  textAlign: 'left' | 'center' | 'right';
  fontFamily?: string;
  lineHeight: number;
  opacity?: number;
}

/**
 * Memoized rich HTML text renderer for slide canvases and thumbnails.
 * Uses sanitized native HTML on web (avoiding heavy TRenderEngine parsing per thumbnail)
 * and memoized @native-html/render on iOS/Android.
 */
export const SlideHtmlText = memo(function SlideHtmlText({
  html,
  contentWidth,
  color,
  fontSize,
  fontWeight,
  fontStyle,
  textAlign,
  fontFamily = DEFAULT_TEMPLATE_FONT_FAMILY,
  lineHeight,
  opacity = 1,
}: SlideHtmlTextProps) {
  const sanitized = useMemo(
    () => (Platform.OS === 'web' ? sanitizeSlideHtml(html) : html),
    [html],
  );
  const nativeSource = useMemo(() => ({ html }), [html]);
  const nativeBaseStyle = useMemo(
    () => ({
      color,
      fontSize,
      fontWeight: (fontWeight ? String(fontWeight) : '400') as
        | '100'
        | '200'
        | '300'
        | '400'
        | '500'
        | '600'
        | '700'
        | '800'
        | '900'
        | 'normal'
        | 'bold',
      fontStyle,
      textAlign,
      fontFamily,
      lineHeight,
      ...(opacity !== 1 ? { opacity } : {}),
    }),
    [color, fontSize, fontWeight, fontStyle, textAlign, fontFamily, lineHeight, opacity],
  );

  if (Platform.OS === 'web') {
    ensureWebResetStyle();
    return createElement('div', {
      className: 'sbs-slide-html',
      style: {
        color,
        fontSize,
        fontWeight,
        fontStyle,
        textAlign,
        fontFamily,
        lineHeight: `${lineHeight}px`,
        ...(opacity !== 1 ? { opacity } : {}),
        width: '100%',
        wordBreak: 'break-word',
        overflowWrap: 'break-word',
        userSelect: 'none',
        pointerEvents: 'none',
      } satisfies CSSProperties,
      dangerouslySetInnerHTML: { __html: sanitized },
    });
  }

  return (
    <RenderHtml
      contentWidth={contentWidth}
      defaultTextProps={DEFAULT_NATIVE_TEXT_PROPS}
      baseStyle={nativeBaseStyle}
      source={nativeSource}
      tagsStyles={SLIDE_HTML_TAGS_STYLES}
    />
  );
});
