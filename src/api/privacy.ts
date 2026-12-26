import { readCaller } from './auth';
import type { Env } from './env';

/**
 * `createdBy`/`updatedBy` hold email addresses. Admins see them all; a response to anyone else
 * only carries their own.
 * The app uses that to tell which bhajans and presentations are theirs.
 */
const PERSON_FIELDS = new Set(['createdBy', 'updatedBy', 'created_by', 'updated_by']);
const RESOURCES = new Set(['songs', 'pitches', 'sessions', 'templates']);

function withoutOthers(value: unknown, own: string | undefined): unknown {
  if (Array.isArray(value)) return value.map((item) => withoutOthers(item, own));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key, item]) => !PERSON_FIELDS.has(key) || (own !== undefined && item === own))
    .map(([key, item]) => [key, withoutOthers(item, own)]));
}

export function hasPersonFields(request: Request): boolean {
  return RESOURCES.has(new URL(request.url).pathname.split('/').filter(Boolean)[0] ?? '');
}

export async function redactPeople(request: Request, env: Env, response: Response): Promise<Response> {
  if (!response.headers.get('content-type')?.includes('application/json')) return response;
  const caller = await readCaller(request, env);
  if (caller?.role === 'admin') return response;
  const body = withoutOthers(await response.json(), caller?.actor);
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(JSON.stringify(body), { status: response.status, headers });
}
