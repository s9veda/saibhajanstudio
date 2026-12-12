import type { Env } from '../env';
import { query } from '../turso';
import { json, resolveRouteParam } from '../http';
import type { SongSession, SongSessionItem } from '../types';

function convertSnakeToCamel(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(convertSnakeToCamel);
  }
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  
  const camelCased: any = {};
  for (const key in obj) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    camelCased[camelKey] = obj[key];
  }
  return camelCased;
}

export async function getSessions(_req: Request, env: Env) {
  try {
    const sessions = await query('SELECT * FROM song_sessions ORDER BY created_at DESC', [], env) as unknown as any[];
    if (sessions.length === 0) {
      return json(200, []);
    }

    // Batch-load all session items in one query instead of N+1 per-session queries.
    const allItems = await query(
      'SELECT * FROM song_session_items ORDER BY session_id, sequence_order',
      [],
      env
    ) as unknown as any[];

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
      ...convertSnakeToCamel(session),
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

    const sessions = await query('SELECT * FROM song_sessions WHERE id = ?', [id], env) as unknown as any[];

    if (sessions.length === 0) {
      return json(404, { error: 'Session not found' });
    }

    // Fetch session items
    const itemsResult = await query(
      'SELECT * FROM song_session_items WHERE session_id = ? ORDER BY sequence_order',
      [id],
      env
    );

    return json(200, {
      ...convertSnakeToCamel(sessions[0]),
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

    if (!body.date) {
      return json(400, { error: 'Session date is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';

    await query(
      `INSERT INTO song_sessions (id, name, date, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, body.name.trim(), body.date, now, now, createdBy],
      env
    );

    return json(201, {
      id,
      name: body.name.trim(),
      date: body.date,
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
    const updateParams: (string | number | null)[] = [];

    if (body.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(body.name ? body.name.trim() : null);
    }
    if (body.date !== undefined) {
      updateFields.push('date = ?');
      updateParams.push(body.date || null);
    }

    if (updateFields.length === 0) {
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
      ...convertSnakeToCamel(result[0]),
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

    // Delete session items first
    await query('DELETE FROM song_session_items WHERE session_id = ?', [id], env);
    
    // Delete session
    await query('DELETE FROM song_sessions WHERE id = ?', [id], env);

    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting session:', error);
    return json(500, { error: 'Failed to delete session' });
  }
}
