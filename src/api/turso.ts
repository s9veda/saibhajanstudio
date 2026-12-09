import { createClient } from '@libsql/client';
import type { Env } from './env';

let dbClient: ReturnType<typeof createClient> | null = null;

export function getTursoClient(env: Env) {
  if (!dbClient) {
    dbClient = createClient({
      url: env.TURSO_DATABASE_URL,
      authToken: env.TURSO_AUTH_TOKEN,
    });
  }
  return dbClient;
}

export async function query(sql: string, params?: (string | number | null)[], env?: Env) {
  if (!env) throw new Error('Env not provided');
  const client = getTursoClient(env);
  const result = await client.execute({
    sql,
    args: (params || []) as (string | number | boolean | null)[],
  });
  return result.rows;
}
