import { apiAuthHeaders, readHeaders } from './apiAuth';
import { appCache, CACHE_KEYS, CACHE_TTLS, fetchConditionalJson, getActiveCacheScope } from './cache';
import { extractHttpErrorMessage } from './httpErrors';

export interface Song {
  id: string;
  name: string;
  createdBy?: string | null;
  externalSourceUrl?: string;
  lyrics?: string | null;
  meaning?: string | null;
  language?: string | null;
  deity?: string | null;
  tempo?: string | null;
  beat?: string | null;
  raga?: string | null;
  level?: string | null;
  songTags?: string | null;
  audioLink?: string | null;
  videoLink?: string | null;
  goldenVoice?: boolean;
  refGents?: string | null;
  refLadies?: string | null;
}

export interface SongInput {
  name: string;
  externalSourceUrl?: string;
  lyrics?: string;
  meaning?: string;
  language?: string;
  deity?: string;
  tempo?: string;
  beat?: string;
  raga?: string;
  level?: string;
  songTags?: string;
  audioLink?: string;
  videoLink?: string;
  goldenVoice?: boolean;
  refGents?: string;
  refLadies?: string;
}

function resolveDefaultApiUrl(): string {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    return 'http://localhost:8787';
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.location?.hostname === 'string' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    return 'http://localhost:8787';
  }
  return 'https://saibhajanstudio-api.s9veda.org';
}

export function resolveApiBaseUrl(
  env: Record<string, string | undefined> = process.env,
  fallbackUrl: string = resolveDefaultApiUrl(),
): string {
  const configured = env.EXPO_PUBLIC_API_URL?.trim();
  return (configured || fallbackUrl).replace(/\/+$/, '');
}

export const apiBaseUrl = resolveApiBaseUrl();

function normalizeSongRecord(song: Record<string, unknown>): Song {
  const createdBy = song.createdBy;
  const raga = song.raga ?? song.raaga;
  const refGents = song.refGents ?? song.referenceGentsPitch;
  const refLadies = song.refLadies ?? song.referenceLadiesPitch;
  const goldenVoice = song.goldenVoice;
  return {
    ...(song as unknown as Song),
    createdBy: typeof createdBy === 'string' ? createdBy : null,
    raga: typeof raga === 'string' ? raga : null,
    refGents: typeof refGents === 'string' ? refGents : null,
    refLadies: typeof refLadies === 'string' ? refLadies : null,
    goldenVoice: goldenVoice === true || goldenVoice === 1 || goldenVoice === '1',
  };
}

export interface FetchSongsOptions {
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

function resolveFetchOptions(options?: AbortSignal | FetchSongsOptions): FetchSongsOptions {
  if (!options) return {};
  if ('aborted' in options) {
    return { signal: options };
  }
  return options;
}

function normalizeSongsList(songs: unknown): Song[] {
  if (!Array.isArray(songs)) {
    throw new Error('The bhajan service returned an unexpected response.');
  }

  const validSongs = songs.filter(
    (song): song is Song =>
      typeof song === 'object' &&
      song !== null &&
      typeof song.id === 'string' &&
      typeof song.name === 'string',
  );

  return validSongs.map((song) => normalizeSongRecord(song as unknown as Record<string, unknown>));
}

/** Returns cached song catalog synchronously from memory if already loaded. */
export function getCachedSongsSync(): Song[] | null {
  return appCache.getSync<Song[]>(CACHE_KEYS.songsAll)?.value ?? null;
}

/** Reads cached song catalog from memory or AsyncStorage/localStorage. */
export async function getCachedSongs(): Promise<Song[] | null> {
  return (await appCache.get<Song[]>(CACHE_KEYS.songsAll))?.value ?? null;
}

/** Returns a single song snapshot from memory cache (detail cache or loaded song catalog). */
export function getCachedSongSync(songId: string): Song | null {
  const detail = appCache.getSync<Song>(CACHE_KEYS.songDetail(songId))?.value;
  if (detail) return detail;
  const catalog = getCachedSongsSync();
  return catalog?.find((song) => song.id === songId) ?? null;
}

export async function fetchSongs(options?: AbortSignal | FetchSongsOptions): Promise<Song[]> {
  const { signal, forceRefresh } = resolveFetchOptions(options);
  return appCache.fetch<Song[]>(
    CACHE_KEYS.songsAll,
    async ({ cached }) => {
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/songs`,
        init: {
          headers: await readHeaders(),
          ...(signal ? { signal } : {}),
        },
        etag: cached?.etag,
        fallbackError: 'The bhajan service returned',
      });
      if (result.notModified) {
        return result;
      }
      return {
        value: normalizeSongsList(result.value),
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.songsMs, forceRefresh },
  );
}

export async function fetchSong(songId: string, options?: AbortSignal | FetchSongsOptions): Promise<Song> {
  const { signal, forceRefresh } = resolveFetchOptions(options);
  const load = appCache.fetch<Song>(
    CACHE_KEYS.songDetail(songId),
    async ({ cached }) => {
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/songs/${encodeURIComponent(songId)}`,
        init: {
          headers: await readHeaders(),
          ...(signal ? { signal } : {}),
        },
        etag: cached?.etag,
        fallbackError: 'The bhajan service returned',
      });
      if (result.notModified) {
        return result;
      }
      const song = result.value;
      if (typeof song !== 'object' || song === null) {
        throw new Error('The bhajan service returned an unexpected response.');
      }
      const songRecord = song as Record<string, unknown>;
      if (typeof songRecord.id !== 'string' || typeof songRecord.name !== 'string') {
        throw new Error('The bhajan service returned an unexpected response.');
      }
      return {
        value: normalizeSongRecord(songRecord),
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.songDetailMs, forceRefresh },
  );
  return load.catch(async (error: unknown) => {
    // Offline and never opened on its own: the saved catalog has the whole bhajan.
    const unreachable = typeof (error as { status?: unknown })?.status !== 'number';
    const saved = unreachable && !forceRefresh ? (await getCachedSongs())?.find((song) => song.id === songId) : undefined;
    if (saved) return saved;
    throw error;
  });
}

