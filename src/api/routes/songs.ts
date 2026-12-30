import type { Env } from '../env';
import { cachedQuery } from '../cache';
import { query } from '../turso';
import { convertSnakeToCamel, json, resolveRouteParam } from '../http';
import type { Song } from '../types';
import { fetchPublicUrl } from '../publicFetch';

type SongBody = Omit<Partial<Song>, 'raaga' | 'referenceGentsPitch' | 'referenceLadiesPitch'> & {
  raga?: string;
  refGents?: string;
  refLadies?: string;
};

export async function getSongs(_req: Request, env: Env) {
  try {
    const songs = await cachedQuery('SELECT * FROM songs ORDER BY name', [], env);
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

    const songs = await cachedQuery('SELECT * FROM songs WHERE id = ?', [id], env) as any[];

    if (songs.length === 0) {
      return json(404, { error: 'Song not found' });
    }

    return json(200, convertSnakeToCamel(songs[0]));
  } catch (error) {
    console.error('Error fetching song:', error);
    return json(500, { error: 'Failed to fetch song' });
  }
}

const REQUIRED_FIELDS = [
  ['name', 'Song name is required'],
  ['language', 'Language is required'],
  ['deity', 'Deity is required'],
  ['lyrics', 'Lyrics are required'],
] as const;

const isFilled = (value: unknown) => typeof value === 'string' && value.trim() !== '';

