import { Platform } from 'react-native';
import {
  clearNativeSsoSession,
  getNativeSsoToken,
  getSsoPresenceMarker,
  getToken,
  loadToken,
  readSsoPresenceMarker,
  saveNativeSsoToken,
  setToken,
} from '@saicommons/drawer';

export const SAICOMMONS_API_BASE = (
  process.env.EXPO_PUBLIC_SAICOMMONS_API_URL || 'https://saicommons-api.s9veda.org'
).replace(/\/+$/, '');

export const SAICOMMONS_API_KEY = process.env.EXPO_PUBLIC_SAICOMMONS_API_KEY || '';

export interface SaiCommonsUser {
  id: string;
  email: string | null;
  name: string;
  gender: string | null;
  associated_centers: number[];
  is_admin: boolean;
  editor_for: number[];
  role: 'admin' | 'editor' | 'viewer';
  approval_status?: string;
}

export interface SaiCommonsCenter {
  id: number;
  name: string;
  badge_text_color: string;
  editor_ids: string[];
  member_count: number;
}

export interface SaiCommonsUserInput {
  email?: string | null;
  revoke_sessions?: boolean;
  name: string;
  gender: string | null;
  is_admin: boolean;
  associated_centers: number[];
  editor_for: number[];
}

export const SAICOMMONS_GENDERS = ['Male', 'Female', 'Boy', 'Girl', 'Other'];

export class SaiCommonsApiError extends Error {
  constructor(message: string, readonly status: number, readonly data: Record<string, unknown>) {
    super(message);
  }
}

let memoryToken: string | null = null;

export function setSaiCommonsToken(token: string | null): void {
  memoryToken = token;
}

async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  options?: { skipAuth?: boolean; headers?: Record<string, string> },
): Promise<T> {
  if (!SAICOMMONS_API_KEY || (Platform.OS !== 'web' && !SAICOMMONS_API_BASE)) {
    throw new SaiCommonsApiError('Set EXPO_PUBLIC_SAICOMMONS_API_URL and EXPO_PUBLIC_SAICOMMONS_API_KEY for this app.', 0, {});
  }
  const headers: Record<string, string> = {
    'x-api-key': SAICOMMONS_API_KEY,
    'content-type': 'application/json',
    ...(options?.headers ?? {}),
  };
  const token = options?.skipAuth ? null : (memoryToken ?? getToken() ?? (await loadToken()));
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${SAICOMMONS_API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      ...(Platform.OS === 'web' ? { credentials: 'include' as const } : {}),
    });
  } catch {
    throw new SaiCommonsApiError('Cannot reach the server', 0, {});
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new SaiCommonsApiError(typeof data.error === 'string' ? data.error : `Request failed (${response.status})`, response.status, data);
  return data as T;
}

export const saicommonsApi = {
  // User management
  users: () => request<{ users: SaiCommonsUser[] }>('/v1/admin/users').then((r) => r.users),
  
  saveUser: (id: string | null, input: SaiCommonsUserInput) =>
    request<{ user: SaiCommonsUser }>(id ? `/v1/admin/users/${id}` : '/v1/admin/users', id ? 'PUT' : 'POST', input),
  
  deleteUser: (id: string) => request(`/v1/admin/users/${id}`, 'DELETE'),
  
  // Centers
  centers: () => request<{ centers: SaiCommonsCenter[] }>('/v1/centers').then((r) => r.centers),

  createCenter: (input: { name: string; badge_text_color?: string; editor_ids?: string[] }) =>
    request<{ center: SaiCommonsCenter }>('/v1/centers', 'POST', input).then((r) => r.center),

  updateCenter: (id: number, input: { name: string; badge_text_color?: string; editor_ids?: string[] }) =>
    request<{ center: SaiCommonsCenter }>(`/v1/centers/${id}`, 'PUT', input).then((r) => r.center),

  deleteCenter: (id: number) => request(`/v1/centers/${id}`, 'DELETE'),
  
  // Session
  session: async (options?: { skipAuth?: boolean }): Promise<{ user: SaiCommonsUser; token?: string; sso_token?: string }> => {
    const saveExchangedToken = async (result: { user: SaiCommonsUser; token?: string; sso_token?: string }) => {
      if (result.token) {
        setSaiCommonsToken(result.token);
        await setToken(result.token);
      }
      return result;
    };
    const isNativeSso = Platform.OS === 'ios' || Platform.OS === 'android';
    const exchangeSharedNativeSession = async () => {
      const sharedSso = await getNativeSsoToken();
      if (!sharedSso) throw new SaiCommonsApiError('Unauthorized', 401, {});
      try {
        return await saveExchangedToken(await request<{ user: SaiCommonsUser; token?: string }>('/v1/session', 'GET', undefined, {
          skipAuth: true,
          headers: { 'x-sso-token': sharedSso },
        }));
      } catch (exchangeError) {
        if (exchangeError instanceof SaiCommonsApiError && exchangeError.status === 401 && exchangeError.message !== 'Invalid or missing API key') {
          await clearNativeSsoSession();
        }
        throw exchangeError;
      }
    };
    const hasBearer = Boolean(memoryToken ?? getToken());
    if (isNativeSso && (options?.skipAuth || !hasBearer)) {
      return exchangeSharedNativeSession();
    }
    try {
      const result = await saveExchangedToken(await request<{ user: SaiCommonsUser; token?: string; sso_token?: string }>(
        '/v1/session',
        'GET',
        undefined,
        { ...options, headers: isNativeSso ? { 'x-native-sso': '1' } : undefined },
      ));
      if (isNativeSso && result.sso_token && !(await readSsoPresenceMarker())) {
        await saveNativeSsoToken(result.sso_token);
      }
      return result;
    } catch (error) {
      if (error instanceof SaiCommonsApiError && error.status === 401 && !options?.skipAuth && hasBearer) {
        if (Platform.OS === 'web' && getSsoPresenceMarker()) {
          return saveExchangedToken(await request<{ user: SaiCommonsUser; token?: string }>('/v1/session', 'GET', undefined, { skipAuth: true }));
        }
        if (isNativeSso && (await getNativeSsoToken())) {
          return exchangeSharedNativeSession();
        }
      }
      throw error;
    }
  },

  logout: async () => {
    if (Platform.OS === 'web') {
      await request<{ ok?: boolean }>('/v1/logout', 'POST');
    } else if (Platform.OS === 'ios' || Platform.OS === 'android') {
      await clearNativeSsoSession();
    }
  },
  
  // Genders
  genders: () => SAICOMMONS_GENDERS,
};
