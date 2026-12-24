import { json } from '../http.js';
import type { Env } from '../env.js';
import type { Singer } from '../types.js';

interface SaiCommonsUser {
  id: string;
  email: string | null;
  name: string;
  gender: string | null;
  associated_centers: number[];
  is_admin: boolean;
  editor_for: number[];
  role: 'admin' | 'editor' | 'viewer';
}

class SaiCommonsHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function convertSaiCommonsUserToSinger(user: SaiCommonsUser): Singer {
  const now = new Date().toISOString();
  return {
    id: user.id,
    name: user.name,
    gender: (user.gender || undefined) as Singer['gender'],
    email: user.email || undefined,
    centerIds: user.associated_centers || [],
    isAdmin: Boolean(user.is_admin),
    editorFor: user.editor_for || [],
    createdAt: now, // saicommons doesn't return timestamps
    updatedAt: now,
    createdBy: user.id,
    updatedBy: undefined,
  };
}

function extractUsers(payload: unknown): SaiCommonsUser[] {
  if (Array.isArray(payload)) return payload as SaiCommonsUser[];
  if (typeof payload === 'object' && payload !== null && Array.isArray((payload as { users?: unknown }).users)) {
    return (payload as { users: SaiCommonsUser[] }).users;
  }
  throw new SaiCommonsHttpError('SaiCommons returned an unexpected users payload', 502);
}

function extractUser(payload: unknown): SaiCommonsUser {
  if (typeof payload === 'object' && payload !== null) {
    const record = payload as { user?: SaiCommonsUser; id?: unknown };
    if (record.user && typeof record.user === 'object') return record.user;
    if (typeof record.id === 'string') return payload as SaiCommonsUser;
  }
  throw new SaiCommonsHttpError('SaiCommons returned an unexpected user payload', 502);
}

