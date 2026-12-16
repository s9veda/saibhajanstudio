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
    id: 'session-1', name: 'Morning',
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
    created_by: 'admin', updated_by: 'editor',
  }];
  if (sql.includes('FROM presentation_templates')) {
    if (params[0] === 'missing') return [];
    return [{
      id: params[0] || 'template-1', name: 'Simple', description: 'Base', template_json: 'vertical', is_default: 0,
      created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
      created_by: 'admin', updated_by: 'editor',
    }];
  }
  if (sql.includes('FROM song_singer_pitches')) return [{
    id: 'pitch-1', song_id: 'song-1', singer_id: 'singer-1', song_name: 'Hari Song', pitch: 'C4',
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

const [{ createSong, getSongs }, { createSession }, { createTemplate, getTemplates, updateTemplate, deleteTemplate, setDefaultTemplate, duplicateTemplate }, { createPitch, getPitches }, { listSingers, getSinger, createSinger, updateSinger }, workerModule] = await Promise.all([
  import('../src/api/routes/songs.ts'),
  import('../src/api/routes/sessions.ts'),
  import('../src/api/routes/templates.ts'),
  import('../src/api/routes/pitches.ts'),
  import('../src/api/routes/singers.ts'),
  import('../src/api/index.ts'),
]);
const apiWorker = workerModule.default;
const env = { TURSO_DATABASE_URL: 'libsql://test.invalid', TURSO_AUTH_TOKEN: 'test-token' };
const request = (method, path, body, headers = {}) => new Request(`https://api.test${path}`, {
  method,
  headers: { 'content-type': 'application/json', ...headers },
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
  await t.test('session name is required', async () => {
    assert.equal((await createSession(request('POST', '/sessions', {}), env)).status, 400);
    const response = await createSession(request('POST', '/sessions', { name: 'Morning' }), env);
    assert.equal(response.status, 201);
    const session = await json(response);
    assert.equal(session.name, 'Morning');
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
  await t.test('updates, duplicates, sets default, and deletes templates cleanly', async () => {
    databaseCalls.length = 0;
    const missingUpdate = await updateTemplate(request('PUT', '/templates/missing', { name: 'X' }), env, 'missing');
    assert.equal(missingUpdate.status, 404);

    const updated = await updateTemplate(
      request('PUT', '/templates/template-1', { name: 'Updated', layout: '{"slides":[]}', isDefault: true, updatedBy: 'editor@test' }),
      env,
      'template-1',
    );
    assert.equal(updated.status, 200);
    assert(databaseCalls.some((c) => c.sql.includes('UPDATE presentation_templates SET is_default = 0 WHERE id != ?')));
    assert(databaseCalls.some((c) => c.sql.includes('UPDATE presentation_templates SET name = ?')));

    databaseCalls.length = 0;
    const setDef = await setDefaultTemplate(
      request('POST', '/templates/template-1/set-default', { updatedBy: 'admin@test' }),
      env,
      'template-1',
    );
    assert.equal(setDef.status, 200);
    const setDefJson = await json(setDef);
    assert.equal(setDefJson.template.id, 'template-1');
    assert(databaseCalls.some((c) => c.sql.includes('SET is_default = 1')));

    databaseCalls.length = 0;
    assert.equal((await duplicateTemplate(request('POST', '/templates/template-1/duplicate', { name: ' ' }), env, 'template-1')).status, 400);
    const dup = await duplicateTemplate(
      request('POST', '/templates/template-1/duplicate', { name: 'Simple Copy', createdBy: 'editor@test' }),
      env,
      'template-1',
    );
    assert.equal(dup.status, 201);
    const dupJson = await json(dup);
    assert.equal(dupJson.name, 'Simple Copy');
    assert.equal(dupJson.isDefault, false);
    assert.equal(dupJson.layout, 'vertical');
    hasNoSnakeCaseFields(dupJson);

    assert.equal((await deleteTemplate(request('DELETE', '/templates/missing'), env, 'missing')).status, 404);
    const deleted = await deleteTemplate(request('DELETE', '/templates/template-1'), env, 'template-1');
    assert.equal(deleted.status, 200);
  });
});

test('real pitches route requires camelCase IDs and validates musical notation', async t => {
  for (const body of [
    { songId: 'song-1', pitch: 'C4' },
    { singerId: 'singer-1', pitch: 'C4' },
    { songId: 'song-1', singerId: 'singer-1', pitch: 'H4' },
    { songId: 'song-1', singerId: 'singer-1', pitch: '1.5M (C♯ major)' },
    { songId: 'song-1', singerId: 'singer-1', pitch: '   ' },
  ]) assert.equal((await createPitch(request('POST', '/pitches', body), env)).status, 400);

  for (const pitch of ['C', 'C#', 'C major', 'F# minor', '1 Madhyam', '4.5 Madhyam', 'C4', 'D#4', 'Bb3']) {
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

  databaseCalls.length = 0;
  const listResponse = await getPitches(request('GET', '/pitches'), env);
  assert.equal(listResponse.status, 200);
  const [pitch] = await json(listResponse);
  assert.equal(pitch.songName, 'Hari Song');
  assert(databaseCalls.some(call => call.sql.includes('LEFT JOIN songs')));
  hasNoSnakeCaseFields(pitch);

  // Verify Worker router supports PUT & DELETE for pitches, songs, and sessions with or without /api prefix
  databaseCalls.length = 0;
  const putPitch = await apiWorker.fetch(request('PUT', '/pitches/pitch-1', { pitch: 'D4' }), env);
  assert.equal(putPitch.status, 200);
  assert(databaseCalls.some(call => call.sql.startsWith('UPDATE song_singer_pitches') && call.params.at(-1) === 'pitch-1'));

  databaseCalls.length = 0;
  const deletePitchRes = await apiWorker.fetch(request('DELETE', '/pitches/pitch-1'), env);
  assert.equal(deletePitchRes.status, 200);
  assert(databaseCalls.some(call => call.sql === 'DELETE FROM song_singer_pitches WHERE id = ?' && call.params[0] === 'pitch-1'));

  databaseCalls.length = 0;
  const deletePitchApiRes = await apiWorker.fetch(request('DELETE', '/api/pitches/pitch-2'), env);
  assert.equal(deletePitchApiRes.status, 200);
  assert(databaseCalls.some(call => call.sql === 'DELETE FROM song_singer_pitches WHERE id = ?' && call.params[0] === 'pitch-2'));

  databaseCalls.length = 0;
  const putSong = await apiWorker.fetch(request('PUT', '/songs/song-1', { name: 'Updated Song' }), env);
  assert.equal(putSong.status, 200);
  assert(databaseCalls.some(call => call.sql.startsWith('UPDATE songs') && call.params.at(-1) === 'song-1'));

  databaseCalls.length = 0;
  const deleteSongRes = await apiWorker.fetch(request('DELETE', '/songs/song-1'), env);
  assert.equal(deleteSongRes.status, 200);
  assert(databaseCalls.some(call => call.sql === 'DELETE FROM songs WHERE id = ?' && call.params[0] === 'song-1'));

  databaseCalls.length = 0;
  const deleteSessionRes = await apiWorker.fetch(request('DELETE', '/sessions/session-1'), env);
  assert.equal(deleteSessionRes.status, 200);
  assert(databaseCalls.some(call => call.sql === 'DELETE FROM song_sessions WHERE id = ?' && call.params[0] === 'session-1'));

  const preflightRes = await apiWorker.fetch(
    new Request('https://api.test/songs', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://saibhajanstudio.s9veda.org',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'cache-control, pragma, x-custom-header, bad header!',
      },
    }),
    env,
  );
  assert.equal(preflightRes.status, 204);
  const allowedHeaders = preflightRes.headers.get('Access-Control-Allow-Headers') || '';
  assert(allowedHeaders.includes('Content-Type'));
  assert(allowedHeaders.includes('Accept'));
  assert(allowedHeaders.includes('Cache-Control'));
  assert(allowedHeaders.includes('x-custom-header'));
  assert.equal(allowedHeaders.includes('bad header!'), false);
});

test('real singers routes call SaiCommons /v1/admin/users and map its response to centerIds', async t => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const baseUser = {
    id: 'singer-1', name: 'Singer One', email: 'singer@example.test', gender: 'Female',
    associated_centers: [4, 9], is_admin: false, editor_for: [4], role: 'editor',
  };
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (options.method === 'POST') {
      return Response.json({ user: { ...baseUser, ...JSON.parse(options.body), id: 'singer-2' } }, { status: 201 });
    }
    if (options.method === 'PUT') {
      return Response.json({ user: { ...baseUser, ...JSON.parse(options.body) } });
    }
    if (options.headers?.authorization === 'Bearer expired-token') {
      return Response.json({ error: 'Management authorization required' }, { status: 401 });
    }
    return Response.json({ users: [baseUser] });
  };
  try {
    const singerEnv = { ...env, SAICOMMONS_API_URL: 'https://saicommons.test', SAICOMMONS_API_KEY: 'test-key' };
    await t.test('list reads SaiCommons /v1/admin/users and forwards Bearer auth', async () => {
      const response = await listSingers(request('GET', '/singers', undefined, { authorization: 'Bearer user-jwt' }), singerEnv);
      assert.equal(response.status, 200);
      const [singer] = await json(response);
      assert.deepEqual(singer.centerIds, [4, 9]);
      assert.deepEqual(singer.editorFor, [4]);
      assert.equal(singer.isAdmin, false);
      assert(singer.createdAt);
      assert.equal(calls.at(-1).url, 'https://saicommons.test/v1/admin/users');
      assert.equal(calls.at(-1).options.headers['x-api-key'], 'test-key');
      assert.equal(calls.at(-1).options.headers.authorization, 'Bearer user-jwt');
      hasNoSnakeCaseFields(singer);
    });
    await t.test('get resolves a single singer from /v1/admin/users and returns 404 when missing', async () => {
      const found = await getSinger(request('GET', '/singers/singer-1', undefined, { authorization: 'Bearer user-jwt' }), singerEnv, 'singer-1');
      assert.equal(found.status, 200);
      assert.equal((await json(found)).id, 'singer-1');
      const missing = await getSinger(request('GET', '/singers/unknown', undefined, { authorization: 'Bearer user-jwt' }), singerEnv, 'unknown');
      assert.equal(missing.status, 404);
    });
    await t.test('create sends centerIds as SaiCommons associated_centers', async () => {
      const response = await createSinger(request('POST', '/singers', {
        name: 'New Singer', centerIds: [2, 8],
      }, { authorization: 'Bearer user-jwt' }), singerEnv);
      assert.equal(response.status, 201);
      assert.equal(calls.at(-1).url, 'https://saicommons.test/v1/admin/users');
      assert.deepEqual(JSON.parse(calls.at(-1).options.body).associated_centers, [2, 8]);
      const singer = await json(response);
      assert.deepEqual(singer.centerIds, [2, 8]);
      hasNoSnakeCaseFields(singer);
    });
    await t.test('update preserves existing editor_for and is_admin when editing singer fields', async () => {
      const response = await updateSinger(request('PUT', '/singers/singer-1', {
        name: 'Renamed Singer',
      }, { authorization: 'Bearer user-jwt' }), singerEnv, 'singer-1');
      assert.equal(response.status, 200);
      assert.equal(calls.at(-1).url, 'https://saicommons.test/v1/admin/users/singer-1');
      const sentBody = JSON.parse(calls.at(-1).options.body);
      assert.equal(sentBody.name, 'Renamed Singer');
      assert.deepEqual(sentBody.associated_centers, [4, 9]);
      assert.deepEqual(sentBody.editor_for, [4]);
      assert.equal(sentBody.is_admin, false);
    });
    await t.test('surfaces SaiCommons authorization status codes instead of masking as 500', async () => {
      const response = await listSingers(request('GET', '/singers', undefined, { authorization: 'Bearer expired-token' }), singerEnv);
      assert.equal(response.status, 401);
      assert.equal((await json(response)).error, 'Management authorization required');
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
