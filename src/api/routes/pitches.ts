import type { Env } from '../env';
import { query } from '../turso';
import { convertSnakeToCamel, json, resolveRouteParam } from '../http';
import type { SongSingerPitch } from '../types';

export async function getPitches(_req: Request, env: Env) {
  try {
    const pitches = await query(
      `SELECT p.*, s.name AS song_name
       FROM song_singer_pitches p
       LEFT JOIN songs s ON s.id = p.song_id
       ORDER BY p.created_at DESC`,
      [],
      env
    ) as unknown as any[];
    return json(200, convertSnakeToCamel(pitches));
  } catch (error) {
    console.error('Error fetching pitches:', error);
    return json(500, { error: 'Failed to fetch pitches' });
  }
}

export async function getPitch(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'pitches', 1, routeId);

    if (!id) {
      return json(400, { error: 'Pitch ID is required' });
    }

    const pitches = await query(
      `SELECT p.*, s.name AS song_name
       FROM song_singer_pitches p
       LEFT JOIN songs s ON s.id = p.song_id
       WHERE p.id = ?`,
      [id],
      env
    ) as unknown as any[];

    if (pitches.length === 0) {
      return json(404, { error: 'Pitch not found' });
    }

    return json(200, convertSnakeToCamel(pitches[0]));
  } catch (error) {
    console.error('Error fetching pitch:', error);
    return json(500, { error: 'Failed to fetch pitch' });
  }
}

export async function getSongPitches(req: Request, env: Env, routeSongId?: string) {
  try {
    const songId = resolveRouteParam(req, 'pitches', 2, routeSongId);

    if (!songId) {
      return json(400, { error: 'Song ID is required' });
    }

    const pitches = await query(
      `SELECT p.*, s.name AS song_name
       FROM song_singer_pitches p
       LEFT JOIN songs s ON s.id = p.song_id
       WHERE p.song_id = ?
       ORDER BY p.created_at DESC`,
      [songId],
      env
    ) as unknown as any[];
    return json(200, convertSnakeToCamel(pitches));
  } catch (error) {
    console.error('Error fetching song pitches:', error);
    return json(500, { error: 'Failed to fetch song pitches' });
  }
}

export async function createPitch(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<SongSingerPitch>;

    // Accept both camelCase and snake_case for backward compatibility
    const songId = body.songId || (body as any).song_id;
    const singerId = body.singerId || (body as any).singer_id;
    const pitch = typeof body.pitch === 'string' ? body.pitch.trim() : '';

    if (!songId || !singerId || !pitch) {
      return json(400, { error: 'songId, singerId, and pitch are required' });
    }

    // Validate pitch format (Bhajan Studio scale options, numeric kattai, or scientific notation)
    if (!isValidPitch(pitch)) {
      return json(400, { error: 'Invalid pitch format. Use formats like C, C# major, Bb3, or 1 Madhyam.' });
    }

    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';

    // A singer has one pitch per song. Keep create idempotent and report what changed.
    const existing = await query(
      'SELECT * FROM song_singer_pitches WHERE song_id = ? AND singer_id = ? LIMIT 1',
      [songId, singerId],
      env,
    ) as unknown as any[];
    if (existing.length > 0) {
      const row = convertSnakeToCamel(existing[0]) as Record<string, unknown>;
      if (String(existing[0].pitch ?? '').trim() === pitch) {
        return json(200, { ...row, created: false, updated: false, skipped: true });
      }
      await query(
        'UPDATE song_singer_pitches SET pitch = ?, updated_at = ?, updated_by = ? WHERE id = ?',
        [pitch, now, createdBy, String(existing[0].id)],
        env,
      );
      return json(200, { ...row, pitch, updatedAt: now, updatedBy: createdBy, created: false, updated: true, skipped: false });
    }

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO song_singer_pitches (id, song_id, singer_id, pitch, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, songId, singerId, pitch, now, now, createdBy],
      env
    );

    return json(201, {
      id,
      songId,
      singerId,
      pitch,
      createdAt: now,
      updatedAt: now,
      createdBy,
      updatedBy: null,
      created: true,
      updated: false,
      skipped: false,
    });
  } catch (error) {
    console.error('Error creating pitch:', error);
    return json(500, { error: 'Failed to create pitch' });
  }
}

export async function updatePitch(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'pitches', 1, routeId);
    const body = await req.json() as Partial<SongSingerPitch>;

    if (!id) {
      return json(400, { error: 'Pitch ID is required' });
    }

    // Check if pitch exists
    const existing = await query('SELECT * FROM song_singer_pitches WHERE id = ?', [id], env) as any[];
    if (existing.length === 0) {
      return json(404, { error: 'Pitch not found' });
    }

    const updates: string[] = [];
    const values: any[] = [];

    if (body.pitch !== undefined) {
      const normalizedPitch = typeof body.pitch === 'string' ? body.pitch.trim() : '';
      if (!isValidPitch(normalizedPitch)) {
        return json(400, { error: 'Invalid pitch format. Use formats like C, C# major, Bb3, or 1 Madhyam.' });
      }
      updates.push('pitch = ?');
      values.push(normalizedPitch);
    }

    if (updates.length === 0) {
      return json(400, { error: 'No fields to update' });
    }

    updates.push('updated_at = ?');
    updates.push('updated_by = ?');
    const now = new Date().toISOString();
    values.push(now);
    values.push(body.updatedBy || 'system');
    values.push(id);

    await query(
      `UPDATE song_singer_pitches SET ${updates.join(', ')} WHERE id = ?`,
      values,
      env
    );

    const result = await query('SELECT * FROM song_singer_pitches WHERE id = ?', [id], env) as any[];
    return json(200, convertSnakeToCamel(result[0]));
  } catch (error) {
    console.error('Error updating pitch:', error);
    return json(500, { error: 'Failed to update pitch' });
  }
}

export async function deletePitch(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'pitches', 1, routeId);

    if (!id) {
      return json(400, { error: 'Pitch ID is required' });
    }

    await query('DELETE FROM song_singer_pitches WHERE id = ?', [id], env);
    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting pitch:', error);
    return json(500, { error: 'Failed to delete pitch' });
  }
}

function isValidPitch(pitch: string): boolean {
  const value = pitch.trim();
  // Scientific pitch notation (C4, D#4, Bb3), scale notation (C, C#, C major, A# minor, Bb),
  // or numeric kattai notation (1, 1.5, 2M, 4m, 1 Madhyam, 4.5 Madhyam, 5 Pancham).
  return (
    /^[A-G][#b]?\d+$/.test(value) ||
    /^[A-G][#b]?(?:\s+(?:major|minor)|[Mm])?$/.test(value) ||
    /^[1-7](?:\.5)?(?:\s*(?:Madhyam|Pancham(?:\/[A-G][#b]?)?)|[Mm])?$/.test(value)
  );
}
