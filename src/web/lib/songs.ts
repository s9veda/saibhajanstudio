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
  const configured = env.EXPO_PUBLIC_API_URL?.trim() || env.EXPO_PUBLIC_API_BASE_URL?.trim();
  return (configured || fallbackUrl).replace(/\/+$/, '');
}

export const apiBaseUrl = resolveApiBaseUrl();

function normalizeSongRecord(song: Record<string, unknown>): Song {
  const createdBy = song.createdBy ?? song.created_by ?? song.CREATED_BY;
  const raga = song.raga ?? song.raaga ?? song.RAGA ?? song.RAAGA;
  const refGents = song.refGents ?? song.referenceGentsPitch ?? song.reference_gents_pitch;
  const refLadies = song.refLadies ?? song.referenceLadiesPitch ?? song.reference_ladies_pitch;
  const goldenVoice = song.goldenVoice ?? song.golden_voice;
  return {
    ...(song as unknown as Song),
    createdBy: typeof createdBy === 'string' ? createdBy : null,
    raga: typeof raga === 'string' ? raga : null,
    refGents: typeof refGents === 'string' ? refGents : null,
    refLadies: typeof refLadies === 'string' ? refLadies : null,
    goldenVoice: goldenVoice === true || goldenVoice === 1 || goldenVoice === '1',
  };
}

export async function fetchSongs(signal?: AbortSignal): Promise<Song[]> {
  const response = await fetch(`${apiBaseUrl}/songs`, { signal });
  if (!response.ok) {
    throw new Error(`The song service returned ${response.status}.`);
  }

  const songs: unknown = await response.json();
  if (!Array.isArray(songs)) {
    throw new Error('The song service returned an unexpected response.');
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

export async function fetchSong(songId: string, signal?: AbortSignal): Promise<Song> {
  const response = await fetch(`${apiBaseUrl}/songs/${encodeURIComponent(songId)}`, { signal });
  if (!response.ok) {
    throw new Error(response.status === 404 ? 'This song is no longer available.' : `The song service returned ${response.status}.`);
  }

  const song: unknown = await response.json();
  if (typeof song !== 'object' || song === null) {
    throw new Error('The song service returned an unexpected response.');
  }
  const songRecord = song as Record<string, unknown>;
  if (typeof songRecord.id !== 'string' || typeof songRecord.name !== 'string') {
    throw new Error('The song service returned an unexpected response.');
  }

  return normalizeSongRecord(songRecord);
}

async function mutateSong(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: SongInput): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const row = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {};
    throw new Error(typeof row.message === 'string' ? row.message : typeof row.error === 'string' ? row.error : `The song service returned ${response.status}.`);
  }
  return payload;
}

export async function createSong(input: SongInput): Promise<Song | null> {
  const result = await mutateSong('/songs', 'POST', input);
  if (typeof result === 'object' && result !== null && typeof (result as Record<string, unknown>).id === 'string') {
    return result as Song;
  }
  const songs = await fetchSongs();
  return songs.find((song) => song.name === input.name) || null;
}

export async function updateSong(songId: string, input: SongInput): Promise<Song> {
  await mutateSong(`/songs/${encodeURIComponent(songId)}`, 'PUT', input);
  return fetchSong(songId);
}

export async function deleteSong(songId: string): Promise<void> {
  await mutateSong(`/songs/${encodeURIComponent(songId)}`, 'DELETE');
}