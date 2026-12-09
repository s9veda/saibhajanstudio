import { query } from '../turso.js';
import { createJsonResponse, createErrorResponse } from '../http.js';
import type { Env } from '../env.js';

export async function listImportMappings(req: Request, env: Env, type?: string): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (type === 'songs') {
      const mappings = await query('SELECT * FROM csv_song_mappings ORDER BY csv_song_name ASC', [], env);
      return createJsonResponse(mappings || []);
    } else if (type === 'pitches') {
      const mappings = await query('SELECT * FROM csv_pitch_mappings ORDER BY original_format ASC', [], env);
      return createJsonResponse(mappings || []);
    } else {
      return createErrorResponse('Invalid mapping type', 400);
    }
  } catch (error) {
    console.error(`Error fetching ${type} mappings:`, error);
    return createErrorResponse(`Failed to fetch ${type} mappings`, 500);
  }
}

export async function getImportMapping(req: Request, env: Env, type?: string, id?: string): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Mapping ID is required', 400);
    }

    let result;
    if (type === 'songs') {
      result = await query('SELECT * FROM csv_song_mappings WHERE csv_song_name = ?', [id], env);
    } else if (type === 'pitches') {
      result = await query('SELECT * FROM csv_pitch_mappings WHERE original_format = ?', [id], env);
    } else {
      return createErrorResponse('Invalid mapping type', 400);
    }

    if (!result || result.length === 0) {
      return createErrorResponse('Mapping not found', 404);
    }

    return createJsonResponse(result[0]);
  } catch (error) {
    console.error(`Error fetching ${type} mapping:`, error);
    return createErrorResponse(`Failed to fetch ${type} mapping`, 500);
  }
}

export async function createImportMapping(req: Request, env: Env, type?: string): Promise<Response> {
  if (req.method !== 'POST') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const body = await req.json();

    if (type === 'songs') {
      const { csv_song_name, db_song_id, db_song_name } = body;

      if (!csv_song_name || !db_song_id || !db_song_name) {
        return createErrorResponse('Missing required fields', 400);
      }

      const now = new Date().toISOString();

      await query(
        `INSERT INTO csv_song_mappings (csv_song_name, db_song_id, db_song_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [csv_song_name, db_song_id, db_song_name, now, now],
        env
      );

      return createJsonResponse({ message: 'Song mapping saved successfully' }, 201);
    } else if (type === 'pitches') {
      const { original_format, normalized_format } = body;

      if (!original_format || !normalized_format) {
        return createErrorResponse('Missing required fields', 400);
      }

      const now = new Date().toISOString();

      await query(
        `INSERT INTO csv_pitch_mappings (original_format, normalized_format, created_at, updated_at)
         VALUES (?, ?, ?, ?)`,
        [original_format, normalized_format, now, now],
        env
      );

      return createJsonResponse({ message: 'Pitch mapping saved successfully' }, 201);
    } else {
      return createErrorResponse('Invalid mapping type', 400);
    }
  } catch (error) {
    console.error(`Error creating ${type} mapping:`, error);
    return createErrorResponse(`Failed to create ${type} mapping`, 500);
  }
}

export async function deleteImportMapping(req: Request, env: Env, type?: string, id?: string): Promise<Response> {
  if (req.method !== 'DELETE') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Mapping ID is required', 400);
    }

    if (type === 'songs') {
      await query('DELETE FROM csv_song_mappings WHERE id = ?', [id], env);
    } else if (type === 'pitches') {
      await query('DELETE FROM csv_pitch_mappings WHERE id = ?', [id], env);
    } else {
      return createErrorResponse('Invalid mapping type', 400);
    }

    return createJsonResponse({ message: 'Mapping deleted successfully' });
  } catch (error) {
    console.error(`Error deleting ${type} mapping:`, error);
    return createErrorResponse(`Failed to delete ${type} mapping`, 500);
  }
}
