import { getToken, loadToken, setToken } from '@saicommons/drawer';
import {
  appCache,
  CACHE_KEYS,
  CACHE_TTLS,
  clearUserCacheScope,
  fetchConditionalJson,
  getActiveCacheScope,
} from './cache';
import { SAICOMMONS_API_KEY, saicommonsApi, setSaiCommonsToken, type SaiCommonsCenter, type SaiCommonsUser } from './saicommons';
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

export interface CenterInput {
  name: string;
  badgeTextColor: string;
  editorIds: string[];
}

interface SessionResponse {
  authenticated: boolean;
  user?: SingerUser;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error('The service returned an unexpected response.');
  }
  return value as Record<string, unknown>;
}

function normalizeSingerUser(value: unknown, roleOverride?: unknown): SingerUser {
  const row = asRecord(value);
  const id = row.id ?? row.ID;
  const name = row.name ?? row.NAME;
  const email = row.email ?? row.EMAIL;
  const role = roleOverride ?? row.role ?? row.ROLE;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof email !== 'string') {
    throw new Error('The login service returned an invalid user.');
  }
  if (role !== 'viewer' && role !== 'editor' && role !== 'admin') {
    throw new Error('The login service returned an invalid account role.');
  }
  const centerIds = row.centerIds ?? row.center_ids ?? row.CENTER_IDS;
  const editorFor = row.editorFor ?? row.editor_for ?? row.EDITOR_FOR;

  return {
    id,
    name,
    email,
    role,
    centerIds: Array.isArray(centerIds) ? centerIds.filter((centerId): centerId is number => typeof centerId === 'number') : [],
    editorFor: Array.isArray(editorFor) ? editorFor.filter((centerId): centerId is number => typeof centerId === 'number') : [],
  };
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
  const token = getToken() ?? (await loadToken());
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(SAICOMMONS_API_KEY ? { 'X-API-Key': SAICOMMONS_API_KEY } : {}),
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
    const body = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {};
    const message = typeof body.message === 'string'
      ? body.message
      : typeof body.error === 'string'
        ? body.error
        : `The service returned ${response.status}.`;
    throw new Error(message);
  }

  return payload as T;
}

function normalizeSinger(value: unknown): Singer {
  const row = asRecord(value);
  const id = row.id ?? row.ID;
  const name = row.name ?? row.NAME;
  const gender = row.gender ?? row.GENDER;
  const pitchCount = row.pitchCount ?? row.pitch_count ?? row.PITCH_COUNT;
  const email = row.email ?? row.EMAIL;
  const centerIds = row.centerIds ?? row.center_ids ?? row.CENTER_IDS;
  const editorFor = row.editorFor ?? row.editor_for ?? row.EDITOR_FOR;
  const isAdmin = row.isAdmin ?? row.is_admin ?? row.IS_ADMIN;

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
  const singerId = row.singerId ?? row.singer_id ?? row.SINGER_ID;
  const songId = row.songId ?? row.song_id ?? row.SONG_ID;
  const pitch = row.pitch ?? row.PITCH;
  const id = row.id ?? row.ID;
  const singerName = row.singerName ?? row.singer_name ?? row.SINGER_NAME;
  const singerGender = row.singerGender ?? row.singer_gender ?? row.SINGER_GENDER;
  const songName = row.songName ?? row.song_name ?? row.SONG_NAME;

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

export async function getSingerSession(): Promise<SessionResponse> {
  const token = getToken() ?? (await loadToken());
  if (!token) return { authenticated: false };
  setSaiCommonsToken(token);
  const { user } = await saicommonsApi.session();
  return { authenticated: true, user: toSingerUser(user) };
}

export async function requestSingerLoginCode(email: string): Promise<void> {
  await request('/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifySingerLoginCode(email: string, code: string): Promise<SingerUser> {
  const value = await request<unknown>('/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  });
  const result = asRecord(value);
  if (!result.user) throw new Error('The login service did not return a user.');
  return normalizeSingerUser(result.user, result.role);
}

export async function isReviewLoginAvailable(): Promise<boolean> {
  const value = await request<unknown>('/auth/review-login/config');
  return asRecord(value).enabled === true;
}

export async function verifyReviewLogin(email: string, password: string): Promise<SingerUser> {
  const value = await request<unknown>('/auth/review-login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const result = asRecord(value);
  if (!result.user) throw new Error('The review sign-in service did not return a user.');
  return normalizeSingerUser(result.user, result.role);
}

export async function submitFeedback(input: { feedback: string; email?: string; context?: string; category?: 'bug' | 'feature' | 'improvement' | 'question' | 'other' }): Promise<void> {
  await request('/feedback', {
    method: 'POST',
    body: JSON.stringify({
      feedback: input.context ? `[${input.context}] ${input.feedback}` : input.feedback,
      category: input.category || 'other',
      email: input.email || undefined,
      url: 'app://saibhajanstudio',
    }),
  });
}

export async function logoutSingerSession(): Promise<void> {
  await clearUserCacheScope();
  await setToken(null);
  setSaiCommonsToken(null);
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
      const centers = await saicommonsApi.centers();
      return { value: centers.map(toAccountCenter) };
    },
    { ttlMs: CACHE_TTLS.centersMs, forceRefresh: options?.forceRefresh },
  );
}

export async function fetchEditableCenters(editorFor?: number[], options?: CacheReadOptions): Promise<AccountCenter[]> {
  const [centers, allowedIds] = await Promise.all([
    fetchAccountCenters(options),
    editorFor ? Promise.resolve(editorFor) : saicommonsApi.session().then((result) => result.user.editor_for),
  ]);
  return centers.filter((center) => allowedIds.includes(center.id));
}

export async function createAccountCenter(input: CenterInput): Promise<AccountCenter> {
  const center = await saicommonsApi.createCenter({
    name: input.name,
    badge_text_color: input.badgeTextColor,
    editor_ids: input.editorIds,
  });
  await appCache.invalidate(CACHE_KEYS.centersAll(getActiveCacheScope()));
  return toAccountCenter(center);
}

export async function updateAccountCenter(centerId: number, input: CenterInput): Promise<AccountCenter> {
  const center = await saicommonsApi.updateCenter(centerId, {
    name: input.name,
    badge_text_color: input.badgeTextColor,
    editor_ids: input.editorIds,
  });
  await appCache.invalidate(CACHE_KEYS.centersAll(getActiveCacheScope()));
  return toAccountCenter(center);
}

export async function deleteAccountCenter(centerId: number): Promise<void> {
  await saicommonsApi.deleteCenter(centerId);
  await appCache.invalidate(CACHE_KEYS.centersAll(getActiveCacheScope()));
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

export async function updateSingerProfile(singerId: string, input: SingerInput): Promise<void> {
  await request(`/singers/${encodeURIComponent(singerId)}`, { method: 'PUT', body: JSON.stringify(input) });
  await appCache.invalidate(CACHE_KEYS.singersAll(getActiveCacheScope()));
}

export async function deleteSingerProfile(singerId: string): Promise<void> {
  await request(`/singers/${encodeURIComponent(singerId)}`, { method: 'DELETE' });
  await appCache.invalidate(CACHE_KEYS.singersAll(getActiveCacheScope()));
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