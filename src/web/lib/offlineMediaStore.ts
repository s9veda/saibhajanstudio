import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { mediaBaseUrl } from './mediaUpload';
import { mediaStorageFilename, normalizeDownloadableMediaUrl } from './offlineMediaUtils';
import { apiBaseUrl } from './songs';

const MEDIA_MANIFEST_KEY = 'sai-bhajans:offline:media-manifest:v1';
const OFFLINE_MEDIA_DIR_NAME = 'offline-media';
const IDB_NAME = 'saibhajanstudio-offline-media';
const IDB_STORE_NAME = 'media';
const IDB_VERSION = 1;
const MEDIA_DOWNLOAD_TIMEOUT_MS = 90_000;
const MEDIA_RETRY_DELAYS_MS = [800, 2000] as const;

interface NativeMediaManifestEntry {
  localUri: string;
  size: number;
  savedAt: number;
}

interface WebMediaRecord {
  url: string;
  blob: Blob;
  mimeType: string;
  size: number;
  savedAt: number;
}

const webObjectUrlCache = new Map<string, string>();
let nativeManifestCache: Record<string, NativeMediaManifestEntry> | null = null;
let nativeManifestWriteQueue: Promise<void> = Promise.resolve();

class MediaHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Media request failed (${status}).`);
    this.name = 'MediaHttpError';
    this.status = status;
  }
}

function isNonRetryableMediaError(err: unknown): boolean {
  if (err && typeof err === 'object') {
    const maybeErr = err as { name?: string; status?: number };
    if (maybeErr.name === 'QuotaExceededError') return true;
    if (
      typeof maybeErr.status === 'number' &&
      maybeErr.status >= 400 &&
      maybeErr.status < 500 &&
      maybeErr.status !== 408 &&
      maybeErr.status !== 429
    ) {
      return true;
    }
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithRetries<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  const maxAttempts = MEDIA_RETRY_DELAYS_MS.length + 1;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts - 1 || isNonRetryableMediaError(err)) {
        throw err;
      }
      await sleep(MEDIA_RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unable to download media.');
}

function buildDownloadCandidates(normalizedUrl: string): string[] {
  const candidates = [normalizedUrl];
  const base = apiBaseUrl.replace(/\/+$/, '');
  const cleanMedia = mediaBaseUrl.replace(/\/+$/, '');
  const isApiUrl = normalizedUrl === base || normalizedUrl.startsWith(`${base}/`);
  const isPublicMediaUrl = Boolean(cleanMedia) && (normalizedUrl === cleanMedia || normalizedUrl.startsWith(`${cleanMedia}/`));

  if (isPublicMediaUrl && cleanMedia) {
    const rel = normalizedUrl.slice(cleanMedia.length + 1);
    if (rel) {
      const workerUrl = rel.startsWith('pptx-media/') ? `${base}/${rel}` : `${base}/media/${rel}`;
      if (!candidates.includes(workerUrl)) {
        candidates.push(workerUrl);
      }
    }
  }

  if (!isApiUrl && !isPublicMediaUrl) {
    candidates.push(`${base}/offline/proxy-media?url=${encodeURIComponent(normalizedUrl)}`);
  }
  return candidates;
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME, { keyPath: 'url' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open offline media database.'));
  });
}

async function idbGet(url: string): Promise<WebMediaRecord | null> {
  const db = await openMediaDb().catch(() => null);
  if (!db) return null;
  try {
    return await new Promise<WebMediaRecord | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(url);
      req.onsuccess = () => resolve((req.result as WebMediaRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbPut(record: WebMediaRecord): Promise<void> {
  const db = await openMediaDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function idbGetAllKeys(): Promise<string[]> {
  const db = await openMediaDb().catch(() => null);
  if (!db) return [];
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve((req.result as IDBValidKey[]).map((item) => String(item)));
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbDelete(url: string): Promise<void> {
  const db = await openMediaDb().catch(() => null);
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(url);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function getOrCreateWebObjectUrl(url: string, blob: Blob): string {
  const existing = webObjectUrlCache.get(url);
  if (existing) return existing;
  const created = URL.createObjectURL(blob);
  webObjectUrlCache.set(url, created);
  return created;
}

async function loadNativeManifest(): Promise<Record<string, NativeMediaManifestEntry>> {
  if (nativeManifestCache) return nativeManifestCache;
  try {
    const raw = await AsyncStorage.getItem(MEDIA_MANIFEST_KEY);
    if (!raw) {
      nativeManifestCache = {};
      return nativeManifestCache;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      nativeManifestCache = parsed as Record<string, NativeMediaManifestEntry>;
      return nativeManifestCache;
    }
  } catch {
    // Ignore malformed manifest.
  }
  nativeManifestCache = {};
  return nativeManifestCache;
}

async function saveNativeManifest(next: Record<string, NativeMediaManifestEntry>): Promise<void> {
  nativeManifestCache = next;
  const payload = JSON.stringify(next);
  nativeManifestWriteQueue = nativeManifestWriteQueue
    .catch(() => undefined)
    .then(() => AsyncStorage.setItem(MEDIA_MANIFEST_KEY, payload));
  await nativeManifestWriteQueue;
}

function ensureNativeMediaDir(): Directory {
  const dir = new Directory(Paths.document, OFFLINE_MEDIA_DIR_NAME);
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

/** Downloads and persists a remote media asset locally, returning a playable local URI. */
export async function cacheMediaUrl(
  rawUrl: string,
  options?: { force?: boolean },
): Promise<string> {
  const normalizedUrl = normalizeDownloadableMediaUrl(rawUrl, apiBaseUrl, mediaBaseUrl);
  if (!normalizedUrl) {
    throw new Error('Cannot cache an empty media URL.');
  }

  if (!options?.force) {
    const existingUri = await getOfflineMediaUri(normalizedUrl);
    if (existingUri) {
      return existingUri;
    }
  }

  const candidates = buildDownloadCandidates(normalizedUrl);

  if (Platform.OS === 'web') {
    let lastError: unknown;
    for (const candidate of candidates) {
      try {
        return await runWithRetries(async () => {
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timeoutId = controller
            ? setTimeout(() => controller.abort(), MEDIA_DOWNLOAD_TIMEOUT_MS)
            : null;
          try {
            const response = await fetch(
              candidate,
              controller ? { signal: controller.signal } : undefined,
            );
            if (!response.ok) {
              throw new MediaHttpError(response.status);
            }
            const blob = await response.blob();
            const mimeType =
              blob.type || response.headers.get('content-type') || 'application/octet-stream';
            await idbPut({
              url: normalizedUrl,
              blob,
              mimeType,
              size: blob.size,
              savedAt: Date.now(),
            });
            const previous = webObjectUrlCache.get(normalizedUrl);
            if (previous) {
              URL.revokeObjectURL(previous);
              webObjectUrlCache.delete(normalizedUrl);
            }
            return getOrCreateWebObjectUrl(normalizedUrl, blob);
          } finally {
            if (timeoutId !== null) clearTimeout(timeoutId);
          }
        });
      } catch (err) {
        lastError = err;
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'QuotaExceededError') {
          throw err;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Unable to download media.');
  }

  const dir = ensureNativeMediaDir();
  const targetFile = new File(dir, mediaStorageFilename(normalizedUrl));
  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      return await runWithRetries(async () => {
        const downloaded = await File.downloadFileAsync(candidate, targetFile, { idempotent: true });
        const manifest = { ...(await loadNativeManifest()) };
        manifest[normalizedUrl] = {
          localUri: downloaded.uri,
          size: downloaded.size ?? 0,
          savedAt: Date.now(),
        };
        await saveNativeManifest(manifest);
        return downloaded.uri;
      });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unable to download media.');
}

/** Returns a cached local URI (object URL on web, file URI on native) if available. */
export async function getOfflineMediaUri(rawUrl: string): Promise<string | null> {
  const normalizedUrl = normalizeDownloadableMediaUrl(rawUrl, apiBaseUrl, mediaBaseUrl);
  if (!normalizedUrl) return null;

  if (Platform.OS === 'web') {
    const cached = webObjectUrlCache.get(normalizedUrl);
    if (cached) return cached;
    const record = await idbGet(normalizedUrl);
    if (!record?.blob) return null;
    return getOrCreateWebObjectUrl(normalizedUrl, record.blob);
  }

  const manifest = await loadNativeManifest();
  const entry = manifest[normalizedUrl];
  if (!entry?.localUri) return null;
  try {
    const file = new File(entry.localUri);
    if (file.exists) return entry.localUri;
  } catch {
    // Entry no longer valid.
  }
  return null;
}

/** Resolves a URL-to-local-URI map for all cached items among `urls`. */
export async function getOfflineMediaUriMap(urls: readonly string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  await Promise.all(
    urls.map(async (url) => {
      const localUri = await getOfflineMediaUri(url);
      if (localUri) {
        result.set(url, localUri);
      }
    }),
  );
  return result;
}

/** Deletes cached media files that are no longer referenced by any saved offline presentation. */
export async function pruneOfflineMedia(keepUrls: ReadonlySet<string>): Promise<void> {
  const normalizedKeep = new Set(
    Array.from(keepUrls).map((url) => normalizeDownloadableMediaUrl(url, apiBaseUrl, mediaBaseUrl)),
  );

  if (Platform.OS === 'web') {
    const keys = await idbGetAllKeys();
    for (const key of keys) {
      if (!normalizedKeep.has(key)) {
        const objectUrl = webObjectUrlCache.get(key);
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          webObjectUrlCache.delete(key);
        }
        await idbDelete(key);
      }
    }
    return;
  }

  const manifest = { ...(await loadNativeManifest()) };
  let changed = false;
  for (const [url, entry] of Object.entries(manifest)) {
    if (!normalizedKeep.has(url)) {
      changed = true;
      try {
        const file = new File(entry.localUri);
        if (file.exists) file.delete();
      } catch {
        // Ignore deletion errors for missing files.
      }
      delete manifest[url];
    }
  }
  if (changed) {
    await saveNativeManifest(manifest);
  }
}
