import { json } from '../http.js';
import type { Env } from '../env.js';
import type { Singer } from '../types.js';

interface SaiCommonsUser {
  id: string;
  email: string | null;
  name: string;
  gender: string | null;
  associated_centers: number[];
  is_admin: boolean;
  editor_for: number[];
  role: 'admin' | 'editor' | 'viewer';
}

function convertSaiCommonsUserToSinger(user: SaiCommonsUser): Singer {
  return {
    id: user.id,
    name: user.name,
    gender: (user.gender || undefined) as any,
    email: user.email || undefined,
    centerIds: user.associated_centers || [],
    createdAt: new Date().toISOString(), // saicommons doesn't return timestamps
    updatedAt: new Date().toISOString(),
    createdBy: user.id,
    updatedBy: undefined,
  };
}

async function fetchFromSaiCommons(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: any,
  env?: Env
): Promise<any> {
  const baseUrl = env?.SAICOMMONS_API_URL || 'https://saicommons-api.s9veda.org';
  const apiKey = env?.SAICOMMONS_API_KEY;

  if (!apiKey) {
    throw new Error('SAICOMMONS_API_KEY is not set');
  }

  const url = `${baseUrl}${path}`;
  const headers: Record<string, string> = {
    'x-api-key': apiKey,
    'content-type': 'application/json',
  };

  const response = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`SaiCommons API error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

export async function listSingers(_req: Request, env: Env): Promise<Response> {
  try {
    const users = await fetchFromSaiCommons('/api/users', 'GET', undefined, env);
    const singers: Singer[] = users.map((user: SaiCommonsUser) => convertSaiCommonsUserToSinger(user));
    return json(200, singers);
  } catch (error) {
    console.error('Error fetching singers:', error);
    return json(500, { error: 'Failed to fetch singers' });
  }
}

export async function getSinger(req: Request, env: Env, id?: string): Promise<Response> {
  try {
    if (!id) {
      return json(400, { error: 'Singer ID is required' });
    }

    const user = await fetchFromSaiCommons(`/api/users/${id}`, 'GET', undefined, env);
    const singer = convertSaiCommonsUserToSinger(user);
    return json(200, singer);
  } catch (error) {
    console.error('Error fetching singer:', error);
    return json(500, { error: 'Failed to fetch singer' });
  }
}

export async function createSinger(req: Request, env: Env): Promise<Response> {
  try {
    const body = await req.json() as Partial<Singer>;

    if (!body.name || !body.name.trim()) {
      return json(400, { error: 'Singer name is required' });
    }

    if (body.gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(body.gender)) {
      return json(400, { error: 'Gender must be one of: Male, Female, Boy, Girl, Other' });
    }

    if (!body.centerIds || body.centerIds.length === 0) {
      return json(400, { error: 'At least one center must be selected' });
    }

    const userInput = {
      name: body.name.trim(),
      email: body.email || null,
      gender: body.gender || null,
      is_admin: false,
      associated_centers: body.centerIds,
      editor_for: [],
    };

    const newUser = await fetchFromSaiCommons('/api/users', 'POST', userInput, env);
    const singer = convertSaiCommonsUserToSinger(newUser);
    return json(201, singer);
  } catch (error) {
    console.error('Error creating singer:', error);
    return json(500, { error: 'Failed to create singer' });
  }
}

export async function updateSinger(req: Request, env: Env, id?: string): Promise<Response> {
  try {
    if (!id) {
      return json(400, { error: 'Singer ID is required' });
    }

    const body = await req.json() as Partial<Singer>;

    if (body.gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(body.gender)) {
      return json(400, { error: 'Gender must be one of: Male, Female, Boy, Girl, Other' });
    }

    // Check if any updates provided
    if (!body.name && body.gender === undefined && body.email === undefined && !body.centerIds) {
      return json(400, { error: 'No fields to update' });
    }

    const userInput: any = {};
    if (body.name) userInput.name = body.name.trim();
    if (body.email !== undefined) userInput.email = body.email || null;
    if (body.gender !== undefined) userInput.gender = body.gender || null;
    if (body.centerIds) userInput.associated_centers = body.centerIds;

    const updatedUser = await fetchFromSaiCommons(`/api/users/${id}`, 'PUT', userInput, env);
    const singer = convertSaiCommonsUserToSinger(updatedUser);
    return json(200, singer);
  } catch (error) {
    console.error('Error updating singer:', error);
    return json(500, { error: 'Failed to update singer' });
  }
}

export async function deleteSinger(req: Request, env: Env, id?: string): Promise<Response> {
  try {
    if (!id) {
      return json(400, { error: 'Singer ID is required' });
    }

    // Check if singer has associated pitches
    const { query } = await import('../turso.js');
    const pitches = await query(
      'SELECT COUNT(*) as count FROM song_singer_pitches WHERE singer_id = ?',
      [id],
      env
    );

    const pitchCount = Number((pitches as any[])[0]?.count ?? 0);
    if (pitchCount > 0) {
      return json(400, {
        error: 'Cannot delete singer',
        message: `This singer has ${pitchCount} pitch(es) and cannot be deleted. Please remove all pitch associations first.`,
      });
    }

    await fetchFromSaiCommons(`/api/users/${id}`, 'DELETE', undefined, env);
    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting singer:', error);
    return json(500, { error: 'Failed to delete singer' });
  }
}
