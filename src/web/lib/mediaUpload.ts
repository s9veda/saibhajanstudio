import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { getToken, loadToken } from '@saicommons/drawer';
import { SAICOMMONS_API_KEY } from './saicommons';
import { apiBaseUrl } from './songs';
import { buildTemplateMediaFolder, normalizeDownloadableMediaUrl } from './offlineMediaUtils';
export { buildTemplateMediaFolder };

export type MediaUploadKind = 'image' | 'video' | 'audio';

export interface UploadedMediaResult {
  url: string;
  path: string;
  key: string;
  filename: string;
  size: number;
  mimeType: string;
}

const PICKER_MIME_TYPES: Record<MediaUploadKind, string[]> = {
  image: ['image/*'],
  video: ['video/*'],
  audio: ['audio/*'],
};

const FALLBACK_MIME: Record<MediaUploadKind, string> = {
  image: 'image/png',
  video: 'video/mp4',
  audio: 'audio/mpeg',
};

const FALLBACK_FILENAME: Record<MediaUploadKind, string> = {
  image: 'image.png',
  video: 'video.mp4',
  audio: 'audio.mp3',
};

/** Resolves the optional R2 public custom domain URL for direct edge media delivery. */
export function resolveMediaBaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.EXPO_PUBLIC_MEDIA_BASE_URL?.trim().replace(/\/+$/, '') || '';
}

export const mediaBaseUrl = resolveMediaBaseUrl();

/** Resolves hostless `/...` paths against the backend API or public media CDN, leaving full URLs intact. */
export function resolveMediaUrl(
  url: string | null | undefined,
  baseUrl: string = apiBaseUrl,
  publicMediaBaseUrl: string = mediaBaseUrl,
): string {
  if (!url) return '';
  return normalizeDownloadableMediaUrl(url, baseUrl, publicMediaBaseUrl);
}

async function buildUploadAuthHeaders(): Promise<Record<string, string>> {
  const token = getToken() ?? (await loadToken());
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(SAICOMMONS_API_KEY ? { 'X-API-Key': SAICOMMONS_API_KEY } : {}),
  };
}

/**
 * Prompts the user to pick an image, video, or audio file and uploads it to the API Worker's R2 bucket.
 * Returns `null` if the user cancels the picker.
 */
export async function pickAndUploadTemplateMedia(
  kind: MediaUploadKind,
  folder: string = 'templates',
): Promise<UploadedMediaResult | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: PICKER_MIME_TYPES[kind],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) {
    return null;
  }

  const asset = result.assets[0];
  const filename = asset.name || FALLBACK_FILENAME[kind];
  const mimeType = asset.mimeType || FALLBACK_MIME[kind];
  const formData = new FormData();

  if (Platform.OS === 'web') {
    if (asset.file) {
      formData.append('file', asset.file, filename);
    } else {
      const localResponse = await fetch(asset.uri);
      const blob = await localResponse.blob();
      formData.append('file', blob, filename);
    }
  } else {
    formData.append('file', {
      uri: asset.uri,
      name: filename,
      type: mimeType,
    } as unknown as Blob);
  }

  formData.append('folder', folder);

  return postUploadFormData(formData, filename, asset.size ?? 0, mimeType);
}

async function postUploadFormData(
  formData: FormData,
  fallbackFilename: string,
  fallbackSize: number,
  fallbackMimeType: string,
): Promise<UploadedMediaResult> {
  const headers = await buildUploadAuthHeaders();
  const response = await fetch(`${apiBaseUrl}/upload-media`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: formData,
  });

  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message =
      (payload && typeof payload.error === 'string' && payload.error) ||
      (payload && typeof payload.message === 'string' && payload.message) ||
      `Upload failed (${response.status}).`;
    throw new Error(message);
  }

  const rawUrl = typeof payload?.url === 'string' ? payload.url : typeof payload?.path === 'string' ? payload.path : '';
  if (!rawUrl) {
    throw new Error('The upload service did not return a media URL.');
  }

  return {
    url: resolveMediaUrl(rawUrl, apiBaseUrl),
    path: typeof payload?.path === 'string' ? payload.path : '',
    key: typeof payload?.key === 'string' ? payload.key : '',
    filename: typeof payload?.filename === 'string' ? payload.filename : fallbackFilename,
    size: typeof payload?.size === 'number' ? payload.size : fallbackSize,
    mimeType: typeof payload?.mimeType === 'string' ? payload.mimeType : fallbackMimeType,
  };
}

/** Uploads raw media bytes (e.g., extracted from an imported PPTX) to R2 storage. */
export async function uploadTemplateMediaBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
  folder: string = 'templates',
): Promise<UploadedMediaResult> {
  const safeName = filename || 'media.bin';
  const safeMime = mimeType || 'application/octet-stream';
  const formData = new FormData();
  let tempFile: File | null = null;

  try {
    if (Platform.OS === 'web') {
      formData.append('file', new Blob([bytes as BlobPart], { type: safeMime }), safeName);
    } else {
      const tempName = `pptx-up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName.replace(/[^a-zA-Z0-9._-]+/g, '_')}`;
      tempFile = new File(Paths.cache, tempName);
      tempFile.create({ overwrite: true });
      await tempFile.write(bytes);
      formData.append('file', {
        uri: tempFile.uri,
        name: safeName,
        type: safeMime,
      } as unknown as Blob);
    }
    formData.append('folder', folder);

    return await postUploadFormData(formData, safeName, bytes.length, safeMime);
  } finally {
    if (tempFile) {
      try {
        tempFile.delete();
      } catch {
        // Ignore temp file cleanup failures.
      }
    }
  }
}
