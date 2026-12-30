import type { Env } from '../env';
import { cachedQuery } from '../cache';
import { query, transaction, type SqlParam } from '../turso';
import { convertSnakeToCamel, json, normalizeCenterIds, resolveRouteParam } from '../http';
import type { SongSession, SongSessionItem } from '../types';

function normalizeTemplateId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

function serializeSessionRow(session: any): any {
  const camel = convertSnakeToCamel(session);
  if (camel && typeof camel === 'object') {
    camel.centerIds = normalizeCenterIds(camel.centerIds);
    camel.templateId = normalizeTemplateId(camel.templateId);
  }
  return camel;
}

export async function getSessions(_req: Request, env: Env) {
  try {
    const sessions = await cachedQuery('SELECT * FROM song_sessions ORDER BY created_at DESC', [], env, 15) as unknown as any[];
    if (sessions.length === 0) {
      return json(200, []);
    }

    // Batch-load all session items in one query instead of N+1 per-session queries.
    const allItems = await cachedQuery(
      'SELECT * FROM song_session_items ORDER BY session_id, sequence_order',
      [],
      env, 15) as unknown as any[];

    const itemsBySessionId = new Map<string, any[]>();
    for (const item of allItems) {
      const sessionId = typeof item?.session_id === 'string' ? item.session_id : undefined;
      if (!sessionId) continue;
      const bucket = itemsBySessionId.get(sessionId);
      if (bucket) {
        bucket.push(item);
      } else {
        itemsBySessionId.set(sessionId, [item]);
      }
    }

    const sessionsWithItems = sessions.map((session) => ({
      ...serializeSessionRow(session),
      items: convertSnakeToCamel(itemsBySessionId.get(session.id) || []),
    }));

    return json(200, sessionsWithItems);
  } catch (error) {
    console.error('Error fetching sessions:', error);
    return json(500, { error: 'Failed to fetch sessions' });
  }
}

export async function getSession(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'sessions', 1, routeId);

    if (!id) {
      return json(400, { error: 'Session ID is required' });
    }

    const sessions = await cachedQuery('SELECT * FROM song_sessions WHERE id = ?', [id], env, 15) as unknown as any[];

    if (sessions.length === 0) {
      return json(404, { error: 'Session not found' });
    }

    // Fetch session items
    const itemsResult = await cachedQuery(
      'SELECT * FROM song_session_items WHERE session_id = ? ORDER BY sequence_order',
      [id],
      env, 15);

    return json(200, {
      ...serializeSessionRow(sessions[0]),
      items: convertSnakeToCamel(itemsResult),
    });
  } catch (error) {
    console.error('Error fetching session:', error);
    return json(500, { error: 'Failed to fetch session' });
  }
}