export async function createSong(req: Request, env: Env) {
  try {
    const body = await req.json() as SongBody;

    // Enforce required fields to match saisongs contract
    const missing = REQUIRED_FIELDS.find(([field]) => !isFilled(body[field]));
    if (missing) return json(400, { error: missing[1] });

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';
    const raaga = body.raga;
    const referenceGentsPitch = body.refGents;
    const referenceLadiesPitch = body.refLadies;

    await query(
      `INSERT INTO songs (id, name, deity, language, lyrics, created_at, updated_at, created_by, external_source_url, meaning, tempo, beat, raaga, level, song_tags, audio_link, video_link, golden_voice, reference_gents_pitch, reference_ladies_pitch)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.name!.trim(),
        body.deity!.trim(),
        body.language!.trim(),
        body.lyrics!.trim(),
        now,
        now,
        createdBy,
        body.externalSourceUrl || null,
        body.meaning || null,
        body.tempo || null,
        body.beat || null,
        raaga || null,
        body.level || null,
        body.songTags || null,
        body.audioLink || null,
        body.videoLink || null,
        body.goldenVoice || 0,
        referenceGentsPitch || null,
        referenceLadiesPitch || null,
      ],
      env
    );

    return json(201, {
      id,
      name: body.name!.trim(),
      deity: body.deity!.trim(),
      language: body.language!.trim(),
      lyrics: body.lyrics!.trim(),
      externalSourceUrl: body.externalSourceUrl || null,
      meaning: body.meaning || null,
      tempo: body.tempo || null,
      beat: body.beat || null,
      raaga: raaga || null,
      level: body.level || null,
      songTags: body.songTags || null,
      audioLink: body.audioLink || null,
      videoLink: body.videoLink || null,
      goldenVoice: body.goldenVoice || 0,
      referenceGentsPitch: referenceGentsPitch || null,
      referenceLadiesPitch: referenceLadiesPitch || null,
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
    const body = await req.json() as SongBody;
    const raaga = body.raga;
    const referenceGentsPitch = body.refGents;
    const referenceLadiesPitch = body.refLadies;

    if (!id) {
      return json(400, { error: 'Song ID is required' });
    }

    // Check if song exists
    const existing = await query('SELECT * FROM songs WHERE id = ?', [id], env) as any[];
    if (existing.length === 0) {
      return json(404, { error: 'Song not found' });
    }

    const blanked = REQUIRED_FIELDS.find(([field]) => body[field] !== undefined && !isFilled(body[field]));
    if (blanked) return json(400, { error: blanked[1] });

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
    if (raaga !== undefined) {
      updates.push('raaga = ?');
      values.push(raaga || null);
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
    if (referenceGentsPitch !== undefined) {
      updates.push('reference_gents_pitch = ?');
      values.push(referenceGentsPitch || null);
    }
    if (referenceLadiesPitch !== undefined) {
      updates.push('reference_ladies_pitch = ?');
      values.push(referenceLadiesPitch || null);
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

/** Merges a duplicate song into a target song (pitches and session items move, conflicts are dropped). */
export async function mergeSongs(req: Request, env: Env) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return json(400, { error: 'Invalid JSON request body' });
    }
    const rawTarget = body.targetSongId;
    const rawDuplicate = body.duplicateSongId;
    const targetSongId = typeof rawTarget === 'string' ? rawTarget.trim() : '';
    const duplicateSongId = typeof rawDuplicate === 'string' ? rawDuplicate.trim() : '';
    if (!targetSongId || !duplicateSongId) {
      return json(400, { error: 'targetSongId and duplicateSongId are required' });
    }
    if (targetSongId === duplicateSongId) {
      return json(400, { error: 'Target and duplicate must be different songs' });
    }

    const [targetRows, duplicateRows] = await Promise.all([
      query('SELECT id, name FROM songs WHERE id = ?', [targetSongId], env),
      query('SELECT id, name FROM songs WHERE id = ?', [duplicateSongId], env),
    ]);
    if (targetRows.length === 0) return json(404, { error: 'Target song not found' });
    if (duplicateRows.length === 0) return json(404, { error: 'Duplicate song not found' });

    const [targetPitches, duplicatePitches, sessionItemRows] = await Promise.all([
      query('SELECT id, singer_id FROM song_singer_pitches WHERE song_id = ?', [targetSongId], env),
      query('SELECT id, singer_id FROM song_singer_pitches WHERE song_id = ?', [duplicateSongId], env),
      query('SELECT COUNT(*) AS count FROM song_session_items WHERE song_id = ?', [duplicateSongId], env),
    ]);

    const targetSingerIds = new Set(targetPitches.map((row) => String(row.singer_id)));
    const statements: Array<{ sql: string; params: Array<string | number | null> }> = [];
    let transferredPitches = 0;
    let deletedDuplicatePitches = 0;
    for (const row of duplicatePitches) {
      const pitchId = String(row.id);
      const singerId = String(row.singer_id);
      if (targetSingerIds.has(singerId)) {
        statements.push({ sql: 'DELETE FROM song_singer_pitches WHERE id = ?', params: [pitchId] });
        deletedDuplicatePitches += 1;
      } else {
        statements.push({ sql: 'UPDATE song_singer_pitches SET song_id = ? WHERE id = ?', params: [targetSongId, pitchId] });
        targetSingerIds.add(singerId);
        transferredPitches += 1;
      }
    }
    const updatedSessionItems = Number(sessionItemRows[0]?.count ?? 0);
    if (updatedSessionItems > 0) {
      statements.push({ sql: 'UPDATE song_session_items SET song_id = ? WHERE song_id = ?', params: [targetSongId, duplicateSongId] });
    }
    statements.push({ sql: 'DELETE FROM songs WHERE id = ?', params: [duplicateSongId] });

    const { transaction } = await import('../turso');
    await transaction(statements, env);

    return json(200, {
      message: 'Songs merged successfully',
      targetSongId,
      duplicateSongId,
      transferredPitches,
      deletedDuplicatePitches,
      updatedSessionItems,
    });
  } catch (error) {
    console.error('Error merging songs:', error);
    return json(500, { error: 'Failed to merge songs' });
  }
}

/** Fetches an external song page and extracts reference gents/ladies pitch values. */
export async function extractPitches(req: Request): Promise<Response> {
  try {
    const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) return json(400, { error: 'URL is required' });
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return json(400, { error: 'Invalid URL' });
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return json(400, { error: 'URL must use http or https' });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const page = await fetchPublicUrl(parsed, { signal: controller.signal });
      if (!page) return json(400, { error: 'Blocked target URL.' });
      if (!page.ok) return json(200, { refGents: null, refLadies: null });
      const html = await page.text();
      const extract = (label: 'Gents' | 'Ladies'): string | null => {
        const pattern = new RegExp(
          `Reference ${label} Pitch</div><div[^>]*>\\s*(\\d+(?:\\.\\d+)?)\\s+(Pancham|Madhyam)\\s*/\\s*([A-G][#b]?)`,
          'i',
        );
        const match = html.match(pattern);
        if (!match) return null;
        const [, number, type, westernNote] = match;
        return type.toLowerCase() === 'madhyam' ? `${number} Madhyam` : westernNote;
      };
      return json(200, { refGents: extract('Gents'), refLadies: extract('Ladies') });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.error('Error extracting reference pitches:', error);
    return json(500, { error: 'Failed to extract reference pitches' });
  }
}

export async function deleteSong(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveRouteParam(req, 'songs', 1, routeId);

    if (!id) {
      return json(400, { error: 'Song ID is required' });
    }

    // Explicit, so no orphaned pitches remain if the database does not enforce foreign keys.
    const { transaction } = await import('../turso');
    await transaction([
      { sql: 'DELETE FROM song_singer_pitches WHERE song_id = ?', params: [id] },
      { sql: 'DELETE FROM songs WHERE id = ?', params: [id] },
    ], env);
    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting song:', error);
    return json(500, { error: 'Failed to delete song' });
  }
}
