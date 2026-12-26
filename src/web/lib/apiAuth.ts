import { getToken, loadToken } from '@saicommons/drawer';
import { SAICOMMONS_API_KEY } from './saicommons';

/** Headers that let the Bhajan Studio API verify the signed-in user with Sai Commons. */
export async function apiAuthHeaders(): Promise<Record<string, string>> {
  const token = getToken() ?? (await loadToken());
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(SAICOMMONS_API_KEY ? { 'X-API-Key': SAICOMMONS_API_KEY } : {}),
  };
}

/**
 * For public reads: a signed-in user says who they are, so the response marks what they created.
 * Signed-out reads stay plain requests.
 */
export async function readHeaders(): Promise<Record<string, string>> {
  const signedIn = Boolean(getToken() ?? (await loadToken()));
  return { Accept: 'application/json', ...(signedIn ? await apiAuthHeaders() : {}) };
}
