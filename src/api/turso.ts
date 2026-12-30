import { invalidate } from './cache';
import type { Env } from './env';

export type SqlParam = string | number | boolean | bigint | null | undefined;
export type SqlRow = Record<string, string | number | null>;

type HranaArg =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string };

interface HranaCol {
  name?: string | null;
  decltype?: string | null;
}

interface HranaCell {
  type: 'null' | 'integer' | 'float' | 'text' | 'blob';
  value?: string | number;
  base64?: string;
}

interface HranaPipelineResponse {
  results?: Array<
    | {
        type: 'ok';
        response?: {
          type?: string;
          result?: {
            cols?: HranaCol[];
            rows?: HranaCell[][];
            affected_row_count?: number;
            last_insert_rowid?: string | null;
          };
        };
      }
    | {
        type: 'error';
        error?: { message?: string; code?: string };
      }
  >;
}

export function resolveTursoHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('TURSO_DATABASE_URL is empty');
  if (trimmed.startsWith('libsql://')) return `https://${trimmed.slice('libsql://'.length)}`;
  if (trimmed.startsWith('wss://')) return `https://${trimmed.slice('wss://'.length)}`;
  if (trimmed.startsWith('ws://')) return `http://${trimmed.slice('ws://'.length)}`;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  throw new Error(`Unsupported TURSO_DATABASE_URL scheme: ${trimmed}`);
}

export function encodeHranaArg(param: SqlParam): HranaArg {
  if (param === null || param === undefined) {
    return { type: 'null' };
  }
  if (typeof param === 'boolean') {
    return { type: 'integer', value: param ? '1' : '0' };
  }
  if (typeof param === 'bigint') {
    return { type: 'integer', value: param.toString() };
  }
  if (typeof param === 'number') {
    if (!Number.isFinite(param)) {
      throw new RangeError('Only finite numbers can be passed as SQL parameters');
    }
    if (Number.isInteger(param) && Number.isSafeInteger(param)) {
      return { type: 'integer', value: String(param) };
    }
    return { type: 'float', value: param };
  }
  return { type: 'text', value: String(param) };
}

function decodeHranaCell(cell: HranaCell): string | number | null {
  switch (cell.type) {
    case 'null':
      return null;
    case 'integer': {
      const raw = String(cell.value ?? '0');
      const parsed = Number(raw);
      return Number.isSafeInteger(parsed) ? parsed : raw;
    }
    case 'float':
      return typeof cell.value === 'number' ? cell.value : Number(cell.value ?? 0);
    case 'text':
      return String(cell.value ?? '');
    case 'blob':
      return cell.base64 ?? null;
    default:
      return null;
  }
}

/** Runs one statement; anything but a SELECT drops what was cached. */
export async function query(sql: string, params?: SqlParam[], env?: Env): Promise<SqlRow[]> {
  if (/^\s*SELECT\b/i.test(sql)) return execute(sql, params, env);
  // Also after a failure: the write may have reached the database.
  try {
    return await execute(sql, params, env);
  } finally {
    await invalidate(env?.TURSO_DATABASE_URL ?? '');
  }
}

export async function transaction(
  statements: Array<{ sql: string; params?: SqlParam[] }>,
  env?: Env,
): Promise<void> {
  try {
    await commit(statements, env);
  } finally {
    await invalidate(env?.TURSO_DATABASE_URL ?? '');
  }
}

/**
 * Executes a parameterized SQL statement directly over Turso's Hrana v2 HTTP pipeline.
 * Avoids `@libsql/client@0.6.x`'s deprecated `/v1/jobs` schema-migration probe, which
 * fails with HTTP 400 on standard Turso databases and adds an extra roundtrip per query.
 */
async function execute(sql: string, params?: SqlParam[], env?: Env): Promise<SqlRow[]> {
  if (!env) throw new Error('Env not provided');
  if (!env.TURSO_DATABASE_URL) throw new Error('TURSO_DATABASE_URL is not configured');

  const baseUrl = resolveTursoHttpUrl(env.TURSO_DATABASE_URL);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (env.TURSO_AUTH_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${env.TURSO_AUTH_TOKEN.trim()}`;
  }

  const response = await fetch(`${baseUrl}/v2/pipeline`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      requests: [
        {
          type: 'execute',
          stmt: {
            sql,
            args: (params || []).map(encodeHranaArg),
            want_rows: true,
          },
        },
        { type: 'close' },
      ],
    }),
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).trim();
    throw new Error(`Turso HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }

  const payload = (await response.json()) as HranaPipelineResponse;
  const first = payload.results?.[0];
  if (!first) {
    return [];
  }
  if (first.type === 'error') {
    throw new Error(first.error?.message || 'Turso SQL execution error');
  }

  const stmtResult = first.response?.result;
  const cols = stmtResult?.cols || [];
  const rawRows = stmtResult?.rows || [];

  return rawRows.map((cells) => {
    const row: SqlRow = {};
    for (let i = 0; i < cells.length; i += 1) {
      const colName = cols[i]?.name ?? String(i);
      if (!(colName in row)) {
        row[colName] = decodeHranaCell(cells[i]);
      }
    }
    return row;
  });
}

/**
 * Executes multiple parameterized statements atomically using Turso's Hrana v2 batch API.
 * Each step runs only if the previous step succeeded, with a ROLLBACK if COMMIT fails.
 */
async function commit(
  statements: Array<{ sql: string; params?: SqlParam[] }>,
  env?: Env,
): Promise<void> {
  if (!env) throw new Error('Env not provided');
  if (!env.TURSO_DATABASE_URL) throw new Error('TURSO_DATABASE_URL is not configured');
  if (statements.length === 0) return;

  const baseUrl = resolveTursoHttpUrl(env.TURSO_DATABASE_URL);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (env.TURSO_AUTH_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${env.TURSO_AUTH_TOKEN.trim()}`;
  }

  const steps: Array<Record<string, unknown>> = [{ stmt: { sql: 'BEGIN' } }];
  statements.forEach((statement, index) => {
    steps.push({
      condition: { type: 'ok', step: index },
      stmt: {
        sql: statement.sql,
        args: (statement.params || []).map(encodeHranaArg),
      },
    });
  });
  const commitIndex = steps.length;
  steps.push({ condition: { type: 'ok', step: commitIndex - 1 }, stmt: { sql: 'COMMIT' } });
  steps.push({ condition: { type: 'not', cond: { type: 'ok', step: commitIndex } }, stmt: { sql: 'ROLLBACK' } });

  const response = await fetch(`${baseUrl}/v2/pipeline`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      requests: [
        { type: 'batch', batch: { steps } },
        { type: 'close' },
      ],
    }),
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).trim();
    throw new Error(`Turso HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }

  const payload = (await response.json()) as {
    results?: Array<{
      type?: string;
      response?: { result?: { step_results?: unknown[]; step_errors?: Array<{ message?: string } | null> } };
    }>;
  };
  const first = payload.results?.[0];
  const stepResults = first?.response?.result?.step_results;
  const stepErrors = first?.response?.result?.step_errors;
  if (first?.type !== 'ok' || !stepResults?.[commitIndex] || stepErrors?.[commitIndex]) {
    const error = stepErrors?.find((item) => item);
    throw new Error(error?.message || 'Turso transaction failed');
  }
}
