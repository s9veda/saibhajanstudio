import type { Env } from '../env.js';
import { equalSecret, json } from '../http.js';

/**
 * Called by Sai Commons before it permanently deletes a user. Removes their pitches, their singer links
 * on presentation items, and their ID or email in audit columns. Safe to repeat.
 */
export async function cleanUpAccount(req: Request, env: Env): Promise<Response> {
  if (!env.ACCOUNT_CLEANUP_SECRET) return json(503, { error: 'Account cleanup is not configured' });
  if (!(await equalSecret(req.headers.get('x-account-cleanup-secret'), env.ACCOUNT_CLEANUP_SECRET))) {
    return json(401, { error: 'Unauthorized' });
  }
  const body = (await req.json().catch(() => null)) as { user_id?: unknown; email?: unknown } | null;
  const userId = typeof body?.user_id === 'string' ? body.user_id.trim() : '';
  if (!userId) return json(400, { error: 'user_id is required' });
  const identities = [userId, ...(typeof body?.email === 'string' && body.email ? [body.email] : [])];
  const placeholders = identities.map(() => '?').join(',');
  const auditTables = ['songs', 'song_singer_pitches', 'song_sessions', 'presentation_templates'];
  const { transaction } = await import('../turso.js');
  await transaction([
    { sql: 'DELETE FROM song_singer_pitches WHERE singer_id = ?', params: [userId] },
    { sql: 'UPDATE song_session_items SET singer_id = NULL WHERE singer_id = ?', params: [userId] },
    ...auditTables.flatMap((table) => ['created_by', 'updated_by'].map((column) => ({
      sql: `UPDATE ${table} SET ${column} = NULL WHERE ${column} IN (${placeholders})`,
      params: identities,
    }))),
  ], env);
  return json(200, { ok: true });
}
