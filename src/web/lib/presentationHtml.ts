export const SLIDE_HTML_TAGS_STYLES = {
  p: { marginTop: 0, marginBottom: 0 },
  b: { fontWeight: '700' as const },
  strong: { fontWeight: '700' as const },
  i: { fontStyle: 'italic' as const },
  em: { fontStyle: 'italic' as const },
  u: { textDecorationLine: 'underline' as const },
  s: { textDecorationLine: 'line-through' as const },
  strike: { textDecorationLine: 'line-through' as const },
  del: { textDecorationLine: 'line-through' as const },
};

const BLOCK_OPEN_OR_CLOSE_TAG = '(?:p|div|h[1-6]|ul|ol|li|blockquote)';
const STARTS_WITH_BLOCK_TAG_RE = /^\s*<(?:p|div|h[1-6]|ul|ol|li|blockquote)\b/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function convertFontTag(attributes: string): string {
  const styles: string[] = [];
  const styleMatch = attributes.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const existingStyle = (styleMatch?.[1] ?? styleMatch?.[2] ?? '').trim();
  if (existingStyle) {
    styles.push(existingStyle.replace(/;+$/, ''));
  }

  const colorMatch = attributes.match(/\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const color = (colorMatch?.[1] ?? colorMatch?.[2] ?? colorMatch?.[3] ?? '').trim();
  if (color) {
    styles.push(`color: ${color}`);
  }

  const faceMatch = attributes.match(/\bface\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const face = (faceMatch?.[1] ?? faceMatch?.[2] ?? faceMatch?.[3] ?? '').trim();
  if (face) {
    styles.push(`font-family: ${face}`);
  }

  return styles.length ? `<span style="${styles.join('; ')}">` : '<span>';
}

/**
 * Normalizes song/template HTML decorations (including `<c:HEX>`, legacy `<font>`/`<center>`)
 * and both literal `\n` and actual newline line breaks for React Native HTML rendering.
 */
export function nativeHtml(html: string): string {
  if (!html) return '';

  let normalized = html
    .replace(/<c:#?([\da-f]{3}|[\da-f]{6})\s*>/gi, '<span style="color: #$1">')
    .replace(/<\/c(?::#?(?:[\da-f]{3}|[\da-f]{6}))?\s*>/gi, '</span>')
    .replace(/<font\b([^>]*)>/gi, (_match, attrs: string) => convertFontTag(attrs))
    .replace(/<\/font\s*>/gi, '</span>')
    .replace(/<center\b[^>]*>/gi, '<div style="text-align: center">')
    .replace(/<\/center\s*>/gi, '</div>')
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+|\n+$/g, '');

  // Avoid doubling breaks when <br> is already followed by a source newline.
  normalized = normalized.replace(/(<br\b[^>]*\/?>)[ \t]*\n/gi, '$1');
  // Avoid extra blank lines from source-formatting newlines next to block HTML tags.
  normalized = normalized.replace(
    new RegExp(`(<\\/?${BLOCK_OPEN_OR_CLOSE_TAG}\\b[^>]*>)[ \\t]*\\n`, 'gi'),
    '$1',
  );
  normalized = normalized.replace(
    new RegExp(`\\n[ \\t]*(<${BLOCK_OPEN_OR_CLOSE_TAG}\\b[^>]*>)`, 'gi'),
    '$1',
  );

  return normalized.replace(/\n/g, '<br />');
}

function normalizeComparableLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

function firstLinePlainText(html: string): string {
  const firstSegment = html.split(/<br\b[^>]*\/?>|<\/(?:p|div|h[1-6]|li)>|\n/i)[0] ?? '';
  return normalizeComparableLine(decodeBasicEntities(firstSegment.replace(/<[^>]+>/g, '')));
}

/**
 * Formats song lyrics HTML for a presentation slide, ensuring HTML decorations and newlines
 * are interpreted and adding the song title as the first line when not already present.
 */
export function buildSlideLyricsHtml(options: {
  title?: string | null;
  lyrics?: string | null;
  fallbackText: string;
}): string {
  const trimmedTitle = (options.title || '').trim();
  const trimmedLyrics = (options.lyrics || '').trim();
  const bodyHtml = nativeHtml(trimmedLyrics || options.fallbackText);

  if (!trimmedTitle) {
    return bodyHtml;
  }

  if (trimmedLyrics && firstLinePlainText(bodyHtml) === normalizeComparableLine(trimmedTitle)) {
    return bodyHtml;
  }

  const safeTitle = escapeHtml(trimmedTitle);
  if (STARTS_WITH_BLOCK_TAG_RE.test(bodyHtml)) {
    return `<div>${safeTitle}</div>${bodyHtml}`;
  }

  return `${safeTitle}<br />${bodyHtml}`;
}

/** Elements whose contents are dropped along with the tag. */
const DROPPED_BLOCK_RE = /<(script|style|iframe|object|embed|svg|math|template|form|textarea|button|select)\b[\s\S]*?<\/\1\s*>/gi;
const COMMENT_RE = /<!--[\s\S]*?(?:-->|$)|<[!?][^>]*>/g;
const TAG_RE = /<(\/?)([a-z][a-z0-9:-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^<>"'])*)>/gi;
const ALLOWED_TAGS = new Set([
  'p', 'div', 'span', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'sub', 'sup', 'small',
]);
const ALLOWED_STYLES = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style',
  'text-align', 'text-decoration', 'line-height',
]);
const STYLE_ATTR_RE = /(?:^|[\s/"'])style\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

function safeStyle(attributes: string): string {
  const match = STYLE_ATTR_RE.exec(attributes);
  if (!match) return '';
  return decodeBasicEntities(match[1] ?? match[2] ?? match[3] ?? '')
    .split(';')
    .map((declaration) => declaration.trim())
    .filter((declaration) => {
      const separator = declaration.indexOf(':');
      const property = declaration.slice(0, separator).trim().toLowerCase();
      const value = declaration.slice(separator + 1).trim();
      return separator > 0 && ALLOWED_STYLES.has(property)
        && /^[#\w\s.,%()'"!-]+$/.test(value) && !/url\s*\(|expression/i.test(value);
    })
    .join('; ')
    .replace(/"/g, "'");
}

/**
 * Keeps known formatting tags (with a restricted `style`) and nothing else. Every tag in the result
 * is rebuilt here and any other `<` is escaped, so user content cannot add scripts or handlers.
 */
export function sanitizeSlideHtml(html: string): string {
  if (!html) return '';
  const source = html.replace(DROPPED_BLOCK_RE, '').replace(COMMENT_RE, '');
  let result = '';
  let textStart = 0;
  for (const match of source.matchAll(TAG_RE)) {
    const [tag, slash, rawName, attributes] = match;
    result += source.slice(textStart, match.index).replace(/</g, '&lt;');
    textStart = match.index + tag.length;
    const name = rawName.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) continue;
    if (slash) {
      result += `</${name}>`;
    } else if (name === 'br') {
      result += attributes.trim().endsWith('/') ? '<br />' : '<br>';
    } else {
      const style = safeStyle(attributes);
      result += style ? `<${name} style="${style}">` : `<${name}>`;
    }
  }
  return result + source.slice(textStart).replace(/</g, '&lt;');
}
