import { Platform } from 'react-native';
import { getToken, loadToken } from '@saicommons/drawer';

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

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!SAICOMMONS_API_KEY || (Platform.OS !== 'web' && !SAICOMMONS_API_BASE)) {
    throw new SaiCommonsApiError('Set EXPO_PUBLIC_SAICOMMONS_API_URL and EXPO_PUBLIC_SAICOMMONS_API_KEY for this app.', 0, {});
  }
  const headers: Record<string, string> = { 'x-api-key': SAICOMMONS_API_KEY, 'content-type': 'application/json' };
  const token = memoryToken ?? getToken() ?? (await loadToken());
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${SAICOMMONS_API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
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
  session: () => request<{ user: SaiCommonsUser }>('/v1/session'),
  
  // Genders
  genders: () => SAICOMMONS_GENDERS,
};
