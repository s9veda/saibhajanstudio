/** Who may write what through the real Worker. Only Turso and Sai Commons are mocked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const writes = [];
const rows = {
  songs: { s1: { id: 's1', name: 'Song', created_by: 'ed@test' }, s2: { id: 's2', name: 'Other', created_by: 'x@test' } },
  song_singer_pitches: { own: { id: 'own', singer_id: 'viewer' }, near: { id: 'near', singer_id: 'member' }, far: { id: 'far', singer_id: 'stranger' } },
  song_sessions: {
    mine: { id: 'mine', center_ids: '[1]', created_by: 'viewer@test' },
    other: { id: 'other', center_ids: '[2]', created_by: 'x@test' },
    joint: { id: 'joint', center_ids: '[1,2]', created_by: 'x@test' },
  },
  presentation_templates: { t1: { id: 't1', center_ids: '[1]' }, t2: { id: 't2', center_ids: '[2]' }, shared: { id: 'shared', center_ids: '[1,2]' } },
};
globalThis.__authQuery = async (sql, params = []) => {
  if (!sql.trimStart().startsWith('SELECT')) writes.push({ sql, params });
  const table = /FROM (\w+) WHERE id = \?/.exec(sql)?.[1];
  const row = table && rows[table]?.[params[0]];
  return row ? [row] : [];
};

const tursoMock = `data:text/javascript,${encodeURIComponent(
  'export async function query(...args) { return globalThis.__authQuery(...args); }'
  + 'export async function transaction(statements) { for (const { sql, params } of statements) await globalThis.__authQuery(sql, params); }'
)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/(^|\/)turso(\.js)?$/.test(specifier)) return { url: tursoMock, shortCircuit: true };
    if (context.parentURL?.startsWith('file:') && specifier.startsWith('.')) {
      const target = fileURLToPath(new URL(specifier, context.parentURL)).replace(/\.js$/, '');
      if (existsSync(`${target}.ts`)) return { url: pathToFileURL(`${target}.ts`).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.endsWith('.ts')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: worker } = await import('../src/api/index.ts');

const users = {
  admin: { id: 'admin', email: 'admin@test', role: 'admin', editor_for: [] },
  editor: { id: 'editor', email: 'ed@test', role: 'editor', editor_for: [1] },
  viewer: { id: 'viewer', email: 'viewer@test', role: 'viewer', editor_for: [] },
};
const managed = [{ id: 'member', associated_centers: [1] }, { id: 'stranger', associated_centers: [2] }];
const saiCommonsCalls = [];
globalThis.fetch = async (url, options = {}) => {
  const headers = new Headers(options.headers);
  saiCommonsCalls.push({ url: String(url), headers });
  const user = users[headers.get('authorization')?.replace('Bearer ', '')];
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (String(url).endsWith('/v1/session')) return Response.json({ user });
  return Response.json({ users: managed });
};

const env = { SAICOMMONS_ADMIN_KEY: 'must-never-be-sent' };
const call = (who, method, path, body) => worker.fetch(new Request(`https://api.test${path}`, {
  method,
  headers: { 'content-type': 'application/json', 'x-api-key': 'app-key', ...(who ? { authorization: `Bearer ${who}` } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
}), env);

const WRITES = [
  ['POST', '/songs'], ['PUT', '/songs/s1'], ['DELETE', '/songs/s1'], ['POST', '/songs/merge'], ['POST', '/songs/extract-pitches'],
  ['POST', '/pitches'], ['PUT', '/pitches/own'], ['DELETE', '/pitches/own'],
  ['POST', '/sessions'], ['PUT', '/sessions/mine'], ['DELETE', '/sessions/mine'], ['PUT', '/sessions/mine/items'],
  ['POST', '/templates'], ['PUT', '/templates/t1'], ['DELETE', '/templates/t1'],
  ['POST', '/templates/t1/set-default'], ['POST', '/templates/t1/duplicate'],
  ['GET', '/singers'], ['POST', '/singers'], ['PUT', '/singers/member'], ['DELETE', '/singers/member'], ['POST', '/singers/merge'],
  ['POST', '/upload-media'], ['GET', '/media'], ['DELETE', '/media/a/b.png'],
];

test('every write refuses a missing or invalid sign-in and changes nothing', async () => {
  for (const who of [null, 'expired']) {
    for (const [method, path] of WRITES) {
      assert.equal((await call(who, method, path)).status, 401, `${who} ${method} ${path}`);
    }
  }
  assert.deepEqual(writes, []);
  assert(saiCommonsCalls.every(({ url, headers }) => url.endsWith('/v1/session') && !headers.has('x-admin-key')));
});

/** `allowed` means authorization passed; the route may still reject the (empty) input. */
async function expectAccess(cases) {
  for (const [who, allowed, method, path, body] of cases) {
    const { status } = await call(who, method, path, body ?? (method === 'DELETE' || method === 'GET' ? undefined : {}));
    const label = `${who} ${method} ${path} ${JSON.stringify(body ?? {})} -> ${status}`;
    if (allowed) assert(status !== 401 && status !== 403, label);
    else assert.equal(status, 403, label);
  }
}

test('bhajans: editors write, delete only their own; admin tools are admin only', () => expectAccess([
  ['viewer', false, 'POST', '/songs'], ['editor', true, 'POST', '/songs'], ['viewer', false, 'PUT', '/songs/s1'],
  ['editor', true, 'DELETE', '/songs/s1'], ['editor', false, 'DELETE', '/songs/s2'], ['admin', true, 'DELETE', '/songs/s2'],
  ['editor', false, 'POST', '/songs/merge'], ['editor', false, 'POST', '/songs/extract-pitches'], ['admin', true, 'POST', '/songs/merge'],
]));

