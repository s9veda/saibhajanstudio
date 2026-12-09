import type { Env } from '../env';
import { query } from '../turso';
import { json } from '../http';
import type { SongSingerPitch } from '../types';

export async function getPitches(_req: Request, env: Env) {
  try {
    const pitches = await query('SELECT * FROM song_singer_pitches ORDER BY created_at DESC', [], env) as unknown as SongSingerPitch[];
    return json(200, pitches);
  } catch (error) {
    console.error('Error fetching pitches:', error);
    return json(500, { error: 'Failed to fetch pitches' });
  }
}

export async function getPitch(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/').pop();

    if (!id) {
      return json(400, { error: 'Pitch ID is required' });
    }

    const pitches = await query('SELECT * FROM song_singer_pitches WHERE id = ?', [id], env) as unknown as SongSingerPitch[];

    if (pitches.length === 0) {
      return json(404, { error: 'Pitch not found' });
    }

    return json(200, pitches[0]);
  } catch (error) {
    console.error('Error fetching pitch:', error);
    return json(500, { error: 'Failed to fetch pitch' });
  }
}

export async function getSongPitches(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const songId = url.pathname.split('/')[3];

    if (!songId) {
      return json(400, { error: 'Song ID is required' });
    }

    const pitches = await query(
      'SELECT * FROM song_singer_pitches WHERE song_id = ? ORDER BY created_at DESC',
      [songId],
      env
    ) as unknown as SongSingerPitch[];
    return json(200, pitches);
  } catch (error) {
    console.error('Error fetching song pitches:', error);
    return json(500, { error: 'Failed to fetch song pitches' });
  }
}

export async function createPitch(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<SongSingerPitch>;

    if (!body.song_id || !body.singer_id || !body.pitch) {
      return json(400, { error: 'song_id, singer_id, and pitch are required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await query(
      `INSERT INTO song_singer_pitches (id, song_id, singer_id, pitch, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, body.song_id, body.singer_id, body.pitch, now, now],
      env
    );

    return json(201, {
      id,
      song_id: body.song_id,
      singer_id: body.singer_id,
      pitch: body.pitch,
      created_at: now,
      updated_at: now,
    });
  } catch (error) {
    console.error('Error creating pitch:', error);
    return json(500, { error: 'Failed to create pitch' });
  }
}