async function mutateSong(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: SongInput): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(await apiAuthHeaders()) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      extractHttpErrorMessage(payload, `The bhajan service returned ${response.status}.`),
    );
  }
  return payload;
}

export async function createSong(input: SongInput): Promise<Song | null> {
  const result = await mutateSong('/songs', 'POST', input);
  await appCache.invalidate(CACHE_KEYS.songsAll);
  if (typeof result === 'object' && result !== null && typeof (result as Record<string, unknown>).id === 'string') {
    const created = normalizeSongRecord(result as Record<string, unknown>);
    await appCache.set(CACHE_KEYS.songDetail(created.id), created);
    return created;
  }
  const songs = await fetchSongs({ forceRefresh: true });
  return songs.find((song) => song.name === input.name) || null;
}

export async function updateSong(songId: string, input: SongInput): Promise<Song> {
  await mutateSong(`/songs/${encodeURIComponent(songId)}`, 'PUT', input);
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.songsAll),
    appCache.invalidate(CACHE_KEYS.songDetail(songId)),
  ]);
  return fetchSong(songId, { forceRefresh: true });
}

export async function deleteSong(songId: string): Promise<void> {
  await mutateSong(`/songs/${encodeURIComponent(songId)}`, 'DELETE');
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.songsAll),
    appCache.invalidate(CACHE_KEYS.songDetail(songId)),
  ]);
}

export interface MergeSongsResult {
  message: string;
  targetSongId: string;
  duplicateSongId: string;
  transferredPitches: number;
  deletedDuplicatePitches: number;
  updatedSessionItems: number;
}

/** Merges a duplicate song into a target song (pitches and session items move). */
export async function mergeSongs(targetSongId: string, duplicateSongId: string): Promise<MergeSongsResult> {
  const result = await mutateSong('/songs/merge', 'POST', { targetSongId, duplicateSongId } as unknown as SongInput) as MergeSongsResult;
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.songsAll),
    appCache.invalidate(CACHE_KEYS.songDetail(targetSongId)),
    appCache.invalidate(CACHE_KEYS.songDetail(duplicateSongId)),
    appCache.invalidate(CACHE_KEYS.pitchesAll(getActiveCacheScope())),
    appCache.invalidate(CACHE_KEYS.sessionsAll),
    appCache.invalidate(CACHE_KEYS.sessionDetailPrefix, { prefix: true }),
  ]);
  return result;
}

/** Extracts reference gents/ladies pitch values from an external song page. */
export async function extractReferencePitches(url: string): Promise<{ refGents: string | null; refLadies: string | null }> {
  const result = await mutateSong('/songs/extract-pitches', 'POST', { url } as unknown as SongInput) as {
    refGents?: string | null;
    refLadies?: string | null;
  };
  return { refGents: result.refGents ?? null, refLadies: result.refLadies ?? null };
}