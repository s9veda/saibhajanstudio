const DANGEROUS_BLOCK_TAGS_RE =
  /<(script|style|iframe|object|embed|svg|form|textarea|button)\b[\s\S]*?<\/\1\s*>/gi;

export interface WysiwygSelectionState {
  hasSelection: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
}

export const EMPTY_WYSIWYG_SELECTION: WysiwygSelectionState = {
  hasSelection: false,
  bold: false,
  italic: false,
  underline: false,
  color: null,
};

export interface WysiwygEditorHandle {
  applyCommand: (cmd: 'bold' | 'italic' | 'underline' | 'clear') => boolean;
  applyColor: (hex: string) => boolean;
  focus: () => void;
}

function clampChannel(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHexByte(n: number): string {
  return clampChannel(n).toString(16).padStart(2, '0').toUpperCase();
}

/**
 * Converts CSS color strings (`#RGB`, `#RRGGBB`, `rgb(...)`, `rgba(...)`)
 * into a 6-character uppercase hex string without `#`.
 */
export function cssColorToHex6(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'transparent') return null;

  const shortHex = /^#?([0-9a-f]{3})$/i.exec(trimmed);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split('');
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  const fullHex = /^#?([0-9a-f]{6})$/i.exec(trimmed);
  if (fullHex) {
    return fullHex[1].toUpperCase();
  }

  const rgbMatch = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/i.exec(
    trimmed,
  );
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? Number.parseFloat(rgbMatch[4]) : 1;
    if (Number.isFinite(alpha) && alpha <= 0) return null;
    const r = Number.parseFloat(rgbMatch[1]);
    const g = Number.parseFloat(rgbMatch[2]);
    const b = Number.parseFloat(rgbMatch[3]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    return `${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  }

  return null;
}

function extractColorFromAttrs(attrs: string): string | null {
  const styleMatch = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const styleText = styleMatch?.[1] ?? styleMatch?.[2] ?? '';
  if (styleText) {
    const colorDecl = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleText);
    if (colorDecl) {
      const hex = cssColorToHex6(colorDecl[1]);
      if (hex) return hex;
    }
  }
  const colorAttr = /\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
  const colorVal = colorAttr?.[1] ?? colorAttr?.[2] ?? colorAttr?.[3] ?? '';
  if (colorVal) {
    return cssColorToHex6(colorVal);
  }
  return null;
}

/**
 * Normalizes browser `contentEditable` HTML into canonical slide markup
 * (`<c:RRGGBB>...</c>`, `<b>`, `<i>`, `<u>`, and `\n` line breaks).
 */
export function normalizeWysiwygHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  let html = rawHtml
    .replace(DANGEROUS_BLOCK_TAGS_RE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/&nbsp;/gi, ' ');

  // Normalize browser bold/italic synonyms
  html = html
    .replace(/<\s*strong(?:\s+[^>]*)?>/gi, '<b>')
    .replace(/<\/\s*strong\s*>/gi, '</b>')
    .replace(/<\s*em(?:\s+[^>]*)?>/gi, '<i>')
    .replace(/<\/\s*em\s*>/gi, '</i>');

  // Track open <font>/<span> tags so only colored ones emit </c>
  const tagStack: Array<'color' | 'drop'> = [];
  html = html.replace(/<(\/?)\s*(font|span)(\b[^>]*)?>/gi, (_match, slash: string, _name: string, attrs = '') => {
    if (slash) {
      const kind = tagStack.pop();
      return kind === 'color' ? '</c>' : '';
    }
    const hex = extractColorFromAttrs(attrs);
    if (hex) {
      tagStack.push('color');
      return `<c:${hex}>`;
    }
    tagStack.push('drop');
    return '';
  });

  // Normalize block wrappers emitted by Chrome/Safari contentEditable into newlines
  html = html
    .replace(/<(?:div|p)(?:\s+[^>]*)?>\s*<br\s*\/?>\s*<\/(?:div|p)>/gi, '\n')
    .replace(/<\/(?:div|p)>\s*<(?:div|p)(?:\s+[^>]*)?>/gi, '\n')
    .replace(/<(?:div|p)(?:\s+[^>]*)?>/gi, '\n')
    .replace(/<\/(?:div|p)>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n');

  // Keep only canonical tags (<b>, <i>, <u>, <c:RRGGBB>, </c>)
  html = html.replace(/<\/?([a-z][\w:-]*)(?:\s+[^>]*)?>/gi, (full, tagName: string) => {
    const lower = tagName.toLowerCase();
    if (lower === 'b' || lower === 'i' || lower === 'u') {
      return full.startsWith('</') ? `</${lower}>` : `<${lower}>`;
    }
    if (lower === 'c' && full.startsWith('</')) {
      return '</c>';
    }
    if (lower.startsWith('c:') && !full.startsWith('</')) {
      const hex = cssColorToHex6(lower.slice(2));
      return hex ? `<c:${hex}>` : '';
    }
    return '';
  });

  // Remove empty inline tag pairs
  let prev = '';
  while (prev !== html) {
    prev = html;
    html = html
      .replace(/<b><\/b>/g, '')
      .replace(/<i><\/i>/g, '')
      .replace(/<u><\/u>/g, '')
      .replace(/<c:[0-9A-F]{6}><\/c>/g, '');
  }

  // Strip a single leading newline produced when the browser wraps the first line in <div>...</div>
  if (html.startsWith('\n') && !rawHtml.trimStart().startsWith('<br') && !/^<(?:div|p)(?:\s+[^>]*)?>\s*<br/i.test(rawHtml.trimStart())) {
    html = html.slice(1);
  }

  // Strip a single trailing ghost newline produced by trailing <br> in contentEditable
  html = html.replace(/\n$/, '');

  return html;
}
