import { apiAuthHeaders } from './apiAuth';
import { api as drawerApi } from '@saicommons/drawer';
import {
  appCache,
  CACHE_KEYS,
  CACHE_TTLS,
  fetchConditionalJson,
  getActiveCacheScope,
} from './cache';
import { asRecord, extractHttpErrorMessage } from './httpErrors';
import { type SaiCommonsCenter, type SaiCommonsUser } from './saicommons';
import { apiBaseUrl } from './songs';

export type SingerRole = 'viewer' | 'editor' | 'admin';

export interface SingerUser {
  id: string;
  name: string;
  email: string;
  role: SingerRole;
  centerIds: number[];
  editorFor: number[];
}

export interface Singer {
  id: string;
  name: string;
  email?: string;
  gender?: string;
  pitchCount?: number;
  centerIds: number[];
  isAdmin: boolean;
  editorFor: number[];
}

export interface SingerSongPitch {
  id?: string;
  singerId: string;
  singerName?: string;
  singerGender?: string;
  songId: string;
  songName?: string;
  pitch: string;
}

export interface AccountCenter {
  id: number;
  name: string;
  badgeTextColor?: string;
  editorIds?: string[];
  singerCount?: number;
}

export interface SingerInput {
  name: string;
  gender: string;
  email?: string;
  centerIds: number[];
}

export function toSingerUser(user: SaiCommonsUser): SingerUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email || '',
    role: user.role,
    centerIds: user.associated_centers || [],
    editorFor: user.editor_for || [],
  };
}

function toAccountCenter(center: SaiCommonsCenter): AccountCenter {
  return {
    id: center.id,
    name: center.name,
    badgeTextColor: center.badge_text_color,
    editorIds: center.editor_ids ?? [],
    singerCount: center.member_count,
  };
}

async function buildAuthHeaders(extraHeaders?: HeadersInit): Promise<Record<string, string>> {
  return {
    'Content-Type': 'application/json',
    ...(await apiAuthHeaders()),
    ...(extraHeaders as Record<string, string> | undefined),
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = await buildAuthHeaders(init.headers);
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(extractHttpErrorMessage(payload, `The service returned ${response.status}.`));
  }

  return payload as T;
}

function normalizeSinger(value: unknown): Singer {
  const row = asRecord(value);
  const id = row.id;
  const name = row.name;
  const gender = row.gender;
  const pitchCount = row.pitchCount;
  const email = row.email;
  const centerIds = row.centerIds;
  const editorFor = row.editorFor;
  const isAdmin = row.isAdmin;

  if (typeof id !== 'string' || typeof name !== 'string') {
    throw new Error('The singers service returned an invalid record.');
  }

  return {
    id,
    name,
    email: typeof email === 'string' ? email : undefined,
    gender: typeof gender === 'string' ? gender : undefined,
    pitchCount: pitchCount == null ? undefined : Number(pitchCount),
    centerIds: Array.isArray(centerIds) ? centerIds.map(Number).filter(Number.isFinite) : [],
    isAdmin: isAdmin === true || isAdmin === 1 || isAdmin === '1',
    editorFor: Array.isArray(editorFor) ? editorFor.map(Number).filter(Number.isFinite) : [],
  };
}

function normalizePitch(value: unknown): SingerSongPitch {
  const row = asRecord(value);
  const singerId = row.singerId;
  const songId = row.songId;
  const pitch = row.pitch;
  const id = row.id;
  const singerName = row.singerName;
  const singerGender = row.singerGender;
  const songName = row.songName;

  if (typeof singerId !== 'string' || typeof songId !== 'string' || pitch == null) {
    throw new Error('The pitch service returned an invalid association.');
  }

  return {
    id: typeof id === 'string' ? id : undefined,
    singerId,
    singerName: typeof singerName === 'string' ? singerName : undefined,
    singerGender: typeof singerGender === 'string' ? singerGender : undefined,
    songId,
    songName: typeof songName === 'string' ? songName : undefined,
    pitch: String(pitch),
  };
}

export interface CacheReadOptions {
  forceRefresh?: boolean;
}

export function getCachedAccountCentersSync(): AccountCenter[] | null {
  return appCache.getSync<AccountCenter[]>(CACHE_KEYS.centersAll(getActiveCacheScope()))?.value ?? null;
}

export function getCachedSingersSync(): Singer[] | null {
  return appCache.getSync<Singer[]>(CACHE_KEYS.singersAll(getActiveCacheScope()))?.value ?? null;
}

