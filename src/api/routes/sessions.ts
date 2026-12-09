import type { Env } from '../env';
import { query } from '../turso';
import { json } from '../http';
import type { SongSession, SongSessionItem } from '../types';

export async function getSessions(_req: Request, env: Env) {
  try {
    const sessions = await query('SELECT * FROM song_sessions ORDER BY created_at DESC', [], env) as unknown as SongSession[];

    // For each session, fetch its items
    const sessionsWithItems = await Promise.all(
      sessions.map(async (session) => {
        const itemsResult = await query(
          'SELECT * FROM song_session_items WHERE session_id = ? ORDER BY sequence_order',
          [session.id],
          env
        );
        return {
          ...session,
          items: itemsResult as unknown as SongSessionItem[],
        };
      })
    );

    return json(200, sessionsWithItems);
  } catch (error) {
    console.error('Error fetching sessions:', error);
    return json(500, { error: 'Failed to fetch sessions' });
  }
}

export async function getSession(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/').pop();

    if (!id) {
      return json(400, { error: 'Session ID is required' });
    }

    const sessions = await query('SELECT * FROM song_sessions WHERE id = ?', [id], env) as unknown as SongSession[];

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
      ...sessions[0],
      items: itemsResult as unknown as SongSessionItem[],
    });
  } catch (error) {
    console.error('Error fetching session:', error);
    return json(500, { error: 'Failed to fetch session' });
  }
}

export async function createSession(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<SongSession>;

    if (!body.name) {
      return json(400, { error: 'Session name is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await query(
      `INSERT INTO song_sessions (id, name, date, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, body.name, body.date || null, now, now, body.created_by || null],
      env
    );

    return json(201, {
      id,
      name: body.name,
      date: body.date,
      created_at: now,
      updated_at: now,
      created_by: body.created_by,
      items: [],
    });
  } catch (error) {
    console.error('Error creating session:', error);
    return json(500, { error: 'Failed to create session' });
  }
}

export async function updateSession(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/')[3];
    const body = await req.json() as Partial<SongSession>;

    if (!id) {
      return json(400, { error: 'Session ID is required' });
    }

    const now = new Date().toISOString();

    const updateFields: string[] = [];
    const updateParams: (string | number | null)[] = [];

    if (body.name) {
      updateFields.push('name = ?');
      updateParams.push(body.name);
    }
    if (body.date) {
      updateFields.push('date = ?');
      updateParams.push(body.date);
    }

    updateFields.push('updated_at = ?');
    updateParams.push(now);
    updateParams.push(id);

    if (updateFields.length === 1) {
      return json(400, { error: 'No fields to update' });
    }

    await query(
      `UPDATE song_sessions SET ${updateFields.join(', ')} WHERE id = ?`,
      updateParams,
      env
    );

    return json(200, { message: 'Session updated successfully' });
  } catch (error) {
    console.error('Error updating session:', error);
    return json(500, { error: 'Failed to update session' });
  }
}
