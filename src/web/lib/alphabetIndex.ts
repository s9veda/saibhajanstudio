export const INDEX_LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'] as const;
export const INDEX_MIN_ITEMS = 15;

export function indexLetter(title: string): string {
  const first = title
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .charAt(0)
    .toLocaleUpperCase();
  return first >= 'A' && first <= 'Z' ? first : '#';
}

export function compareNames(first: string, second: string): number {
  return first.localeCompare(second, undefined, { sensitivity: 'base' });
}

/**
 * Maps a vertical offset inside the A-Z index rail to its corresponding letter.
 */
export function pickLetterAtOffset(offsetY: number, railHeight: number): string {
  if (!Number.isFinite(offsetY) || !Number.isFinite(railHeight) || railHeight <= 0) {
    return INDEX_LETTERS[0];
  }
  const position = Math.min(
    INDEX_LETTERS.length - 1,
    Math.max(0, Math.floor((offsetY / railHeight) * INDEX_LETTERS.length)),
  );
  return INDEX_LETTERS[position];
}

export function buildLetterStartMap<T>(
  items: readonly T[],
  getName: (item: T) => string,
): Map<string, number> {
  const starts = new Map<string, number>();
  items.forEach((item, position) => {
    const letter = indexLetter(getName(item));
    if (!starts.has(letter)) starts.set(letter, position);
  });
  return starts;
}

/**
 * Resolves the target list index for a selected index letter.
 * Scans forward within A-Z (excluding '#', since localeCompare often sorts symbols/digits
 * before 'A') and falls back to the tail when no later A-Z letter exists.
 */
export function findJumpIndexForLetter(
  letter: string,
  letterStarts: ReadonlyMap<string, number>,
  itemCount: number,
): number | null {
  if (itemCount <= 0) return null;
  if (letter === '#') {
    const symbolTarget = letterStarts.get('#');
    return symbolTarget !== undefined ? symbolTarget : Math.max(0, itemCount - 12);
  }
  const startPos = INDEX_LETTERS.indexOf(letter as (typeof INDEX_LETTERS)[number]);
  if (startPos >= 0) {
    const lastAlphaPos = INDEX_LETTERS.indexOf('Z');
    for (let position = startPos; position <= lastAlphaPos; position += 1) {
      const target = letterStarts.get(INDEX_LETTERS[position]);
      if (target !== undefined) return target;
    }
  }
  return Math.max(0, itemCount - 12);
}