export async function createSession(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<SongSession>;

    // Enforce required fields to match saisongs contract
    if (!body.name || !body.name.trim()) {
      return json(400, { error: 'Session name is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';
    const rawBody = body as Record<string, unknown>;
    const centerIds = normalizeCenterIds(rawBody.centerIds);
    const templateId = normalizeTemplateId(rawBody.templateId);

    await query(
          `INSERT INTO song_sessions (id, name, description, center_ids, template_id, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, body.name!.trim(), body.description ?? null, JSON.stringify(centerIds), templateId, createdBy, createdBy],
          env
        );

    return json(201, {
      id,
      name: body.name.trim(),
      description: body.description ?? null,
      centerIds,
      templateId,
      createdAt: now,
      updatedAt: now,
      createdBy,
      updatedBy: null,
      items: [],
    });
  } catch (error) {
    console.error('Error creating session:', error);
    return json(500, { error: 'Failed to create session' });
  }
}

export async function updateSession(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'sessions', 1, routeId);
    const body = await req.json() as Partial<SongSession>;

    if (!id) {
      return json(400, { error: 'Session ID is required' });
    }

    // Check if session exists
    const existing = await query('SELECT * FROM song_sessions WHERE id = ?', [id], env) as any[];
    if (existing.length === 0) {
      return json(404, { error: 'Session not found' });
    }

    const updateFields: string[] = [];
    const updateParams: SqlParam[] = [];

    if (body.name !== undefined) {
      if (!body.name?.trim()) {
        return json(400, { error: 'Session name is required' });
      }
      updateFields.push('name = ?');
      updateParams.push(body.name.trim());
    }
    if (body.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(body.description ?? null);
    }
    const rawBody = body as Record<string, unknown>;
    if (rawBody.centerIds !== undefined) {
      updateFields.push('center_ids = ?');
      updateParams.push(JSON.stringify(normalizeCenterIds(rawBody.centerIds)));
    }
    if (rawBody.templateId !== undefined) {
      updateFields.push('template_id = ?');
      updateParams.push(normalizeTemplateId(rawBody.templateId));
    }

    if (updateFields.length === 0 && body.updatedBy === undefined) {
      return json(400, { error: 'No fields to update' });
    }

    const now = new Date().toISOString();
    updateFields.push('updated_at = ?');
    updateFields.push('updated_by = ?');
    updateParams.push(now);
    updateParams.push(body.updatedBy || 'system');
    updateParams.push(id);

    await query(
          `UPDATE song_sessions SET ${updateFields.join(', ')} WHERE id = ?`,
          updateParams,
          env
        );

    const result = await query('SELECT * FROM song_sessions WHERE id = ?', [id], env) as any[];

    // Fetch session items
    const itemsResult = await query(
      'SELECT * FROM song_session_items WHERE session_id = ? ORDER BY sequence_order',
      [id],
      env
    );

    return json(200, {
      ...serializeSessionRow(result[0]),
      items: convertSnakeToCamel(itemsResult),
    });
  } catch (error) {
    console.error('Error updating session:', error);
    return json(500, { error: 'Failed to update session' });
  }
}

export async function deleteSession(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'sessions', 1, routeId);

    if (!id) {
      return json(400, { error: 'Session ID is required' });
    }

    await transaction([
      { sql: 'DELETE FROM song_session_items WHERE session_id = ?', params: [id] },
      { sql: 'DELETE FROM song_sessions WHERE id = ?', params: [id] },
    ], env);

    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting session:', error);
    return json(500, { error: 'Failed to delete session' });
  }
}

export async function updateSessionItems(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'sessions', 1, routeId);

    if (!id) {
      return json(400, { error: 'Session ID is required' });
    }

    // Check if session exists
    const existing = await query('SELECT * FROM song_sessions WHERE id = ?', [id], env) as any[];
    if (existing.length === 0) {
      return json(404, { error: 'Session not found' });
    }

    const body = await req.json() as { items?: { songId: string; singerId?: string; pitch?: string }[] };
    const items = body.items;

    if (!Array.isArray(items)) {
      return json(400, { error: 'Items array is required' });
    }

    // Replace the list atomically so a failed insert keeps the previous items.
    const now = new Date().toISOString();
    await transaction([
      { sql: 'DELETE FROM song_session_items WHERE session_id = ?', params: [id] },
      ...items.map((item, index) => ({
        sql: `INSERT INTO song_session_items (id, session_id, song_id, singer_id, pitch, sequence_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [crypto.randomUUID(), id, item.songId ?? null, item.singerId ?? null, item.pitch ?? null, index + 1, now, now],
      })),
    ], env);

    // Fetch the updated session with items
    const result = await query('SELECT * FROM song_sessions WHERE id = ?', [id], env) as any[];
    const itemsResult = await query(
      'SELECT * FROM song_session_items WHERE session_id = ? ORDER BY sequence_order',
      [id],
      env
    );

    return json(200, {
      ...serializeSessionRow(result[0]),
      items: convertSnakeToCamel(itemsResult),
    });
  } catch (error) {
    console.error('Error updating session items:', error);
    return json(500, { error: 'Failed to update session items' });
  }
}
