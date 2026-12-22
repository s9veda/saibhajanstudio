/**
 * Pitch normalization for CSV import. Ported from saisongs pitchNormalization.
 * Case matters: M = major, m = minor.
 */

const PITCH_MAPPINGS: Record<string, string> = {
  '1': 'C',
  '2': 'D',
  '3': 'E',
  '4': 'F',
  '5': 'G',
  '6': 'A',
  '7': 'B',
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
  '1.5': 'C#',
  '2.5': 'D#',
  '3.5': 'F',
  '4.5': 'F#',
  '5.5': 'G#',
  '6.5': 'A#',
  '7.5': 'C',
  'C(B#)': 'C',

  '1M': 'C major',
  '2M': 'D major',
  '3M': 'E major',
  '4M': 'F major',
  '5M': 'G major',
  '6M': 'A major',
  '7M': 'B major',
  CM: 'C major',
  DM: 'D major',
  EM: 'E major',
  FM: 'F major',
  GM: 'G major',
  AM: 'A major',
  BM: 'B major',
  '1.5M': 'C# major',
  '2.5M': 'D# major',
  '3.5M': 'F major',
  '4.5M': 'F# major',
  '5.5M': 'G# major',
  '6.5M': 'A# major',
  '7.5M': 'C major',
  'C#M': 'C# major',
  'D#M': 'D# major',
  'E#M': 'F major',
  'F#M': 'F# major',
  'G#M': 'G# major',
  'A#M': 'A# major',
  'B#M': 'C major',
  'FM(E#M)': 'F major',

  '1m': 'C minor',
  '2m': 'D minor',
  '3m': 'E minor',
  '4m': 'F minor',
  '5m': 'G minor',
  '6m': 'A minor',
  '7m': 'B minor',
  Cm: 'C minor',
  Dm: 'D minor',
  Em: 'E minor',
  Fm: 'F minor',
  Gm: 'G minor',
  Am: 'A minor',
  Bm: 'B minor',
  '1.5m': 'C# minor',
  '2.5m': 'D# minor',
  '3.5m': 'F minor',
  '4.5m': 'F# minor',
  '5.5m': 'G# minor',
  '6.5m': 'A# minor',
  '7.5m': 'C minor',
  'C#m': 'C# minor',
  'D#m': 'D# minor',
  'E#m': 'F minor',
  'F#m': 'F# minor',
  'G#m': 'G# minor',
  'A#m': 'A# minor',
  'B#m': 'C minor',

  '1Madhyam': '1 Madhyam',
  '2Madhyam': '2 Madhyam',
  '3Madhyam': '3 Madhyam',
  '4Madhyam': '4 Madhyam',
  '5Madhyam': '5 Madhyam',
  '6Madhyam': '6 Madhyam',
  '7Madhyam': '7 Madhyam',
  '1.5Madhyam': '1.5 Madhyam',
  '2.5Madhyam': '2.5 Madhyam',
  '3.5Madhyam': '3.5 Madhyam',
  '4.5Madhyam': '4.5 Madhyam',
  '5.5Madhyam': '5.5 Madhyam',
  '6.5Madhyam': '6.5 Madhyam',

  '1Pancham': 'C',
  '2Pancham': 'D',
  '3Pancham': 'E',
  '4Pancham': 'F',
  '5Pancham': 'G',
  '6Pancham': 'A',
  '7Pancham': 'B',
  '1.5Pancham': 'C#',
  '2.5Pancham': 'D#',
  '3.5Pancham': 'F',
  '4.5Pancham': 'F#',
  '5.5Pancham': 'G#',
  '6.5Pancham': 'A#',
  '7.5Pancham': 'C',

  '1Pancham/C': 'C',
  '2Pancham/D': 'D',
  '3Pancham/E': 'E',
  '4Pancham/F': 'F',
  '5Pancham/G': 'G',
  '6Pancham/A': 'A',
  '7Pancham/B': 'B',
  '1.5Pancham/C#': 'C#',
  '2.5Pancham/D#': 'D#',
  '4.5Pancham/F#': 'F#',
  '5.5Pancham/G#': 'G#',
  '6.5Pancham/A#': 'A#',
};

/** Removes whitespace the same way normalizePitch does, so custom mappings match keys. */
export function cleanPitchFormat(inputPitch: string): string {
  return inputPitch
    .trim()
    .replace(/\s+/g, '')
    .replace(/\u00A0/g, '')
    .replace(/\u200B/g, '');
}

const FLAT_NOTES: Record<string, string> = {
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
  'E#': 'F',
  'B#': 'C',
};

export function normalizePitch(inputPitch: string): string | null {
  if (!inputPitch) return null;
  const cleaned = cleanPitchFormat(inputPitch);
  if (PITCH_MAPPINGS[cleaned]) return PITCH_MAPPINGS[cleaned];
  if (/^[A-G](#)?$/i.test(cleaned)) return cleaned.toUpperCase();

  // Long-form names such as "G major", "c# minor", or "Bb major" (spaces were removed above).
  const longForm = cleaned.match(/^([A-Ga-g][#b]?)(major|minor)$/i);
  if (longForm) {
    const rawNote = longForm[1];
    const upperNote = rawNote.charAt(0).toUpperCase() + rawNote.slice(1).toLowerCase();
    const note = FLAT_NOTES[upperNote] ?? upperNote;
    const quality = longForm[2].toLowerCase();
    return `${note} ${quality}`;
  }
  return null;
}

export function isRecognizedPitch(inputPitch: string): boolean {
  return normalizePitch(inputPitch) !== null;
}

export function addPitchMapping(sourceFormat: string, normalizedFormat: string): void {
  PITCH_MAPPINGS[cleanPitchFormat(sourceFormat)] = normalizedFormat;
}

export function removePitchMapping(sourceFormat: string): void {
  delete PITCH_MAPPINGS[cleanPitchFormat(sourceFormat)];
}
