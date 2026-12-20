export interface TextSelectionRange {
  start: number;
  end: number;
}

export interface FormattedSelectionResult {
  content: string;
  selection: TextSelectionRange;
}

const COLOR_OPEN_END_RE = /<c:#?[\da-f]{3}(?:[\da-f]{3})?\s*>$/i;
const COLOR_CLOSE_START_RE = /^<\/c(?::#?[\da-f]{3}(?:[\da-f]{3})?)?\s*>/i;
const INNER_COLOR_TAGS_RE =
  /<\/?c(?::#?[\da-f]{3}(?:[\da-f]{3})?)?\s*>|<span\s+style\s*=\s*(?:"[^"]*\bcolor\s*:[^"]*"|'[^']*\bcolor\s*:[^']*')\s*>|<\/span\s*>/gi;
const ALL_INLINE_TAGS_RE =
  /<\/?(?:c(?::#?[\da-f]{3}(?:[\da-f]{3})?)?|b|strong|i|em|u|span|font)(?:\s+[^>]*)?>/gi;

function clampRange(length: number, range: TextSelectionRange): [number, number] {
  const s = Math.max(0, Math.min(length, Math.round(range.start)));
  const e = Math.max(0, Math.min(length, Math.round(range.end)));
  return s <= e ? [s, e] : [e, s];
}

export function normalizeSelectionHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split('');
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return null;
}

export function applyColorToSelection(
  content: string,
  range: TextSelectionRange,
  colorHex: string,
): FormattedSelectionResult {
  const [start, end] = clampRange(content.length, range);
  const hex = normalizeSelectionHex(colorHex);
  if (start === end || !hex) {
    return { content, selection: { start, end } };
  }

  const before = content.slice(0, start);
  const selected = content.slice(start, end);
  const after = content.slice(end);
  const cleaned = selected.replace(INNER_COLOR_TAGS_RE, '');

  const openTag = `<c:${hex}>`;
  const closeTag = '</c>';

  const openMatch = COLOR_OPEN_END_RE.exec(before);
  const closeMatch = COLOR_CLOSE_START_RE.exec(after);
  if (openMatch && closeMatch) {
    const prefix = before.slice(0, before.length - openMatch[0].length);
    const suffix = after.slice(closeMatch[0].length);
    const nextContent = `${prefix}${openTag}${cleaned}${closeTag}${suffix}`;
    const innerStart = prefix.length + openTag.length;
    return {
      content: nextContent,
      selection: { start: innerStart, end: innerStart + cleaned.length },
    };
  }

  const nextContent = `${before}${openTag}${cleaned}${closeTag}${after}`;
  const innerStart = before.length + openTag.length;
  return {
    content: nextContent,
    selection: { start: innerStart, end: innerStart + cleaned.length },
  };
}

export function toggleInlineTagOnSelection(
  content: string,
  range: TextSelectionRange,
  tag: 'b' | 'i',
): FormattedSelectionResult {
  const [start, end] = clampRange(content.length, range);
  if (start === end) {
    return { content, selection: { start, end } };
  }

  const before = content.slice(0, start);
  const selected = content.slice(start, end);
  const after = content.slice(end);

  const openRe = new RegExp(`<${tag}\\s*>$`, 'i');
  const closeRe = new RegExp(`^<\\/${tag}\\s*>`, 'i');
  const openMatch = openRe.exec(before);
  const closeMatch = closeRe.exec(after);
  if (openMatch && closeMatch) {
    const prefix = before.slice(0, before.length - openMatch[0].length);
    const suffix = after.slice(closeMatch[0].length);
    return {
      content: `${prefix}${selected}${suffix}`,
      selection: { start: prefix.length, end: prefix.length + selected.length },
    };
  }

  const wrappedRe = new RegExp(`^<${tag}\\s*>([\\s\\S]*)<\\/${tag}\\s*>$`, 'i');
  const wrappedMatch = wrappedRe.exec(selected);
  if (wrappedMatch) {
    const inner = wrappedMatch[1];
    const hasNestedClose = new RegExp(`<\\/${tag}\\s*>`, 'i').test(inner);
    if (!hasNestedClose) {
      return {
        content: `${before}${inner}${after}`,
        selection: { start: before.length, end: before.length + inner.length },
      };
    }
  }

  const openTag = `<${tag}>`;
  const closeTag = `</${tag}>`;
  const innerStart = before.length + openTag.length;
  return {
    content: `${before}${openTag}${selected}${closeTag}${after}`,
    selection: { start: innerStart, end: innerStart + selected.length },
  };
}

export function clearFormattingInSelection(
  content: string,
  range: TextSelectionRange,
): FormattedSelectionResult {
  const [start, end] = clampRange(content.length, range);
  if (start === end) {
    return { content, selection: { start, end } };
  }

  let before = content.slice(0, start);
  const cleaned = content.slice(start, end).replace(ALL_INLINE_TAGS_RE, '');
  let after = content.slice(end);

  // Peel immediately enclosing inline tag pairs around the selection
  const peelPairs: Array<[RegExp, RegExp]> = [
    [COLOR_OPEN_END_RE, COLOR_CLOSE_START_RE],
    [/<(?:b|strong)\s*>$/i, /^<\/(?:b|strong)\s*>/i],
    [/<(?:i|em)\s*>$/i, /^<\/(?:i|em)\s*>/i],
    [/<u\s*>$/i, /^<\/u\s*>/i],
  ];

  let peeled = true;
  while (peeled) {
    peeled = false;
    for (const [openRe, closeRe] of peelPairs) {
      const openMatch = openRe.exec(before);
      const closeMatch = closeRe.exec(after);
      if (openMatch && closeMatch) {
        before = before.slice(0, before.length - openMatch[0].length);
        after = after.slice(closeMatch[0].length);
        peeled = true;
        break;
      }
    }
  }

  return {
    content: `${before}${cleaned}${after}`,
    selection: { start: before.length, end: before.length + cleaned.length },
  };
}
