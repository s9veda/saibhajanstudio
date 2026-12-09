/**
 * Contract tests invoke the real TypeScript route handlers with only the external
 * Turso and SaiCommons boundaries mocked. This keeps validation and response
 * casing assertions coupled to the API implementation instead of test copies.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const databaseCalls = [];
globalThis.__mockQuery = async (sql, params = [], env) => {
  databaseCalls.push({ sql, params, env });
  if (sql.includes('FROM songs')) return [{
    id: 'song-1', name: 'Hari Song', deity: 'Krishna', language: 'Tamil', lyrics: 'Hare Krishna',
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
    created_by: 'admin', updated_by: 'editor',
  }];
  if (sql.includes('FROM song_sessions')) return [{
    id: 'session-1', name: 'Morning', date: '2024-01-15',
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
    created_by: 'admin', updated_by: 'editor',
  }];
  if (sql.includes('FROM presentation_templates')) return [{
    id: 'template-1', name: 'Simple', template_json: 'vertical', is_default: 0,
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
    created_by: 'admin', updated_by: 'editor',
  }];
  if (sql.includes('FROM song_singer_pitches')) return [{
    id: 'pitch-1', song_id: 'song-1', singer_id: 'singer-1', pitch: 'C4',
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
    created_by: 'admin', updated_by: 'editor',
  }];
  return [];
};

const tursoMockUrl = `data:text/javascript,${encodeURIComponent(
  'export async function query(...args) { return globalThis.__mockQuery(...args); }'
)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier === '../turso' || specifier === '../turso.js') && context.parentURL?.includes('/src/api/routes/')) {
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
    if (url.endsWith('.ts')) {
      const source = readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        source: ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const [{ createSong, getSongs }, { createSession }, { createTemplate, getTemplates }, { createPitch }, { listSingers, createSinger }] = await Promise.all([
  import('../src/api/routes/songs.ts'),
  import('../src/api/routes/sessions.ts'),
  import('../src/api/routes/templates.ts'),
  import('../src/api/routes/pitches.ts'),
  import('../src/api/routes/singers.ts'),
]);
const env = { TURSO_DATABASE_URL: 'libsql://test.invalid', TURSO_AUTH_TOKEN: 'test-token' };
const request = (method, path, body) => new Request(`https://api.test${path}`, {
  method,
  headers: { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const json = response => response.json();
const hasNoSnakeCaseFields = value => {
  for (const key of Object.keys(value)) assert(!key.includes('_'), `unexpected snake_case field: ${key}`);
};

test('real songs routes enforce required fields and emit camelCase DB rows', async t => {
  await t.test('rejects each missing required song field', async () => {
    const valid = { name: 'Song', language: 'Tamil', deity: 'Krishna', lyrics: 'Lyrics' };
    for (const field of Object.keys(valid)) {
      const body = { ...valid };
      delete body[field];
      assert.equal((await createSong(request('POST', '/songs', body), env)).status, 400, `${field} is required`);
    }
  });
  await t.test('creates complete songs with camelCase tracking fields', async () => {
    databaseCalls.length = 0;
    const response = await createSong(request('POST', '/songs', {
      name: 'Hari Song', language: 'Tamil', deity: 'Krishna', lyrics: 'Hare Krishna',
    }), env);
    assert.equal(response.status, 201);
    const song = await json(response);
    assert.equal(song.createdBy, 'system');
    assert.equal(song.updatedBy, null);
    assert(song.createdAt);
    assert(song.updatedAt);
    hasNoSnakeCaseFields(song);
    assert(databaseCalls.some(call => call.sql.startsWith('INSERT INTO songs')));
  });
  await t.test('maps snake_case database rows to camelCase responses', async () => {
    databaseCalls.length = 0;
    const response = await getSongs(request('GET', '/songs'), env);
    assert.equal(response.status, 200);
    const [song] = await json(response);
    assert.equal(song.createdAt, '2024-01-01T00:00:00Z');
    assert.equal(song.updatedBy, 'editor');
    assert.equal(song.deity, 'Krishna');
    hasNoSnakeCaseFields(song);
  });
});

test('real sessions and templates routes enforce required fields and camelCase responses', async t => {
  await t.test('session date is required', async () => {
    assert.equal((await createSession(request('POST', '/sessions', { name: 'Morning' }), env)).status, 400);
    const response = await createSession(request('POST', '/sessions', { name: 'Morning', date: '2024-01-15' }), env);
    assert.equal(response.status, 201);
    const session = await json(response);
    assert.equal(session.date, '2024-01-15');
    assert.equal(session.createdBy, 'system');
    hasNoSnakeCaseFields(session);
  });
  await t.test('template layout is required and DB rows are camelCase', async () => {
    assert.equal((await createTemplate(request('POST', '/templates', { name: 'Simple' }), env)).status, 400);
    const response = await getTemplates(request('GET', '/templates'), env);
    assert.equal(response.status, 200);
    const [template] = await json(response);
    assert.equal(template.layout, 'vertical');
    assert.equal(template.isDefault, 0);
    assert.equal(template.createdAt, '2024-01-01T00:00:00Z');
    hasNoSnakeCaseFields(template);
  });
});

test('real pitches route requires camelCase IDs and validates musical notation', async t => {
  for (const body of [
    { songId: 'song-1', pitch: 'C4' },
    { singerId: 'singer-1', pitch: 'C4' },
    { songId: 'song-1', singerId: 'singer-1', pitch: 'H4' },
    { songId: 'song-1', singerId: 'singer-1', pitch: 'C#' },
  ]) assert.equal((await createPitch(request('POST', '/pitches', body), env)).status, 400);

  for (const pitch of ['C4', 'D#4', 'Bb3']) {
    const response = await createPitch(request('POST', '/pitches', {
      songId: 'song-1', singerId: 'singer-1', pitch,
    }), env);
    assert.equal(response.status, 201);
    const result = await json(response);
    assert.equal(result.pitch, pitch);
    assert.equal(result.songId, 'song-1');
    assert.equal(result.singerId, 'singer-1');
    assert.equal(result.createdBy, 'system');
    hasNoSnakeCaseFields(result);
  }
});

test('real singers routes call SaiCommons and map its response to centerIds', async t => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    const user = {
      id: 'singer-1', name: 'Singer One', email: 'singer@example.test', gender: 'Female',
      associated_centers: [4, 9], is_admin: false, editor_for: [], role: 'viewer',
    };
    return Response.json(options.method === 'POST' ? { ...user, ...JSON.parse(options.body) } : [user]);
  };
  try {
    const singerEnv = { ...env, SAICOMMONS_API_URL: 'https://saicommons.test', SAICOMMONS_API_KEY: 'test-key' };
    await t.test('list reads SaiCommons users rather than a local table', async () => {
      const response = await listSingers(request('GET', '/singers'), singerEnv);
      assert.equal(response.status, 200);
      const [singer] = await json(response);
      assert.deepEqual(singer.centerIds, [4, 9]);
      assert(singer.createdAt);
      assert.equal(calls.at(-1).url, 'https://saicommons.test/api/users');
      assert.equal(calls.at(-1).options.headers['x-api-key'], 'test-key');
      hasNoSnakeCaseFields(singer);
    });
    await t.test('create sends centerIds as SaiCommons associated_centers', async () => {
      const response = await createSinger(request('POST', '/singers', {
        name: 'New Singer', centerIds: [2, 8],
      }), singerEnv);
      assert.equal(response.status, 201);
      assert.deepEqual(JSON.parse(calls.at(-1).options.body).associated_centers, [2, 8]);
      const singer = await json(response);
      assert.deepEqual(singer.centerIds, [2, 8]);
      hasNoSnakeCaseFields(singer);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
