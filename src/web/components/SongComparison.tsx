import { StyleSheet, View } from 'react-native';
import type { Song, SongInput } from '../lib/songs';
import { colors } from '../lib/theme';
import { Text } from './AppText';
import { themed } from '@saicommons/drawer';

interface SongComparisonProps {
  before: Song;
  after: Song | SongInput;
  beforeLabel?: string;
  afterLabel?: string;
}

interface CompareRow {
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

/** Normalizes newline forms so literal \n and real line breaks compare as equal. */
export function normalizeComparable(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .trim();
}

function textValue(value: string | boolean | null | undefined): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return value && value.trim() ? value : '(empty)';
}

function compareSongRows(before: Song, after: Song | SongInput): CompareRow[] {
  const afterRecord = after as unknown as Partial<Record<string, unknown>>;
  const row = (label: string, key: keyof Song, isBoolean = false): CompareRow => {
    const current = before[key];
    const incoming = afterRecord[key];
    const beforeValue = textValue(current as string | boolean | null | undefined);
    if (incoming === undefined) {
      return { label, before: beforeValue, after: beforeValue, changed: false };
    }
    if (isBoolean) {
      const changed = Boolean(current) !== Boolean(incoming);
      return { label, before: beforeValue, after: textValue(Boolean(incoming)), changed };
    }
    const incomingText = typeof incoming === 'string' ? incoming : null;
    const changed = normalizeComparable(typeof current === 'string' ? current : null) !== normalizeComparable(incomingText);
    return { label, before: beforeValue, after: changed ? textValue(incomingText) : beforeValue, changed };
  };

  return [
    row('Name', 'name'),
    row('Language', 'language'),
    row('Deity', 'deity'),
    row('Tempo', 'tempo'),
    row('Beat', 'beat'),
    row('Raga', 'raga'),
    row('Level', 'level'),
    row('Tags', 'songTags'),
    row('Audio', 'audioLink'),
    row('Video', 'videoLink'),
    row('Source URL', 'externalSourceUrl'),
    row('Golden voice', 'goldenVoice', true),
    row('Ref gents', 'refGents'),
    row('Ref ladies', 'refLadies'),
    row('Meaning', 'meaning'),
    row('Lyrics', 'lyrics'),
  ];
}

/** Field-by-field side-by-side comparison. Matches show green, differences show red. */
export function SongComparison({ before, after, beforeLabel = 'Database', afterLabel = 'After import' }: SongComparisonProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>{beforeLabel}</Text>
        <Text style={styles.heading}>{afterLabel}</Text>
      </View>
      {compareSongRows(before, after).map((row) => (
        <View key={row.label} style={styles.row}>
          <Text style={[styles.label, row.changed ? styles.changedText : styles.sameText]}>{row.label}</Text>
          <View style={styles.pair}>
            <Text style={[styles.value, row.changed ? styles.changedText : styles.sameText]}>{row.before}</Text>
            <Text style={[styles.value, row.changed ? styles.changedText : styles.sameText]}>{row.after}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = themed(StyleSheet.create({
  wrap: { marginTop: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 6, overflow: 'hidden' },
  headerRow: { flexDirection: 'row', gap: 8, backgroundColor: '#F9FAFB', paddingHorizontal: 8, paddingVertical: 6 },
  heading: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '700' },
  row: { paddingHorizontal: 8, paddingVertical: 5, borderTopWidth: 1, borderTopColor: '#F3F4F6', gap: 2 },
  label: { fontSize: 10, fontWeight: '700' },
  pair: { flexDirection: 'row', gap: 8 },
  value: { flex: 1, fontSize: 11, lineHeight: 16 },
  sameText: { color: '#15803D' },
  changedText: { color: '#B91C1C', fontWeight: '600' },
}));
