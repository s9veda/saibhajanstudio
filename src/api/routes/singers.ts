import { query } from '../turso.js';
import { createJsonResponse, createErrorResponse } from '../http.js';
import type { Env } from '../env.js';

export async function listSingers(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const singers = await query('SELECT * FROM singers ORDER BY name ASC', [], env);
    return createJsonResponse(singers || []);
  } catch (error) {
    console.error('Error fetching singers:', error);
    return createErrorResponse('Failed to fetch singers', 500);
  }
}

export async function getSinger(req: Request, env: Env, id?: string): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Singer ID is required', 400);
    }

    const result = await query('SELECT * FROM singers WHERE id = ?', [id], env);

    if (!result || result.length === 0) {
      return createErrorResponse('Singer not found', 404);
    }

    return createJsonResponse(result[0]);
  } catch (error) {
    console.error('Error fetching singer:', error);
    return createErrorResponse('Failed to fetch singer', 500);
  }
}

export async function createSinger(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const body = await req.json();
    const { name, gender, email } = body;

    if (!name || !name.trim()) {
      return createErrorResponse('Singer name is required', 400);
    }

    if (gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(gender)) {
      return createErrorResponse(
        'Gender must be one of: Male, Female, Boy, Girl, Other',
        400
      );
    }

    // Check for duplicate singer (case-insensitive)
    const existing = await query(
      'SELECT * FROM singers WHERE LOWER(name) = LOWER(?)',
      [name.trim()],
      env
    );

    if (existing && existing.length > 0) {
      return createJsonResponse(
        {
          error: `Singer "${name}" already exists`,
          existingSingerId: existing[0].id
        },
        409
      );
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    await query(
      `INSERT INTO singers (id, name, gender, email, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name.trim(), gender || null, email || null, now, now],
      env
    );

    const result = await query('SELECT * FROM singers WHERE id = ?', [id], env);
    return createJsonResponse(result[0], 201);
  } catch (error) {
    console.error('Error creating singer:', error);
    return createErrorResponse('Failed to create singer', 500);
  }
}

export async function updateSinger(req: Request, env: Env, id?: string): Promise<Response> {
  if (req.method !== 'PUT') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Singer ID is required', 400);
    }

    const body = await req.json();
    const { name, gender, email } = body;

    if (gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(gender)) {
      return createErrorResponse(
        'Gender must be one of: Male, Female, Boy, Girl, Other',
        400
      );
    }

    // Check if singer exists
    const existing = await query('SELECT * FROM singers WHERE id = ?', [id], env);
    if (!existing || existing.length === 0) {
      return createErrorResponse('Singer not found', 404);
    }

    const now = new Date().toISOString();
    const updates: string[] = [];
    const params: string[] = [];

    if (name) {
      updates.push('name = ?');
      params.push(name.trim());
    }

    if (gender) {
      updates.push('gender = ?');
      params.push(gender);
    }

    if (email) {
      updates.push('email = ?');
      params.push(email);
    }

    if (updates.length === 0) {
      return createErrorResponse('No updates provided', 400);
    }

    updates.push('updated_at = ?');
    params.push(now);
    params.push(id);

    await query(`UPDATE singers SET ${updates.join(', ')} WHERE id = ?`, params, env);

    const result = await query('SELECT * FROM singers WHERE id = ?', [id], env);
    return createJsonResponse(result[0]);
  } catch (error) {
    console.error('Error updating singer:', error);
    return createErrorResponse('Failed to update singer', 500);
  }
}

export async function deleteSinger(req: Request, env: Env, id?: string): Promise<Response> {
  if (req.method !== 'DELETE') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Singer ID is required', 400);
    }

    // Check if singer exists
    const existing = await query('SELECT * FROM singers WHERE id = ?', [id], env);
    if (!existing || existing.length === 0) {
      return createErrorResponse('Singer not found', 404);
    }

    // Check if singer has associated pitches
    const pitches = await query(
      'SELECT COUNT(*) as count FROM song_singer_pitches WHERE singer_id = ?',
      [id],
      env
    );

    const pitchCount = Number(pitches[0]?.count ?? 0);
    if (pitchCount > 0) {
      return createJsonResponse(
        {
          error: 'Cannot delete singer',
          message: `This singer has ${pitchCount} pitch(es) and cannot be deleted. Please remove all pitch associations first.`
        },
        400
      );
    }

    await query('DELETE FROM singers WHERE id = ?', [id], env);

    return createJsonResponse({ message: 'Singer deleted successfully' });
  } catch (error) {
    console.error('Error deleting singer:', error);
    return createErrorResponse('Failed to delete singer', 500);
  }
}
