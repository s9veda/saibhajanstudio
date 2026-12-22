import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { TranslateFn } from '../i18n';
import { shareContent } from './shareSong';
import type { SingerSongPitch } from './singers';

function csvCell(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  if (!text) return '';
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Builds CSV in the same Song name, Singer, Pitch format that Import Singers & Pitches accepts. */
export function buildPitchCsv(items: SingerSongPitch[]): string {
  const lines = ['Bhajan name,Singer,Pitch'];
  for (const item of items) {
    lines.push([csvCell(item.songName), csvCell(item.singerName), csvCell(item.pitch)].join(','));
  }
  return lines.join('\n');
}

export async function exportPitchCsvToFile(items: SingerSongPitch[], dialogTitle: string): Promise<string> {
  const csv = buildPitchCsv(items);
  const filename = `pitches-${new Date().toISOString().slice(0, 10)}.csv`;

  if (Platform.OS === 'web') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return filename;
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(csv);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle,
      UTI: 'public.comma-separated-values-text',
    });
  }
  return filename;
}

export async function sharePitchCsv(items: SingerSongPitch[], t?: TranslateFn) {
  const csv = buildPitchCsv(items);
  return shareContent({ message: csv, title: t ? t('pitches.sharePitches') : 'Pitches' }, t);
}
