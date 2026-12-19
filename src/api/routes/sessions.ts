import type { Env } from '../env';
import { query, type SqlParam } from '../turso';
import { json, resolveRouteParam } from '../http';
import type { SongSession, SongSessionItem } from '../types';

function normalizeCenterIds(raw: unknown): number[] {
  let candidates: unknown[] = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        candidates = parsed;
      }
    } catch {
      candidates = raw.split(',');
    }
  }
  const unique = new Set<number>();
  for (const item of candidates) {
    const parsed = typeof item === 'number' ? item : Number(String(item).trim());
    if (Number.isInteger(parsed) && parsed > 0) {
      unique.add(parsed);
    }
  }
  return Array.from(unique);
}

const SESSION_LAZY_COLUMNS: Record<string, string> = {
  center_ids: "ALTER TABLE song_sessions ADD COLUMN center_ids TEXT DEFAULT '[]'",
  template_id: 'ALTER TABLE song_sessions ADD COLUMN template_id TEXT',
};

/** Runs a song_sessions query, lazily adding newer columns (center_ids, template_id) when missing. */
async function runWithSessionColumns<T>(fn: () => Promise<T>, env: Env): Promise<T> {
  const added = new Set<string>();
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const column = Object.keys(SESSION_LAZY_COLUMNS).find(
        (name) => !added.has(name) && new RegExp(`no such column.*${name}`, 'i').test(message),
      );
      if (!column) throw error;
      added.add(column);
      try {
        await query(SESSION_LAZY_COLUMNS[column], [], env);
      } catch (alterError) {
        const alterMessage = alterError instanceof Error ? alterError.message : String(alterError);
        if (!/duplicate column/i.test(alterMessage)) throw alterError;
      }
    }
  }
}

function normalizeTemplateId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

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
    const centerIds = normalizeCenterIds(rawBody.centerIds ?? rawBody.center_ids);
    const templateId = normalizeTemplateId(rawBody.templateId ?? rawBody.template_id);

    await runWithSessionColumns(
      () =>
        query(
          `INSERT INTO song_sessions (id, name, description, center_ids, template_id, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, body.name!.trim(), body.description ?? null, JSON.stringify(centerIds), templateId, createdBy, createdBy],
          env
        ),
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
      updateFields.push('name = ?');
      updateParams.push(body.name ? body.name.trim() : null);
    }
    if (body.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(body.description ?? null);
    }
    const rawBody = body as Record<string, unknown>;
    if (rawBody.centerIds !== undefined || rawBody.center_ids !== undefined) {
      updateFields.push('center_ids = ?');
      updateParams.push(JSON.stringify(normalizeCenterIds(rawBody.centerIds ?? rawBody.center_ids)));
    }
    if (rawBody.templateId !== undefined || rawBody.template_id !== undefined) {
      updateFields.push('template_id = ?');
      updateParams.push(normalizeTemplateId(rawBody.templateId ?? rawBody.template_id));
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

    await runWithSessionColumns(
      () =>
        query(
          `UPDATE song_sessions SET ${updateFields.join(', ')} WHERE id = ?`,
          updateParams,
          env
        ),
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

    // Delete existing items for this session
    await query('DELETE FROM song_session_items WHERE session_id = ?', [id], env);

    // Insert new items in order
    const now = new Date().toISOString();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      await query(
        `INSERT INTO song_session_items (id, session_id, song_id, singer_id, pitch, sequence_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), id, item.songId, item.singerId ?? null, item.pitch ?? null, i + 1, now, now],
        env
      );
    }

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
    const message = error instanceof Error ? error.message : String(error);
    console.error('Error updating session items:', message);
    console.error('Error stack:', error instanceof Error ? error.stack : '');
    return json(500, { error: 'Failed to update session items', detail: message });
  }
}