async function fetchFromSaiCommons(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
  env?: Env,
  req?: Request,
): Promise<unknown> {
  const baseUrl = (
    env?.SAICOMMONS_API_URL ||
    env?.EXPO_PUBLIC_SAICOMMONS_API_URL ||
    'https://saicommons-api.s9veda.org'
  ).replace(/\/+$/, '');
  const authorization = req?.headers.get('authorization');
  const apiKey = req?.headers.get('x-api-key') || env?.SAICOMMONS_API_KEY || env?.EXPO_PUBLIC_SAICOMMONS_API_KEY;
  const adminKey = env?.SAICOMMONS_ADMIN_KEY;

  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (authorization) {
    headers.authorization = authorization;
    if (apiKey) headers['x-api-key'] = apiKey;
  } else if (adminKey) {
    headers['x-admin-key'] = adminKey;
  } else if (apiKey) {
    headers['x-api-key'] = apiKey;
  } else {
    throw new SaiCommonsHttpError('SAICOMMONS_API_KEY is not set', 500);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = (await response.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
  if (!response.ok) {
    const message =
      (typeof payload?.error === 'string' && payload.error) ||
      (typeof payload?.message === 'string' && payload.message) ||
      `SaiCommons API error: ${response.status} ${response.statusText}`;
    throw new SaiCommonsHttpError(message, response.status);
  }

  return payload;
}

function errorResponse(error: unknown, fallbackMessage: string): Response {
  if (error instanceof SaiCommonsHttpError) {
    return json(error.status, { error: error.message });
  }
  console.error(`${fallbackMessage}:`, error);
  return json(500, { error: fallbackMessage });
}

function canUseDirectoryFallback(req: Request, error: unknown): boolean {
  return error instanceof SaiCommonsHttpError
    && (error.status === 401 || error.status === 403)
    && Boolean(req.headers.get('authorization'));
}

async function fetchDirectoryUsers(req: Request, env: Env): Promise<SaiCommonsUser[]> {
  const payload = await fetchFromSaiCommons('/v1/directory/users', 'GET', undefined, env, req);
  return extractUsers(payload);
}

export async function listSingers(req: Request, env: Env): Promise<Response> {
  try {
    const payload = await fetchFromSaiCommons('/v1/admin/users', 'GET', undefined, env, req);
    const singers: Singer[] = extractUsers(payload).map(convertSaiCommonsUserToSinger);
    return json(200, singers);
  } catch (error) {
    if (canUseDirectoryFallback(req, error)) {
      try {
        const users = await fetchDirectoryUsers(req, env);
        const singers: Singer[] = users.map(convertSaiCommonsUserToSinger);
        return json(200, singers);
      } catch (fallbackError) {
        return errorResponse(fallbackError, 'Failed to fetch singers');
      }
    }
    return errorResponse(error, 'Failed to fetch singers');
  }
}

export async function getSinger(req: Request, env: Env, id?: string): Promise<Response> {
  try {
    if (!id) {
      return json(400, { error: 'Singer ID is required' });
    }

    let users: SaiCommonsUser[];
    try {
      const payload = await fetchFromSaiCommons('/v1/admin/users', 'GET', undefined, env, req);
      users = extractUsers(payload);
    } catch (error) {
      if (!canUseDirectoryFallback(req, error)) throw error;
      users = await fetchDirectoryUsers(req, env);
    }
    const user = users.find((candidate) => candidate.id === id);
    if (!user) {
      return json(404, { error: 'Singer not found' });
    }
    return json(200, convertSaiCommonsUserToSinger(user));
  } catch (error) {
    return errorResponse(error, 'Failed to fetch singer');
  }
}

export async function createSinger(req: Request, env: Env): Promise<Response> {
  try {
    const body = await req.json() as Partial<Singer>;

    if (!body.name || !body.name.trim()) {
      return json(400, { error: 'Singer name is required' });
    }

    if (body.gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(body.gender)) {
      return json(400, { error: 'Gender must be one of: Male, Female, Boy, Girl, Other' });
    }

    if (!body.centerIds || body.centerIds.length === 0) {
      return json(400, { error: 'At least one center must be selected' });
    }

    const userInput = {
      name: body.name.trim(),
      email: body.email || null,
      gender: body.gender || null,
      is_admin: false,
      associated_centers: body.centerIds,
      editor_for: [],
    };

    const payload = await fetchFromSaiCommons('/v1/admin/users', 'POST', userInput, env, req);
    const singer = convertSaiCommonsUserToSinger(extractUser(payload));
    return json(201, singer);
  } catch (error) {
    return errorResponse(error, 'Failed to create singer');
  }
}

export async function updateSinger(req: Request, env: Env, id?: string): Promise<Response> {
  try {
    if (!id) {
      return json(400, { error: 'Singer ID is required' });
    }

    const body = await req.json() as Partial<Singer>;

    if (body.gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(body.gender)) {
      return json(400, { error: 'Gender must be one of: Male, Female, Boy, Girl, Other' });
    }

    if (body.centerIds && (!Array.isArray(body.centerIds) || body.centerIds.length === 0)) {
      return json(400, { error: 'At least one center must be selected' });
    }

    if (!body.name && body.gender === undefined && body.email === undefined && !body.centerIds) {
      return json(400, { error: 'No fields to update' });
    }

    const listPayload = await fetchFromSaiCommons('/v1/admin/users', 'GET', undefined, env, req);
    const existing = extractUsers(listPayload).find((candidate) => candidate.id === id);
    if (!existing) {
      return json(404, { error: 'Singer not found' });
    }

    const userInput = {
      name: body.name ? body.name.trim() : existing.name,
      email: body.email !== undefined ? (body.email || null) : existing.email,
      gender: body.gender !== undefined ? (body.gender || null) : existing.gender,
      is_admin: Boolean(existing.is_admin),
      associated_centers: body.centerIds ?? existing.associated_centers,
      editor_for: existing.editor_for || [],
    };

    const payload = await fetchFromSaiCommons(`/v1/admin/users/${encodeURIComponent(id)}`, 'PUT', userInput, env, req);
    const singer = convertSaiCommonsUserToSinger(extractUser(payload));
    return json(200, singer);
  } catch (error) {
    return errorResponse(error, 'Failed to update singer');
  }
}

export async function deleteSinger(req: Request, env: Env, id?: string): Promise<Response> {
  try {
    if (!id) {
      return json(400, { error: 'Singer ID is required' });
    }

    // Check if singer has associated pitches
    const { query } = await import('../turso.js');
    const pitches = await query(
      'SELECT COUNT(*) as count FROM song_singer_pitches WHERE singer_id = ?',
      [id],
      env
    );

    const pitchCount = Number((pitches as Array<{ count?: number | string }>)[0]?.count ?? 0);
    if (pitchCount > 0) {
      return json(400, {
        error: 'Cannot delete singer',
        message: `This singer has ${pitchCount} pitch(es) and cannot be deleted. Please remove all pitch associations first.`,
      });
    }

    await fetchFromSaiCommons(`/v1/admin/users/${encodeURIComponent(id)}`, 'DELETE', undefined, env, req);
    return json(200, { success: true });
  } catch (error) {
    return errorResponse(error, 'Failed to delete singer');
  }
}

const MAX_MERGE_SOURCES = 50;

export async function mergeSingers(req: Request, env: Env): Promise<Response> {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return json(400, { error: 'Invalid JSON request body' });
    }

    const rawTargetId = body.targetSingerId ?? body.target_singer_id;
    const targetSingerId = typeof rawTargetId === 'string' ? rawTargetId.trim() : '';
    if (!targetSingerId) {
      return json(400, { error: 'targetSingerId is required' });
    }

    const rawSources = body.singerIdsToMerge ?? body.singer_ids_to_merge;
    if (!Array.isArray(rawSources)) {
      return json(400, { error: `singerIdsToMerge must be a non-empty array of 1-${MAX_MERGE_SOURCES} singer IDs` });
    }

    const uniqueSourceIds: string[] = [];
    const seen = new Set<string>();
    for (const entry of rawSources) {
      if (typeof entry !== 'string' || !entry.trim()) {
        return json(400, { error: `singerIdsToMerge must be a non-empty array of 1-${MAX_MERGE_SOURCES} singer IDs` });
      }
      const id = entry.trim();
      if (!seen.has(id)) {
        seen.add(id);
        uniqueSourceIds.push(id);
      }
    }
    if (uniqueSourceIds.length === 0 || uniqueSourceIds.length > MAX_MERGE_SOURCES) {
      return json(400, { error: `singerIdsToMerge must be a non-empty array of 1-${MAX_MERGE_SOURCES} singer IDs` });
    }
    if (seen.has(targetSingerId)) {
      return json(400, { error: 'Target singer cannot be in the list of singers to merge' });
    }

    const { query, transaction } = await import('../turso.js');

    // Step A: verify Turso is reachable before merging users in saicommons.
    await query(
      'SELECT id, song_id, pitch FROM song_singer_pitches WHERE singer_id = ?',
      [targetSingerId],
      env,
    );

    // Step B: authorize and atomically merge user records in saicommons.
    await fetchFromSaiCommons(
      '/v1/admin/users/merge',
      'POST',
      { target_user_id: targetSingerId, source_user_ids: uniqueSourceIds },
      env,
      req,
    );

    // Step C: re-read pitches and session items and apply updates atomically.
    const placeholders = uniqueSourceIds.map(() => '?').join(',');
    const [targetPitches, sourcePitches, sessionItemRows] = await Promise.all([
      query(
        'SELECT id, song_id, pitch FROM song_singer_pitches WHERE singer_id = ?',
        [targetSingerId],
        env,
      ),
      query(
        `SELECT id, song_id, singer_id, pitch FROM song_singer_pitches WHERE singer_id IN (${placeholders}) ORDER BY created_at ASC`,
        uniqueSourceIds,
        env,
      ),
      query(
        `SELECT COUNT(*) AS count FROM song_session_items WHERE singer_id IN (${placeholders})`,
        uniqueSourceIds,
        env,
      ),
    ]);

    const targetSongIds = new Set(targetPitches.map((row) => String(row.song_id)));
    const statements: Array<{ sql: string; params: Array<string | number | null> }> = [];
    let transferredPitches = 0;
    let deletedDuplicatePitches = 0;

    for (const row of sourcePitches) {
      const pitchId = String(row.id);
      const songId = String(row.song_id);
      if (targetSongIds.has(songId)) {
        statements.push({
          sql: 'DELETE FROM song_singer_pitches WHERE id = ?',
          params: [pitchId],
        });
        deletedDuplicatePitches += 1;
      } else {
        statements.push({
          sql: 'UPDATE song_singer_pitches SET singer_id = ? WHERE id = ?',
          params: [targetSingerId, pitchId],
        });
        targetSongIds.add(songId);
        transferredPitches += 1;
      }
    }

    const updatedSessionItems = Number(sessionItemRows[0]?.count ?? 0);
    if (updatedSessionItems > 0) {
      statements.push({
        sql: `UPDATE song_session_items SET singer_id = ? WHERE singer_id IN (${placeholders})`,
        params: [targetSingerId, ...uniqueSourceIds],
      });
    }

    if (statements.length > 0) {
      await transaction(statements, env);
    }

    return json(200, {
      message: `Merged ${uniqueSourceIds.length} singer(s): ${transferredPitches} pitch(es) transferred, ${deletedDuplicatePitches} duplicate(s) removed.`,
      targetSingerId,
      mergedCount: uniqueSourceIds.length,
      transferredPitches,
      deletedDuplicatePitches,
      updatedSessionItems,
    });
  } catch (error) {
    return errorResponse(error, 'Failed to merge singers');
  }
}
