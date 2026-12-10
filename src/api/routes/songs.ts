import type { Env } from '../env';
import { query } from '../turso';
import { json, resolveRouteParam } from '../http';
import type { Song } from '../types';

export async function getSongs(_req: Request, env: Env) {
  try {
    const songs = await query('SELECT * FROM songs ORDER BY name', [], env);
    return json(200, convertSnakeToCamel(songs));
  } catch (error) {
    console.error('Error fetching songs:', error);
    return json(500, { error: 'Failed to fetch songs' });
  }
}

export async function getSong(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'songs', 1, routeId);

    if (!id) {
      return json(400, { error: 'Song ID is required' });
    }

    const songs = await query('SELECT * FROM songs WHERE id = ?', [id], env) as any[];

    if (songs.length === 0) {
      return json(404, { error: 'Song not found' });
    }

    return json(200, convertSnakeToCamel(songs[0]));
  } catch (error) {
    console.error('Error fetching song:', error);
    return json(500, { error: 'Failed to fetch song' });
  }
}

export async function createSong(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<Song>;

    // Enforce required fields to match saisongs contract
    if (!body.name || !body.name.trim()) {
      return json(400, { error: 'Song name is required' });
    }

    if (!body.language || !body.language.trim()) {
      return json(400, { error: 'Language is required' });
    }

    if (!body.deity || !body.deity.trim()) {
      return json(400, { error: 'Deity is required' });
    }

    if (!body.lyrics || !body.lyrics.trim()) {
      return json(400, { error: 'Lyrics are required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';

    await query(
      `INSERT INTO songs (id, name, deity, language, lyrics, created_at, updated_at, created_by, external_source_url, meaning, tempo, beat, raaga, level, song_tags, audio_link, video_link, golden_voice, reference_gents_pitch, reference_ladies_pitch)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.name.trim(),
        body.deity.trim(),
        body.language.trim(),
        body.lyrics.trim(),
        now,
        now,
        createdBy,
        body.externalSourceUrl || null,
        body.meaning || null,
        body.tempo || null,
        body.beat || null,
        body.raaga || null,
        body.level || null,
        body.songTags || null,
        body.audioLink || null,
        body.videoLink || null,
        body.goldenVoice || 0,
        body.referenceGentsPitch || null,
        body.referenceLadiesPitch || null,
      ],
      env
    );

    return json(201, {
      id,
      name: body.name.trim(),
      deity: body.deity.trim(),
      language: body.language.trim(),
      lyrics: body.lyrics.trim(),
      externalSourceUrl: body.externalSourceUrl || null,
      meaning: body.meaning || null,
      tempo: body.tempo || null,
      beat: body.beat || null,
      raaga: body.raaga || null,
      level: body.level || null,
      songTags: body.songTags || null,
      audioLink: body.audioLink || null,
      videoLink: body.videoLink || null,
      goldenVoice: body.goldenVoice || 0,
      referenceGentsPitch: body.referenceGentsPitch || null,
      referenceLadiesPitch: body.referenceLadiesPitch || null,
      createdAt: now,
      updatedAt: now,
      createdBy,
      updatedBy: null,
    });
  } catch (error) {
    console.error('Error creating song:', error);
    return json(500, { error: 'Failed to create song' });
  }
}

export async function updateSong(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'songs', 1, routeId);
    const body = await req.json() as Partial<Song>;

    if (!id) {
      return json(400, { error: 'Song ID is required' });
    }

    // Check if song exists
    const existing = await query('SELECT * FROM songs WHERE id = ?', [id], env) as any[];
    if (existing.length === 0) {
      return json(404, { error: 'Song not found' });
    }

    // Build update query
    const updates: string[] = [];
    const values: any[] = [];

    if (body.name !== undefined) {
      updates.push('name = ?');
      values.push(body.name.trim());
    }
    if (body.language !== undefined) {
      updates.push('language = ?');
      values.push(body.language.trim());
    }
    if (body.deity !== undefined) {
      updates.push('deity = ?');
      values.push(body.deity.trim());
    }
    if (body.lyrics !== undefined) {
      updates.push('lyrics = ?');
      values.push(body.lyrics.trim());
    }
    if (body.meaning !== undefined) {
      updates.push('meaning = ?');
      values.push(body.meaning || null);
    }
    if (body.externalSourceUrl !== undefined) {
      updates.push('external_source_url = ?');
      values.push(body.externalSourceUrl || null);
    }
    if (body.tempo !== undefined) {
      updates.push('tempo = ?');
      values.push(body.tempo || null);
    }
    if (body.beat !== undefined) {
      updates.push('beat = ?');
      values.push(body.beat || null);
    }
    if (body.raaga !== undefined) {
      updates.push('raaga = ?');
      values.push(body.raaga || null);
    }
    if (body.level !== undefined) {
      updates.push('level = ?');
      values.push(body.level || null);
    }
    if (body.songTags !== undefined) {
      updates.push('song_tags = ?');
      values.push(body.songTags || null);
    }
    if (body.audioLink !== undefined) {
      updates.push('audio_link = ?');
      values.push(body.audioLink || null);
    }
    if (body.videoLink !== undefined) {
      updates.push('video_link = ?');
      values.push(body.videoLink || null);
    }
    if (body.goldenVoice !== undefined) {
      updates.push('golden_voice = ?');
      values.push(body.goldenVoice);
    }
    if (body.referenceGentsPitch !== undefined) {
      updates.push('reference_gents_pitch = ?');
      values.push(body.referenceGentsPitch || null);
    }
    if (body.referenceLadiesPitch !== undefined) {
      updates.push('reference_ladies_pitch = ?');
      values.push(body.referenceLadiesPitch || null);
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
      `UPDATE songs SET ${updates.join(', ')} WHERE id = ?`,
      values,
      env
    );

    const result = await query('SELECT * FROM songs WHERE id = ?', [id], env) as any[];
    return json(200, convertSnakeToCamel(result[0]));
  } catch (error) {
    console.error('Error updating song:', error);
    return json(500, { error: 'Failed to update song' });
  }
}

export async function deleteSong(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'songs', 1, routeId);

    if (!id) {
      return json(400, { error: 'Song ID is required' });
    }

    await query('DELETE FROM songs WHERE id = ?', [id], env);
    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting song:', error);
    return json(500, { error: 'Failed to delete song' });
  }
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
