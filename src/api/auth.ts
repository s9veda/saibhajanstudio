import type { Env } from './env';
import { json } from './http';
import { query } from './turso';

/**
 * Server-side authorization for writes. The rules mirror what the app offers each role
 * (`web/lib/sessionAccess.ts`, `templateLayout.ts`, and the screens' `canManage*` checks).
 */

interface Caller {
  id: string;
  /** Recorded as `created_by` / `updated_by`; the app compares it with the signed-in email. */
  actor: string;
  role: 'admin' | 'editor' | 'viewer';
  editorFor: number[];
}

class Denied extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const forbidden = () => new Denied(403, 'You do not have permission to do this');

const saiCommonsUrl = (env: Env) => (
  env.SAICOMMONS_API_URL || env.EXPO_PUBLIC_SAICOMMONS_API_URL || 'https://saicommons-api.s9veda.org'
).replace(/\/+$/, '');

const ids = (value: unknown): number[] => {
  let list = value;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { return []; }
  }
  return Array.isArray(list) ? [...new Set(list.map(Number).filter((id) => Number.isInteger(id) && id > 0))] : [];
};

async function saiCommons(request: Request, env: Env, path: string): Promise<Record<string, unknown>> {
  const authorization = request.headers.get('authorization');
  if (!authorization) throw new Denied(401, 'Sign in to continue');
  // Tokens are bound to the app's API key, so forward the caller's own.
  const apiKey = request.headers.get('x-api-key') || env.SAICOMMONS_API_KEY || env.EXPO_PUBLIC_SAICOMMONS_API_KEY;
  let response: Response;
  try {
    response = await fetch(`${saiCommonsUrl(env)}${path}`, {
      headers: { authorization, ...(apiKey ? { 'x-api-key': apiKey } : {}) },
    });
  } catch {
    throw new Denied(503, 'Sign-in could not be checked. Try again.');
  }
  if (response.status === 401) throw new Denied(401, 'Sign in again to continue');
  if (response.status === 403) throw forbidden();
  const body = response.ok ? await response.json().catch(() => null) : null;
  if (!body) throw new Denied(503, 'Sign-in could not be checked. Try again.');
  return body as Record<string, unknown>;
}

async function verifyCaller(request: Request, env: Env): Promise<Caller> {
  const user = (await saiCommons(request, env, '/v1/session')).user as Record<string, unknown> | undefined;
  if (!user || typeof user.id !== 'string') throw new Denied(401, 'Sign in again to continue');
  const role = user.role === 'admin' || user.role === 'editor' ? user.role : 'viewer';
  return { id: user.id, actor: (typeof user.email === 'string' && user.email) || user.id, role, editorFor: ids(user.editor_for) };
}

/** Who is reading: their `created_by` value and role, or `undefined` for anyone who cannot be verified. */
export async function readCaller(request: Request, env: Env): Promise<Pick<Caller, 'actor' | 'role'> | undefined> {
  if (!request.headers.get('authorization')) return undefined;
  try {
    return await verifyCaller(request, env);
  } catch {
    // A read still succeeds with an expired token or without Sai Commons; it just names nobody.
    return undefined;
  }
}

function requireEditor(caller: Caller): void {
  if (caller.role === 'viewer') throw forbidden();
}
function requireAdmin(caller: Caller): void {
  if (caller.role !== 'admin') throw forbidden();
}

/** Editors may act on items for all centers or for one of theirs. */
const editorReaches = (caller: Caller, centers: number[]) =>
  centers.length === 0 || centers.some((id) => caller.editorFor.includes(id));

/** Editors may only add or remove their own centers; others already on the item stay. */
function requireOwnCenterChanges(caller: Caller, before: number[], after: number[]): void {
  if (caller.role === 'admin') return;
  const changed = [...before.filter((id) => !after.includes(id)), ...after.filter((id) => !before.includes(id))];
  if (changed.some((id) => !caller.editorFor.includes(id))) throw forbidden();
}

async function findRow(env: Env, table: 'songs' | 'song_singer_pitches' | 'song_sessions' | 'presentation_templates', id: string) {
  const rows = await query(`SELECT * FROM ${table} WHERE id = ?`, [id], env) as Array<Record<string, unknown>>;
  return rows[0];
}

function templateCenters(row: Record<string, unknown>): number[] {
  if (row.center_ids !== undefined && row.center_ids !== null) return ids(row.center_ids);
  try {
    return ids(JSON.parse(String(row.template_json))?.centerIds);
  } catch {
    return [];
  }
}

async function requirePitchAccess(request: Request, env: Env, caller: Caller, singerId: string): Promise<void> {
  if (caller.role === 'admin' || singerId === caller.id) return;
  if (caller.role !== 'editor') throw forbidden();
  const payload = await saiCommons(request, env, '/v1/admin/users');
  const singer = (Array.isArray(payload.users) ? payload.users as Array<Record<string, unknown>> : [])
    .find((user) => user.id === singerId);
  if (!singer || !ids(singer.associated_centers).some((id) => caller.editorFor.includes(id))) throw forbidden();
}

type Body = Record<string, unknown>;
type Rule = (context: { request: Request; env: Env; caller: Caller; id: string; body: Body }) => void | Promise<void>;

const editors: Rule = ({ caller }) => requireEditor(caller);
const admins: Rule = ({ caller }) => requireAdmin(caller);
const signedIn: Rule = () => {};

const editSession: Rule = async ({ env, caller, id, body }) => {
  requireEditor(caller);
  const row = await findRow(env, 'song_sessions', id);
  if (!row) return;
  const current = ids(row.center_ids);
  if (caller.role === 'editor' && !editorReaches(caller, current)) throw forbidden();
  // Read only the field the route saves; `null` there means "all centers", like `[]`.
  if (body.centerIds !== undefined) requireOwnCenterChanges(caller, current, ids(body.centerIds));
};

