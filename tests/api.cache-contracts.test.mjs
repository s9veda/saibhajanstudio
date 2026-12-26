import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const databaseCalls = [];
globalThis.__mockCacheQuery = async (sql, params = [], env) => {
  databaseCalls.push({ sql, params, env });
  if (sql.includes('FROM songs')) {
    return [{
      id: 'song-1',
      name: 'Sai Bhajan',
      deity: 'Sai',
      language: 'Sanskrit',
      lyrics: 'Om Sai Ram',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    }];
  }
  if (sql.includes('FROM song_sessions')) {
    return [
      { id: 'session-1', name: 'Thursday Bhajan', date: '2024-01-18' },
      { id: 'session-2', name: 'Sunday Bhajan', date: '2024-01-21' },
    ];
  }
  if (sql.includes('FROM song_session_items')) {
    return [
      { id: 'item-1', session_id: 'session-1', song_id: 'song-1', sequence_order: 0 },
      { id: 'item-2', session_id: 'session-2', song_id: 'song-2', sequence_order: 0 },
    ];
  }
  if (sql.includes('FROM song_singer_pitches')) {
    return [{
      id: 'pitch-1',
      song_id: 'song-1',
      singer_id: 'singer-1',
      song_name: 'Sai Bhajan',
      pitch: 'C4',
    }];
  }
  return [];
};

const tursoMockUrl = `data:text/javascript,${encodeURIComponent(
  'export async function query(...args) { return globalThis.__mockCacheQuery(...args); }'
  + 'export async function transaction(statements, env) { for (const { sql, params } of statements) await globalThis.__mockCacheQuery(sql, params, env); }',
)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('/turso') || specifier.endsWith('/turso.js') || specifier.endsWith('/turso.ts')) {
      return { url: tursoMockUrl, shortCircuit: true };
    }
    if (context.parentURL?.startsWith('file:') && specifier.startsWith('.')) {
      const target = fileURLToPath(new URL(specifier, context.parentURL));
      if (!/\.[a-z]+$/i.test(target) && existsSync(`${target}.ts`)) {
        return { url: pathToFileURL(`${target}.ts`).href, shortCircuit: true };
      }
      if (target.endsWith('.js') && existsSync(`${target.slice(0, -3)}.ts`)) {
        return { url: pathToFileURL(`${target.slice(0, -3)}.ts`).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.ts')) {
      const source = readFileSync(fileURLToPath(url), 'utf8');
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      return { format: 'module', source: outputText, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { default: apiWorker } = await import('../src/api/index.ts');
const env = { TURSO_DATABASE_URL: 'libsql://test.invalid', TURSO_AUTH_TOKEN: 'test-token' };

test('API returns ETag + Cache-Control headers and responds 304 on matching If-None-Match', async () => {
  const first = await apiWorker.fetch(
    new Request('https://api.test/songs', {
      method: 'GET',
      headers: { Origin: 'https://saibhajanstudio.s9veda.org' },
    }),
    env,
  );
  assert.equal(first.status, 200);
  const etag = first.headers.get('etag');
  assert.ok(etag, 'GET /songs should return an ETag header');
  assert.equal(first.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.equal(
    first.headers.get('access-control-expose-headers'),
    'ETag, Content-Range, Accept-Ranges, Content-Length, Content-Type',
  );

  const second = await apiWorker.fetch(
    new Request('https://api.test/songs', {
      method: 'GET',
      headers: {
        Origin: 'https://saibhajanstudio.s9veda.org',
        'If-None-Match': etag,
      },
    }),
    env,
  );
  assert.equal(second.status, 304);
  assert.equal(await second.text(), '');

  const weakMatch = await apiWorker.fetch(
    new Request('https://api.test/songs', {
      method: 'GET',
      headers: { 'If-None-Match': `W/${etag}` },
    }),
    env,
  );
  assert.equal(weakMatch.status, 304);

  const pitchesRes = await apiWorker.fetch(new Request('https://api.test/pitches', { method: 'GET' }), env);
  assert.equal(pitchesRes.status, 200);
  assert.equal(pitchesRes.headers.get('cache-control'), 'private, no-cache');
  assert.ok(pitchesRes.headers.get('etag'));

  const preflight = await apiWorker.fetch(
    new Request('https://api.test/songs', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://saibhajanstudio.s9veda.org',
        'Access-Control-Request-Method': 'GET',
      },
    }),
    env,
  );
  assert.equal(preflight.status, 204);
  assert.ok((preflight.headers.get('access-control-allow-headers') || '').includes('If-None-Match'));
  assert.equal(
    preflight.headers.get('access-control-expose-headers'),
    'ETag, Content-Range, Accept-Ranges, Content-Length, Content-Type',
  );
});

test('GET /sessions batches session item queries instead of N+1 per session', async () => {
  databaseCalls.length = 0;
  const response = await apiWorker.fetch(new Request('https://api.test/sessions', { method: 'GET' }), env);
  assert.equal(response.status, 200);
  const sessions = await response.json();
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].items.length, 1);
  assert.equal(sessions[0].items[0].songId, 'song-1');
  assert.equal(sessions[1].items.length, 1);
  assert.equal(sessions[1].items[0].songId, 'song-2');
  assert.equal(databaseCalls.length, 2, 'Expected 2 batched queries instead of 1 + N queries');
});