test('pitches: viewers change their own, editors also their centers\' singers', () => expectAccess([
  ['viewer', true, 'POST', '/pitches', { singerId: 'viewer' }], ['viewer', false, 'POST', '/pitches', { singerId: 'member' }],
  ['viewer', true, 'DELETE', '/pitches/own'], ['viewer', false, 'PUT', '/pitches/near'], ['viewer', false, 'DELETE', '/pitches/near'],
  ['editor', true, 'PUT', '/pitches/near'], ['editor', false, 'DELETE', '/pitches/far'],
  ['editor', true, 'POST', '/pitches', { singerId: 'member' }], ['editor', false, 'POST', '/pitches', { singerId: 'stranger' }],
  ['admin', true, 'DELETE', '/pitches/far'],
]));

test('presentations follow center rules; viewers may only delete their own', () => expectAccess([
  ['viewer', false, 'POST', '/sessions'], ['viewer', false, 'PUT', '/sessions/mine'], ['viewer', true, 'DELETE', '/sessions/mine'],
  ['viewer', false, 'DELETE', '/sessions/other'],
  ['editor', true, 'POST', '/sessions', { name: 'x', centerIds: [1] }], ['editor', false, 'POST', '/sessions', { name: 'x', centerIds: [2] }],
  ['editor', true, 'PUT', '/sessions/mine'], ['editor', false, 'PUT', '/sessions/mine', { centerIds: [1, 2] }],
  ['editor', false, 'PUT', '/sessions/other'], ['editor', false, 'PUT', '/sessions/other/items'],
  ['editor', false, 'DELETE', '/sessions/other'], ['admin', true, 'PUT', '/sessions/other'],
]));

test('templates and media follow editor center rules', () => expectAccess([
  ['viewer', false, 'POST', '/templates', { centerIds: [1] }], ['editor', false, 'POST', '/templates'],
  ['editor', true, 'POST', '/templates', { centerIds: [1] }], ['editor', false, 'POST', '/templates', { centerIds: [2] }],
  ['editor', true, 'PUT', '/templates/shared', { centerIds: [2] }], ['editor', false, 'PUT', '/templates/shared', { centerIds: [1] }],
  ['editor', false, 'PUT', '/templates/t2'], ['editor', false, 'DELETE', '/templates/t2'], ['editor', true, 'DELETE', '/templates/t1'],
  ['editor', false, 'POST', '/templates/t2/duplicate'], ['editor', true, 'POST', '/templates/t2/duplicate', { centerIds: [1] }],
  ['viewer', false, 'GET', '/media'], ['viewer', false, 'DELETE', '/media/a/b.png'], ['editor', true, 'GET', '/media'],
  ['viewer', true, 'GET', '/singers'], ['viewer', false, 'POST', '/singers'],
]));

test('the recorded author comes from the session, not the request', async () => {
  writes.length = 0;
  const response = await call('editor', 'POST', '/songs', {
    name: 'N', language: 'Tamil', deity: 'D', lyrics: 'L', createdBy: 'someone-else@test',
  });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).createdBy, 'ed@test');
  assert(!JSON.stringify(writes).includes('someone-else'));
});

test('a percent-encoded ID cannot slip past the record checks', async () => {
  writes.length = 0;
  await expectAccess([
    ['viewer', false, 'DELETE', '/sessions/%6Fther'], ['viewer', false, 'DELETE', '/pitches/f%61r'],
    ['viewer', false, 'PUT', '/pitches/n%65ar'], ['editor', false, 'DELETE', '/songs/s%32'],
    ['editor', false, 'PUT', '/sessions/%6Fther/items'], ['editor', false, 'DELETE', '/templates/t%32'],
  ]);
  assert.deepEqual(writes, []);
  assert.equal((await call('admin', 'DELETE', '/sessions/%E0%A4%A')).status, 400);
});

test('an editor cannot turn their item into an all-centers item through another field name', () => expectAccess([
  ['editor', false, 'PUT', '/sessions/joint', { centerIds: null }],
  ['editor', false, 'POST', '/templates', { centerIds: null, center_ids: [1] }],
  ['editor', false, 'PUT', '/templates/t1', { centerIds: null }],
  ['editor', false, 'POST', '/templates/t1/duplicate', { centerIds: null }],
]));

test('reads name only the signed-in caller, and everyone to an admin', async () => {
  const readText = async (who, path) => {
    const response = await call(who, 'GET', path);
    assert.equal(response.status, 200, `${who} ${path}`);
    assert.match(response.headers.get('vary'), /Authorization/);
    return { response, text: await response.text() };
  };
  const paths = ['/songs/s1', '/songs/s2', '/sessions/mine', '/sessions/other', '/templates/t1'];
  for (const who of [null, 'expired', 'viewer', 'editor']) {
    const own = users[who]?.email;
    for (const path of paths) {
      const { text } = await readText(who, path);
      const emails = text.match(/[\w-]+@test/g) ?? [];
      assert(emails.every((email) => email === own), `${who} ${path} -> ${emails}`);
    }
  }
  for (const [path, creator] of [['/songs/s2', 'x@test'], ['/sessions/other', 'x@test']]) {
    const { response, text } = await readText('admin', path);
    assert.equal(JSON.parse(text).createdBy, creator);
    assert.equal(response.headers.get('cache-control'), 'private, no-cache');
  }
  assert.equal(JSON.parse((await readText('editor', '/songs/s1')).text).createdBy, 'ed@test');
  assert.equal(JSON.parse((await readText('viewer', '/sessions/mine')).text).createdBy, 'viewer@test');
  assert.equal((await readText(null, '/songs/s1')).response.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.equal((await readText('editor', '/songs/s1')).response.headers.get('cache-control'), 'private, no-cache');
});
