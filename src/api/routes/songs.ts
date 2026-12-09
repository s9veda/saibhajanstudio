import type { Env } from '../env';
import { query } from '../turso';
import { json } from '../http';
import type { Song } from '../types';

export async function getSongs(_req: Request, env: Env) {
  try {
    const songs = await query('SELECT * FROM songs ORDER BY name', [], env);
    return json(200, songs);
  } catch (error) {
    console.error('Error fetching songs:', error);
    return json(500, { error: 'Failed to fetch songs' });
  }
}

export async function getSong(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/').pop();

    if (!id) {
      return json(400, { error: 'Song ID is required' });
    }

    const songs = await query('SELECT * FROM songs WHERE id = ?', [id], env);

    if (songs.length === 0) {
      return json(404, { error: 'Song not found' });
    }

    return json(200, songs[0]);
  } catch (error) {
    console.error('Error fetching song:', error);
    return json(500, { error: 'Failed to fetch song' });
  }
}

export async function createSong(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<Song>;

    if (!body.name) {
      return json(400, { error: 'Song name is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const result = await query(
      `INSERT INTO songs (id, name, deity, language, lyrics, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, body.name, body.deity || null, body.language || null, body.lyrics || null, now, now, body.created_by || null],
      env
    );

    return json(201, {
      id,
      name: body.name,
      deity: body.deity,
      language: body.language,
      lyrics: body.lyrics,
      created_at: now,
      updated_at: now,
      created_by: body.created_by,
    });
  } catch (error) {
    console.error('Error creating song:', error);
    return json(500, { error: 'Failed to create song' });
  }
}
