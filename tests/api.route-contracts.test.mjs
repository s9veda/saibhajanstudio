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
const defaultTransaction = async (statements, env) => {
  for (const { sql, params } of statements) await globalThis.__mockQuery(sql, params, env);
};
globalThis.__mockTransaction = defaultTransaction;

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
      id: params[0] || 'template-1', name: 'Simple', description: 'Base', template_json: 'vertical', is_default: 0, center_ids: '[1,2]',
      created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
      created_by: 'admin', updated_by: 'editor',
    }];
  }
  if (sql.includes('FROM song_singer_pitches') && sql.includes('WHERE song_id = ? AND singer_id = ?')) return [];
  if (sql.includes('FROM song_singer_pitches')) return [{
    id: 'pitch-1', song_id: 'song-1', singer_id: 'singer-1', song_name: 'Hari Song', pitch: 'C4',
    created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-02T00:00:00Z',
    created_by: 'admin', updated_by: 'editor',
  }];
  return [];
};

const tursoMockUrl = `data:text/javascript,${encodeURIComponent(
  'export async function query(...args) { return globalThis.__mockQuery(...args); }'
  + 'export async function transaction(...args) { return globalThis.__mockTransaction(...args); }'
)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^\.\.?\/turso(\.js)?$/.test(specifier) && context.parentURL?.includes('/src/api/')) {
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

const [{ createSong, getSongs, updateSong }, { createSession, getSessions, getSession, updateSession }, { createTemplate, getTemplates, updateTemplate, deleteTemplate, setDefaultTemplate, duplicateTemplate }, { createPitch, getPitches }, { listSingers, getSinger, createSinger, updateSinger }, { extractMediaKeysFromLayout }, workerModule] = await Promise.all([
  import('../src/api/routes/songs.ts'),
  import('../src/api/routes/sessions.ts'),
  import('../src/api/routes/templates.ts'),
  import('../src/api/routes/pitches.ts'),
  import('../src/api/routes/singers.ts'),
  import('../src/api/routes/media.ts'),
  import('../src/api/index.ts'),
]);
// Requests through the Worker are signed in as an admin; role rules are in api.authorization.test.mjs.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => String(url).endsWith('/v1/session')
  ? Response.json({ user: { id: 'admin-1', email: 'admin@test', role: 'admin' } })
  : realFetch(url, options);
const apiWorker = {
  fetch(incoming, ...rest) {
    const headers = new Headers(incoming.headers);
    if (!headers.has('authorization')) headers.set('authorization', 'Bearer admin');
    return workerModule.default.fetch(new Request(incoming, { headers }), ...rest);
  },
};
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

test('required bhajan fields cannot be blanked or sent as another type', async () => {
  for (const patch of [{ name: ' ' }, { lyrics: '' }, { language: null }, { deity: 5 }]) {
    const response = await updateSong(request('PUT', '/songs/song-1', patch), env, 'song-1');
    assert.equal(response.status, 400, JSON.stringify(patch));
  }
  const create = await createSong(request('POST', '/songs', { name: 5, language: 'Tamil', deity: 'Sai', lyrics: 'Om' }), env);
  assert.equal(create.status, 400);
});

test('real sessions and templates routes enforce required fields and camelCase responses', async t => {
  await t.test('session name is required and centerIds are persisted on create/update/get', async () => {
    assert.equal((await createSession(request('POST', '/sessions', {}), env)).status, 400);
    databaseCalls.length = 0;
    const response = await createSession(
      request('POST', '/sessions', { name: 'Morning', centerIds: [3, 5], createdBy: 'viewer@test' }),
      env,
    );
    assert.equal(response.status, 201);
    const session = await json(response);
    assert.equal(session.name, 'Morning');
    assert.equal(session.createdBy, 'viewer@test');
    assert.deepEqual(session.centerIds, [3, 5]);
    hasNoSnakeCaseFields(session);
    assert(databaseCalls.some((c) => c.sql.includes('INSERT INTO song_sessions') && c.params.includes('[3,5]')));

    // Stored rows are snake_case; responses are camelCase.
    const baseMock = globalThis.__mockQuery;
    globalThis.__mockQuery = async (sql, params, qEnv) => {
      if (sql.includes('FROM song_sessions')) {
        return [{
          id: 'session-1',
          name: 'Morning',
          center_ids: '[2,4]',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-02T00:00:00Z',
          created_by: 'admin',
          updated_by: 'editor',
        }];
      }
      return baseMock(sql, params, qEnv);
    };

    try {
      databaseCalls.length = 0;
      const listed = await getSessions(request('GET', '/sessions'), env);
      assert.equal(listed.status, 200);
      const [firstListed] = await json(listed);
      assert.deepEqual(firstListed.centerIds, [2, 4]);
      hasNoSnakeCaseFields(firstListed);

      const single = await getSession(request('GET', '/sessions/session-1'), env, 'session-1');
      assert.equal(single.status, 200);
      assert.deepEqual((await json(single)).centerIds, [2, 4]);

      databaseCalls.length = 0;
      const updated = await updateSession(
        request('PUT', '/sessions/session-1', { name: 'Updated Session', centerIds: [], updatedBy: 'editor@test' }),
        env,
        'session-1',
      );
      assert.equal(updated.status, 200);
      const updateCall = databaseCalls.find((c) => c.sql.startsWith('UPDATE song_sessions SET'));
      assert(updateCall);
      assert.equal(updateCall.sql.match(/updated_by\s*=/g)?.length, 1);
      assert(updateCall.params.includes('[]'));
    } finally {
      globalThis.__mockQuery = baseMock;
    }
  });
  await t.test('template layout is required and DB rows are camelCase including centerIds', async () => {
    assert.equal((await createTemplate(request('POST', '/templates', { name: 'Simple' }), env)).status, 400);
    const response = await getTemplates(request('GET', '/templates'), env);
    assert.equal(response.status, 200);
    const [template] = await json(response);
    assert.equal(template.layout, 'vertical');
    assert.equal(template.isDefault, 0);
    assert.deepEqual(template.centerIds, [1, 2]);
    assert.equal(template.createdAt, '2024-01-01T00:00:00Z');
    hasNoSnakeCaseFields(template);
  });
  await t.test('creates, updates, duplicates, sets default, and deletes templates with centerIds', async () => {
    databaseCalls.length = 0;
    const created = await createTemplate(
      request('POST', '/templates', { name: 'Center Tpl', layout: '{"slides":[]}', centerIds: [3, 4], createdBy: 'admin@test' }),
      env,
    );
    assert.equal(created.status, 201);
    const createdJson = await json(created);
    assert.deepEqual(createdJson.centerIds, [3, 4]);
    hasNoSnakeCaseFields(createdJson);

    databaseCalls.length = 0;
    const missingUpdate = await updateTemplate(request('PUT', '/templates/missing', { name: 'X' }), env, 'missing');
    assert.equal(missingUpdate.status, 404);

    const updated = await updateTemplate(
      request('PUT', '/templates/template-1', { name: 'Updated', layout: '{"slides":[]}', isDefault: true, centerIds: [5], updatedBy: 'editor@test' }),
      env,
      'template-1',
    );
    assert.equal(updated.status, 200);
    assert(databaseCalls.some((c) => c.sql.includes('UPDATE presentation_templates SET is_default = 0 WHERE id != ?')));
    assert(databaseCalls.some((c) => c.sql.includes('center_ids = ?') && c.params.includes('[5]')));

    databaseCalls.length = 0;
    const setDef = await setDefaultTemplate(
      request('POST', '/templates/template-1/set-default', { updatedBy: 'admin@test' }),
      env,
      'template-1',
    );
    assert.equal(setDef.status, 200);
    const setDefJson = await json(setDef);
    assert.equal(setDefJson.template.id, 'template-1');
    assert.deepEqual(setDefJson.template.centerIds, [1, 2]);
    assert(databaseCalls.some((c) => c.sql.includes('SET is_default = 1')));

    databaseCalls.length = 0;
    assert.equal((await duplicateTemplate(request('POST', '/templates/template-1/duplicate', { name: ' ' }), env, 'template-1')).status, 400);
    const dup = await duplicateTemplate(
      request('POST', '/templates/template-1/duplicate', { name: 'Simple Copy', centerIds: [7], createdBy: 'editor@test' }),
      env,
      'template-1',
    );
    assert.equal(dup.status, 201);
    const dupJson = await json(dup);
    assert.equal(dupJson.name, 'Simple Copy');
    assert.equal(dupJson.isDefault, false);
    assert.equal(dupJson.layout, 'vertical');
    assert.deepEqual(dupJson.centerIds, [7]);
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

  // Verify Worker router supports PUT & DELETE for pitches, songs, and sessions
  databaseCalls.length = 0;
  const putPitch = await apiWorker.fetch(request('PUT', '/pitches/pitch-1', { pitch: 'D4' }), env);
  assert.equal(putPitch.status, 200);
  assert(databaseCalls.some(call => call.sql.startsWith('UPDATE song_singer_pitches') && call.params.at(-1) === 'pitch-1'));

  databaseCalls.length = 0;
  const deletePitchRes = await apiWorker.fetch(request('DELETE', '/pitches/pitch-1'), env);
  assert.equal(deletePitchRes.status, 200);
  assert(databaseCalls.some(call => call.sql === 'DELETE FROM song_singer_pitches WHERE id = ?' && call.params[0] === 'pitch-1'));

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
    await t.test('viewers fall back to the center directory endpoint', async () => {
      const previousFetch = globalThis.fetch;
      const viewerCalls = [];
      const peer = { ...baseUser, id: 'peer-1', name: 'Peer', email: null, associated_centers: [4], editor_for: [], role: 'viewer' };
      globalThis.fetch = async (url, options) => {
        viewerCalls.push({ url: String(url), options });
        if (String(url).endsWith('/v1/admin/users')) {
          return Response.json({ error: 'Management authorization required' }, { status: 401 });
        }
        if (String(url).endsWith('/v1/directory/users')) {
          return Response.json({ users: [peer] });
        }
        return Response.json({ error: 'Not found' }, { status: 404 });
      };
      try {
        const response = await listSingers(request('GET', '/singers', undefined, { authorization: 'Bearer viewer-jwt' }), singerEnv);
        assert.equal(response.status, 200);
        const [singer] = await json(response);
        assert.equal(singer.id, 'peer-1');
        assert.deepEqual(singer.centerIds, [4]);
        assert.equal(viewerCalls.at(-1).url, 'https://saicommons.test/v1/directory/users');
        assert.equal(viewerCalls.at(-1).options.headers.authorization, 'Bearer viewer-jwt');
        assert.equal(viewerCalls.at(-1).options.headers['x-api-key'], 'test-key');
        const one = await getSinger(request('GET', '/singers/peer-1', undefined, { authorization: 'Bearer viewer-jwt' }), singerEnv, 'peer-1');
        assert.equal(one.status, 200);
        assert.equal((await json(one)).id, 'peer-1');
        const missing = await getSinger(request('GET', '/singers/other', undefined, { authorization: 'Bearer viewer-jwt' }), singerEnv, 'other');
        assert.equal(missing.status, 404);
      } finally {
        globalThis.fetch = previousFetch;
      }
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function createMockR2Bucket() {
  const store = new Map();
  let etagCounter = 0;
  let headCalls = 0;

  return {
    store,
    stats: {
      get headCalls() {
        return headCalls;
      },
      reset() {
        headCalls = 0;
      },
    },
    async put(key, value, options = {}) {
      let bytes;
      if (value instanceof ArrayBuffer) {
        bytes = new Uint8Array(value);
      } else if (ArrayBuffer.isView(value)) {
        bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      } else if (typeof value === 'string') {
        bytes = new TextEncoder().encode(value);
      } else {
        bytes = new Uint8Array(await value.arrayBuffer());
      }
      etagCounter += 1;
      const etag = `etag-${etagCounter}`;
      const record = {
        key,
        bytes: bytes.slice(),
        size: bytes.byteLength,
        etag,
        httpEtag: `"${etag}"`,
        uploaded: new Date('2026-01-01T00:00:00Z'),
        httpMetadata: options.httpMetadata || {},
        customMetadata: options.customMetadata || {},
      };
      store.set(key, record);
      return {
        key: record.key,
        size: record.size,
        etag: record.etag,
        httpEtag: record.httpEtag,
        uploaded: record.uploaded,
        httpMetadata: record.httpMetadata,
        customMetadata: record.customMetadata,
      };
    },
    async head(key) {
      headCalls += 1;
      const record = store.get(key);
      if (!record) return null;
      return {
        key: record.key,
        size: record.size,
        etag: record.etag,
        httpEtag: record.httpEtag,
        uploaded: record.uploaded,
        httpMetadata: record.httpMetadata,
        customMetadata: record.customMetadata,
      };
    },
    async get(key, options = {}) {
      const record = store.get(key);
      if (!record) return null;
      const range = options.range;
      let slice = record.bytes;
      let resolvedRange;
      if (range && typeof range.offset === 'number') {
        const start = range.offset;
        const end = typeof range.length === 'number' ? start + range.length : record.bytes.byteLength;
        slice = record.bytes.slice(start, end);
        resolvedRange = { offset: start, length: slice.byteLength };
      }
      const makeStream = () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue(slice);
            controller.close();
          },
        });
      return {
        key: record.key,
        size: record.size,
        etag: record.etag,
        httpEtag: record.httpEtag,
        uploaded: record.uploaded,
        httpMetadata: record.httpMetadata,
        customMetadata: record.customMetadata,
        range: resolvedRange,
        body: makeStream(),
        async arrayBuffer() {
          return slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength);
        },
      };
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) store.delete(k);
    },
    async list(options = {}) {
      const objects = [];
      for (const record of store.values()) {
        if (options.prefix && !record.key.startsWith(options.prefix)) continue;
        objects.push({
          key: record.key,
          size: record.size,
          etag: record.etag,
          httpEtag: record.httpEtag,
          uploaded: record.uploaded,
          httpMetadata: record.httpMetadata,
        });
      }
      const limited = options.limit ? objects.slice(0, options.limit) : objects;
      return { objects: limited, truncated: false };
    },
  };
}

test('R2 media upload, serve, list, delete, and offline proxy routes enforce Worker contracts', async t => {
  const bucket = createMockR2Bucket();
  const r2Env = { ...env, saibhajanstudio_media: bucket };

  await t.test('returns 503 when R2 bucket binding is missing', async () => {
    const form = new FormData();
    form.append('file', new Blob(['abc'], { type: 'image/png' }), 'dot.png');
    const res = await apiWorker.fetch(new Request('https://api.test/upload-media', { method: 'POST', body: form }), env);
    assert.equal(res.status, 503);
  });

  await t.test('rejects unsupported non-media uploads with 415', async () => {
    const form = new FormData();
    form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
    const res = await apiWorker.fetch(new Request('https://api.test/upload-media', { method: 'POST', body: form }), r2Env);
    assert.equal(res.status, 415);
  });

  let uploaded;
  await t.test('POST /upload-media stores media in R2 and serves GET, HEAD, 304, Range, list, and delete', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'image/png' }), 'logo banner.png');
    form.append('folder', 'templates/logos');

    const uploadRes = await apiWorker.fetch(
      new Request('https://api.test/upload-media', { method: 'POST', body: form }),
      r2Env,
    );
    assert.equal(uploadRes.status, 201);
    uploaded = await uploadRes.json();
    assert(uploaded.url.startsWith('https://api.test/media/templates/logos/'));
    assert.equal(uploaded.size, 8);
    assert.equal(uploaded.mimeType, 'image/png');

    // GET 200 & Range CORS headers
    const getRes = await apiWorker.fetch(new Request(uploaded.url, { method: 'GET' }), r2Env);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get('content-type'), 'image/png');
    assert.equal(getRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(getRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert(getRes.headers.get('access-control-allow-headers')?.includes('Range'));
    assert(getRes.headers.get('access-control-expose-headers')?.includes('Content-Range'));
    assert(getRes.headers.get('access-control-expose-headers')?.includes('Accept-Ranges'));
    const etag = getRes.headers.get('etag');
    assert(etag);
    assert.deepEqual(new Uint8Array(await getRes.arrayBuffer()), bytes);

    // GET 304
    const notModifiedRes = await apiWorker.fetch(
      new Request(uploaded.url, { method: 'GET', headers: { 'if-none-match': etag } }),
      r2Env,
    );
    assert.equal(notModifiedRes.status, 304);

    // HEAD 200
    const headRes = await apiWorker.fetch(new Request(uploaded.url, { method: 'HEAD' }), r2Env);
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-length'), '8');
    assert.equal((await headRes.arrayBuffer()).byteLength, 0);

    // GET Range 206 uses single bucket.get without bucket.head
    bucket.stats.reset();
    const openRangeRes = await apiWorker.fetch(
      new Request(uploaded.url, { method: 'GET', headers: { range: 'bytes=0-' } }),
      r2Env,
    );
    assert.equal(openRangeRes.status, 206);
    assert.equal(openRangeRes.headers.get('content-range'), 'bytes 0-7/8');
    assert.deepEqual(new Uint8Array(await openRangeRes.arrayBuffer()), bytes);
    assert.equal(bucket.stats.headCalls, 0);

    const rangeRes = await apiWorker.fetch(
      new Request(uploaded.url, { method: 'GET', headers: { range: 'bytes=2-5' } }),
      r2Env,
    );
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-range'), 'bytes 2-5/8');
    assert.deepEqual(new Uint8Array(await rangeRes.arrayBuffer()), new Uint8Array([3, 4, 5, 6]));
    assert.equal(bucket.stats.headCalls, 0);

    // GET Range out-of-bounds 416
    const badRangeRes = await apiWorker.fetch(
      new Request(uploaded.url, { method: 'GET', headers: { range: 'bytes=999-' } }),
      r2Env,
    );
    assert.equal(badRangeRes.status, 416);
    assert.equal(badRangeRes.headers.get('content-range'), 'bytes */8');

    // GET /media list
    const listRes = await apiWorker.fetch(new Request('https://api.test/media', { method: 'GET' }), r2Env);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.objects.length, 1);
    assert.equal(listBody.totalSize, 8);

    // DELETE /media/:key
    const delRes = await apiWorker.fetch(new Request(uploaded.url, { method: 'DELETE' }), r2Env);
    assert.equal(delRes.status, 200);
    assert.equal((await delRes.json()).deleted, true);

    const afterDeleteRes = await apiWorker.fetch(new Request(uploaded.url, { method: 'GET' }), r2Env);
    assert.equal(afterDeleteRes.status, 404);
  });

  await t.test('GET /offline/proxy-media blocks private/loopback URLs and streams allowed external media', async () => {
    const blockedLoopback = await apiWorker.fetch(
      new Request('https://api.test/offline/proxy-media?url=http://127.0.0.1/secret.png'),
      r2Env,
    );
    assert.equal(blockedLoopback.status, 400);

    const blockedPrivate = await apiWorker.fetch(
      new Request('https://api.test/offline/proxy-media?url=http://192.168.1.10/media.mp3'),
      r2Env,
    );
    assert.equal(blockedPrivate.status, 400);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      assert.equal(String(url), 'https://cdn.example.org/banner.jpg');
      return new Response(new Uint8Array([9, 8, 7]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '3' },
      });
    };
    try {
      const okRes = await apiWorker.fetch(
        new Request('https://api.test/offline/proxy-media?url=https%3A%2F%2Fcdn.example.org%2Fbanner.jpg'),
        r2Env,
      );
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers.get('content-type'), 'image/jpeg');
      assert.deepEqual(new Uint8Array(await okRes.arrayBuffer()), new Uint8Array([9, 8, 7]));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await t.test('extractMediaKeysFromLayout and deleteTemplate clean up unreferenced template R2 media only', async () => {
    const sampleLayout = JSON.stringify({
      backgroundAudio: { id: 'a1', url: 'https://api.test/media/templates/tpl-a/bg.mp3' },
      slides: [
        {
          background: { type: 'image', value: '/media/templates/tpl-a/wallpaper.jpg' },
          images: [
            { id: 'i1', url: 'https://api.test/media/templates/tpl-a/shared.png' },
            { id: 'i2', url: 'https://external.cdn/logo.png' },
          ],
        },
      ],
    });

    assert.deepEqual(extractMediaKeysFromLayout(sampleLayout), [
      'templates/tpl-a/bg.mp3',
      'templates/tpl-a/wallpaper.jpg',
      'templates/tpl-a/shared.png',
    ]);

    const cleanupBucket = createMockR2Bucket();
    await cleanupBucket.put('templates/tpl-a/bg.mp3', new Uint8Array([1]));
    await cleanupBucket.put('templates/tpl-a/wallpaper.jpg', new Uint8Array([2]));
    await cleanupBucket.put('templates/tpl-a/shared.png', new Uint8Array([3]));
    await cleanupBucket.put('templates/tpl-a/orphan.png', new Uint8Array([4]));
    await cleanupBucket.put('templates/tpl-b/other.png', new Uint8Array([5]));

    const cleanupEnv = { ...env, saibhajanstudio_media: cleanupBucket };
    const prevMockQuery = globalThis.__mockQuery;
    globalThis.__mockQuery = async (sql, params = []) => {
      if (sql.includes('WHERE id = ?') && sql.startsWith('SELECT')) {
        return params[0] === 'tpl-a'
          ? [{ id: 'tpl-a', template_json: sampleLayout }]
          : [];
      }
      if (sql.includes('WHERE id != ?') && sql.startsWith('SELECT')) {
        return [
          {
            template_json: JSON.stringify({
              slides: [
                {
                  images: [{ id: 'copy-img', url: 'https://api.test/media/templates/tpl-a/shared.png' }],
                },
              ],
            }),
          },
        ];
      }
      return [];
    };

    try {
      const delRes = await deleteTemplate(request('DELETE', '/templates/tpl-a'), cleanupEnv, 'tpl-a');
      assert.equal(delRes.status, 200);
      assert.equal(cleanupBucket.store.has('templates/tpl-a/bg.mp3'), false);
      assert.equal(cleanupBucket.store.has('templates/tpl-a/wallpaper.jpg'), false);
      assert.equal(cleanupBucket.store.has('templates/tpl-a/orphan.png'), false);
      // Preserved because tpl-b still references it, plus tpl-b's own file
      assert.equal(cleanupBucket.store.has('templates/tpl-a/shared.png'), true);
      assert.equal(cleanupBucket.store.has('templates/tpl-b/other.png'), true);
    } finally {
      globalThis.__mockQuery = prevMockQuery;
    }
  });

  await t.test('GET and HEAD /pptx-media/:key serve pptx-media objects from R2 and extract keys cleanly', async () => {
    const pptxBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    await bucket.put('pptx-media/b9cbsp/image1.jpeg', pptxBytes, {
      httpMetadata: { contentType: 'image/jpeg' },
    });

    const getRes = await apiWorker.fetch(
      new Request('https://api.test/pptx-media/b9cbsp/image1.jpeg', { method: 'GET' }),
      r2Env,
    );
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get('content-type'), 'image/jpeg');
    const etag = getRes.headers.get('etag');
    assert(etag);
    assert.deepEqual(new Uint8Array(await getRes.arrayBuffer()), pptxBytes);

    const headRes = await apiWorker.fetch(
      new Request('https://api.test/pptx-media/b9cbsp/image1.jpeg', { method: 'HEAD' }),
      r2Env,
    );
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-length'), '4');

    const notModifiedRes = await apiWorker.fetch(
      new Request('https://api.test/pptx-media/b9cbsp/image1.jpeg', {
        method: 'GET',
        headers: { 'if-none-match': etag },
      }),
      r2Env,
    );
    assert.equal(notModifiedRes.status, 304);

    assert.deepEqual(
      extractMediaKeysFromLayout({ slides: [{ images: [{ id: '1', url: '/pptx-media/b9cbsp/image1.jpeg' }] }] }),
      ['pptx-media/b9cbsp/image1.jpeg'],
    );
  });

  await t.test('MEDIA_PUBLIC_BASE_URL rewrites returned media URLs and preserves cleanup key extraction', async () => {
    const publicBucket = createMockR2Bucket();
    const publicBase = 'https://saibhajanstudio-media.s9veda.org';
    const publicEnv = {
      ...env,
      saibhajanstudio_media: publicBucket,
      MEDIA_PUBLIC_BASE_URL: publicBase,
    };

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }), 'track.mp3');
    form.append('folder', 'templates/tpl-pub');

    const uploadRes = await apiWorker.fetch(
      new Request('https://api.test/upload-media', { method: 'POST', body: form }),
      publicEnv,
    );
    assert.equal(uploadRes.status, 201);
    const uploaded = await uploadRes.json();
    assert(uploaded.url.startsWith(`${publicBase}/templates/tpl-pub/`));
    assert(uploaded.path.startsWith('/media/templates/tpl-pub/'));

    const listRes = await apiWorker.fetch(new Request('https://api.test/media', { method: 'GET' }), publicEnv);
    assert.equal(listRes.status, 200);
    const listed = await listRes.json();
    assert.equal(listed.objects[0].url, uploaded.url);

    assert.deepEqual(
      extractMediaKeysFromLayout(
        {
          slides: [
            { audios: [{ id: 'a1', url: uploaded.url }] },
            { images: [{ id: 'i1', url: `${publicBase}/pptx-media/b9cbsp/image1.jpeg` }] },
          ],
        },
        publicBase,
      ),
      [uploaded.key, 'pptx-media/b9cbsp/image1.jpeg'],
    );

    const prevMockQuery = globalThis.__mockQuery;
    globalThis.__mockQuery = async (sql, params = []) => {
      if (sql.includes('WHERE id = ?') && sql.startsWith('SELECT')) {
        return params[0] === 'tpl-pub'
          ? [{ id: 'tpl-pub', template_json: JSON.stringify({ slides: [{ audios: [{ id: 'a1', url: uploaded.url }] }] }) }]
          : [];
      }
      return [];
    };
    try {
      const delRes = await deleteTemplate(request('DELETE', '/templates/tpl-pub'), publicEnv, 'tpl-pub');
      assert.equal(delRes.status, 200);
      assert.equal(publicBucket.store.has(uploaded.key), false);
    } finally {
      globalThis.__mockQuery = prevMockQuery;
    }
  });
});

test('POST /account-cleanup needs the shared secret and removes only that user', async t => {
  const batches = [];
  globalThis.__mockTransaction = async statements => { batches.push(statements); };
  t.after(() => { globalThis.__mockTransaction = defaultTransaction; });
  const configured = { ...env, ACCOUNT_CLEANUP_SECRET: 'shared' };
  const cleanUp = (secret, body, target = configured) => apiWorker.fetch(
    request('POST', '/account-cleanup', body, secret ? { 'x-account-cleanup-secret': secret } : {}), target);

  assert.equal((await cleanUp('shared', { user_id: 'singer-9' }, env)).status, 503);
  assert.equal((await cleanUp(null, { user_id: 'singer-9' })).status, 401);
  assert.equal((await cleanUp('wrong', { user_id: 'singer-9' })).status, 401);
  assert.equal((await cleanUp('shared', {})).status, 400);
  assert.equal(batches.length, 0);

  assert.equal((await cleanUp('shared', { user_id: 'singer-9', email: 'me@example.org' })).status, 200);
  const [statements] = batches;
  assert.deepEqual(statements[0], { sql: 'DELETE FROM song_singer_pitches WHERE singer_id = ?', params: ['singer-9'] });
  assert.deepEqual(statements[1].params, ['singer-9']);
  for (const statement of statements.slice(2)) assert.deepEqual(statement.params, ['singer-9', 'me@example.org']);
});

test('session items are replaced in one transaction and errors leak no detail', async t => {
  const previous = globalThis.__mockQuery;
  globalThis.__mockQuery = async () => [{ id: 'session-1', name: 'S' }];
  globalThis.__mockTransaction = async () => { throw new Error('secret database detail'); };
  t.after(() => { globalThis.__mockQuery = previous; globalThis.__mockTransaction = defaultTransaction; });
  const response = await apiWorker.fetch(request('PUT', '/sessions/session-1/items', { items: [{ songId: 'song-1' }] }), env);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Failed to update session items' });
});

test('the media proxy refuses private addresses, including through redirects', async t => {
  const realFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async url => {
    fetched.push(url);
    return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/secret' } });
  };
  t.after(() => { globalThis.fetch = realFetch; });
  const proxy = target => apiWorker.fetch(request('GET', `/offline/proxy-media?url=${encodeURIComponent(target)}`), env);
  assert.equal((await proxy('http://127.0.0.1/x')).status, 400);
  assert.equal(fetched.length, 0);
  assert.equal((await proxy('https://media.example.org/a.mp3')).status, 400);
  assert.deepEqual(fetched, ['https://media.example.org/a.mp3']);
});
