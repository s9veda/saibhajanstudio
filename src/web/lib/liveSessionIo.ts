import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { LiveSessionItem } from '../contexts/LiveSessionContext';
import { buildLiveSessionCsv } from './liveSessionFile';

function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export async function exportLiveSessionToFile(items: LiveSessionItem[], dialogTitle: string): Promise<string> {
  const csv = buildLiveSessionCsv(items);
  const filename = `live-session-${new Date().toISOString().slice(0, 10)}.csv`;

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

export async function pickAndReadLiveSessionFile(): Promise<{ name: string; content: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === 'web'
      ? ['.csv', '.json', 'text/csv', 'application/json', 'text/plain']
      : '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) {
    return null;
  }

  const asset = result.assets[0];
  if (Platform.OS === 'web') {
    if (asset.file) {
      return { name: asset.name, content: await asset.file.text() };
    }
    if (asset.base64) {
      return { name: asset.name, content: decodeBase64Utf8(asset.base64) };
    }
    const response = await fetch(asset.uri);
    return { name: asset.name, content: await response.text() };
  }

  const file = new File(asset.uri);
  return { name: asset.name, content: await file.text() };
}