export function getCachedSingerSongPitchesSync(): SingerSongPitch[] | null {
  return appCache.getSync<SingerSongPitch[]>(CACHE_KEYS.pitchesAll(getActiveCacheScope()))?.value ?? null;
}

export async function fetchAccountCenters(options?: CacheReadOptions): Promise<AccountCenter[]> {
  const scope = getActiveCacheScope();
  return appCache.fetch<AccountCenter[]>(
    CACHE_KEYS.centersAll(scope),
    async () => {
      const centers = await drawerApi.centers();
      return { value: centers.map(toAccountCenter) };
    },
    { ttlMs: CACHE_TTLS.centersMs, forceRefresh: options?.forceRefresh },
  );
}

export async function fetchSingers(options?: CacheReadOptions): Promise<Singer[]> {
  const scope = getActiveCacheScope();
  return appCache.fetch<Singer[]>(
    CACHE_KEYS.singersAll(scope),
    async ({ cached }) => {
      const headers = await buildAuthHeaders();
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/singers`,
        init: { credentials: 'include', headers },
        etag: cached?.etag,
        fallbackError: 'The service returned',
      });
      if (result.notModified) return result;
      if (!Array.isArray(result.value)) {
        throw new Error('The singers service returned an unexpected response.');
      }
      return {
        value: result.value.map(normalizeSinger).sort((first, second) => first.name.localeCompare(second.name)),
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.singersMs, forceRefresh: options?.forceRefresh },
  );
}

export async function createSingerProfile(input: SingerInput): Promise<Singer> {
  const singer = normalizeSinger(await request<unknown>('/singers', { method: 'POST', body: JSON.stringify(input) }));
  await appCache.invalidate(CACHE_KEYS.singersAll(getActiveCacheScope()));
  return singer;
}

export interface MergeSingersResult {
  message: string;
  targetSingerId: string;
  mergedCount: number;
  transferredPitches: number;
  deletedDuplicatePitches: number;
  updatedSessionItems: number;
}

export async function mergeSingers(
  targetSingerId: string,
  singerIdsToMerge: string[],
): Promise<MergeSingersResult> {
  const result = await request<MergeSingersResult>('/singers/merge', {
    method: 'POST',
    body: JSON.stringify({ targetSingerId, singerIdsToMerge }),
  });
  const scope = getActiveCacheScope();
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.singersAll(scope)),
    appCache.invalidate(CACHE_KEYS.pitchesAll(scope)),
    appCache.invalidate(CACHE_KEYS.sessionsAll),
    appCache.invalidate(CACHE_KEYS.sessionDetailPrefix, { prefix: true }),
  ]);
  return result;
}

export async function fetchSingerSongPitches(options?: CacheReadOptions): Promise<SingerSongPitch[]> {
  const scope = getActiveCacheScope();
  return appCache.fetch<SingerSongPitch[]>(
    CACHE_KEYS.pitchesAll(scope),
    async ({ cached }) => {
      const headers = await buildAuthHeaders();
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/pitches`,
        init: { credentials: 'include', headers },
        etag: cached?.etag,
        fallbackError: 'The service returned',
      });
      if (result.notModified) return result;
      if (!Array.isArray(result.value)) {
        throw new Error('The pitch service returned an unexpected response.');
      }
      return {
        value: result.value.map(normalizePitch),
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.pitchesMs, forceRefresh: options?.forceRefresh },
  );
}

export async function createSingerSongPitch(input: { songId: string; singerId: string; pitch: string }): Promise<SingerSongPitch> {
  const result = await request<unknown>('/pitches', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const scope = getActiveCacheScope();
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.pitchesAll(scope)),
    appCache.invalidate(CACHE_KEYS.singersAll(scope)),
  ]);
  return normalizePitch(result);
}

export async function updateSingerSongPitch(pitchId: string, pitch: string): Promise<void> {
  await request(`/pitches/${encodeURIComponent(pitchId)}`, {
    method: 'PUT',
    body: JSON.stringify({ pitch }),
  });
  await appCache.invalidate(CACHE_KEYS.pitchesAll(getActiveCacheScope()));
}

export async function deleteSingerSongPitch(pitchId: string): Promise<void> {
  await request(`/pitches/${encodeURIComponent(pitchId)}`, { method: 'DELETE' });
  const scope = getActiveCacheScope();
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.pitchesAll(scope)),
    appCache.invalidate(CACHE_KEYS.singersAll(scope)),
  ]);
}