/** Keyed by `METHOD route`. Every route that changes data must be listed here. */
const RULES: Record<string, Rule> = {
  'POST /songs': editors,
  'PUT /songs/:id': editors,
  'DELETE /songs/:id': async ({ env, caller, id }) => {
    requireEditor(caller);
    if (caller.role === 'admin') return;
    const row = await findRow(env, 'songs', id);
    if (row && row.created_by !== caller.actor) throw forbidden();
  },
  'POST /songs/merge': admins,
  'POST /songs/extract-pitches': admins,

  'POST /pitches': ({ request, env, caller, body }) =>
    requirePitchAccess(request, env, caller, String(body.singerId ?? '')),
  'PUT /pitches/:id': async ({ request, env, caller, id }) => {
    const row = await findRow(env, 'song_singer_pitches', id);
    if (row) await requirePitchAccess(request, env, caller, String(row.singer_id));
  },
  'DELETE /pitches/:id': async ({ request, env, caller, id }) => {
    const row = await findRow(env, 'song_singer_pitches', id);
    if (row) await requirePitchAccess(request, env, caller, String(row.singer_id));
  },

  'POST /sessions': ({ caller, body }) => {
    requireEditor(caller);
    requireOwnCenterChanges(caller, [], ids(body.centerIds));
  },
  'PUT /sessions/:id': editSession,
  'PUT /sessions/:id/items': editSession,
  'DELETE /sessions/:id': async ({ env, caller, id }) => {
    if (caller.role === 'admin') return;
    const row = await findRow(env, 'song_sessions', id);
    if (!row) return;
    const allowed = caller.role === 'editor' ? editorReaches(caller, ids(row.center_ids)) : row.created_by === caller.actor;
    if (!allowed) throw forbidden();
  },

  'POST /templates': ({ caller, body }) => {
    requireEditor(caller);
    const centers = ids(body.centerIds);
    if (caller.role === 'editor' && centers.length === 0) throw forbidden();
    requireOwnCenterChanges(caller, [], centers);
  },
  'PUT /templates/:id': async ({ env, caller, id, body }) => {
    requireEditor(caller);
    const row = await findRow(env, 'presentation_templates', id);
    if (!row || caller.role === 'admin') return;
    const current = templateCenters(row);
    if (!editorReaches(caller, current)) throw forbidden();
    const next = body.centerIds;
    if (next === undefined) return;
    if (ids(next).length === 0) throw forbidden();
    requireOwnCenterChanges(caller, current, ids(next));
  },
  'DELETE /templates/:id': async ({ env, caller, id }) => {
    requireEditor(caller);
    const row = await findRow(env, 'presentation_templates', id);
    if (row && caller.role === 'editor' && !editorReaches(caller, templateCenters(row))) throw forbidden();
  },
  'POST /templates/:id/set-default': editors,
  'POST /templates/:id/duplicate': async ({ env, caller, id, body }) => {
    requireEditor(caller);
    if (caller.role === 'admin') return;
    const explicit = body.centerIds;
    const row = explicit === undefined ? await findRow(env, 'presentation_templates', id) : undefined;
    const centers = explicit !== undefined ? ids(explicit) : row ? templateCenters(row) : [];
    if ((explicit !== undefined || row) && centers.length === 0) throw forbidden();
    requireOwnCenterChanges(caller, [], centers);
  },

  // Sai Commons applies its own center rules to the forwarded token.
  'GET /singers': signedIn,
  'GET /singers/:id': signedIn,
  'POST /singers': editors,
  'PUT /singers/:id': editors,
  'DELETE /singers/:id': editors,
  'POST /singers/merge': editors,

  'POST /upload-media': editors,
  'GET /media': editors,
  'DELETE /media/:key': editors,
};

/** Writes that do not use a user session. `/account-cleanup` checks its own shared secret. */
const UNGUARDED_WRITES = new Set(['POST /account-cleanup']);

/**
 * Returns the request to hand to the route (with `createdBy`/`updatedBy` set from the verified user),
 * or the response that refuses it.
 */
export async function authorize(request: Request, env: Env, route: string, id: string): Promise<Request | Response> {
  const key = `${request.method} ${route}`;
  const rule = RULES[key];
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  if (!rule) {
    // A write without a rule is refused, so a new route cannot be left open by accident.
    return isRead || UNGUARDED_WRITES.has(key) ? request : json(403, { error: 'You do not have permission to do this' });
  }
  try {
    const caller = await verifyCaller(request, env);
    const isJson = !isRead && request.method !== 'DELETE' && route !== '/upload-media';
    let body: Body = {};
    if (isJson) {
      const text = await request.clone().text();
      if (text.trim()) {
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { throw new Denied(400, 'Invalid JSON request body'); }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Denied(400, 'Invalid JSON request body');
        body = parsed as Body;
      }
    }
    await rule({ request, env, caller, id, body });
    if (!isJson) return request;

    // Never trust the client's idea of who made the change.
    const { createdBy: _createdBy, updatedBy: _updatedBy, ...rest } = body;
    const creates = request.method === 'POST' && !route.endsWith('/set-default');
    const headers = new Headers(request.headers);
    headers.delete('content-length');
    headers.set('content-type', 'application/json');
    return new Request(request.url, {
      method: request.method,
      headers,
      // Pitch creation can also update an existing pitch, so it carries the actor as `createdBy`.
      body: JSON.stringify({ ...rest, [creates ? 'createdBy' : 'updatedBy']: caller.actor }),
    });
  } catch (error) {
    if (error instanceof Denied) return json(error.status, { error: error.message });
    throw error;
  }
}
