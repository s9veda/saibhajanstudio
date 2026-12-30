import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const tursoSource = readFileSync(resolve(ROOT, 'src/api/turso.ts'), 'utf8');
const transpiled = ts.transpileModule(tursoSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
  // Loaded on its own, without the cache that writes clear.
  .replace(/import \{ invalidate \} from '\.\/cache';/, 'const invalidate = async () => {};');
const { query, resolveTursoHttpUrl, encodeHranaArg } = await import(
  `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`
);

describe('Turso Hrana v2 HTTP Pipeline Client', () => {
  it('normalizes libsql://, wss://, ws://, and https:// URLs', () => {
    assert.equal(
      resolveTursoHttpUrl('libsql://saibhajanstudio-s9veda.aws-us-west-2.turso.io/'),
      'https://saibhajanstudio-s9veda.aws-us-west-2.turso.io',
    );
    assert.equal(resolveTursoHttpUrl('wss://db.turso.io'), 'https://db.turso.io');
    assert.equal(resolveTursoHttpUrl('ws://127.0.0.1:8080'), 'http://127.0.0.1:8080');
    assert.equal(resolveTursoHttpUrl('https://db.turso.io/'), 'https://db.turso.io');
  });

  it('encodes SQL arguments into Hrana v2 typed values', () => {
    assert.deepEqual(encodeHranaArg(null), { type: 'null' });
    assert.deepEqual(encodeHranaArg(undefined), { type: 'null' });
    assert.deepEqual(encodeHranaArg(true), { type: 'integer', value: '1' });
    assert.deepEqual(encodeHranaArg(false), { type: 'integer', value: '0' });
    assert.deepEqual(encodeHranaArg(42), { type: 'integer', value: '42' });
    assert.deepEqual(encodeHranaArg(3.5), { type: 'float', value: 3.5 });
    assert.deepEqual(encodeHranaArg('Sai Ram'), { type: 'text', value: 'Sai Ram' });
  });

  it('executes queries via /v2/pipeline without probing /v1/jobs and maps rows to objects', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return Response.json({
        results: [
          {
            type: 'ok',
            response: {
              type: 'execute',
              result: {
                cols: [
                  { name: 'id', decltype: 'TEXT' },
                  { name: 'name', decltype: 'TEXT' },
                  { name: 'golden_voice', decltype: 'INTEGER' },
                  { name: 'meaning', decltype: 'TEXT' },
                ],
                rows: [
                  [
                    { type: 'text', value: 'song-1' },
                    { type: 'text', value: 'Ganesha Sharanam' },
                    { type: 'integer', value: '1' },
                    { type: 'null' },
                  ],
                ],
                affected_row_count: 0,
              },
            },
          },
          { type: 'ok', response: { type: 'close' } },
        ],
      });
    };

    try {
      const rows = await query(
        'SELECT id, name, golden_voice, meaning FROM songs WHERE id = ?',
        ['song-1'],
        {
          TURSO_DATABASE_URL: 'libsql://saibhajanstudio-s9veda.aws-us-west-2.turso.io',
          TURSO_AUTH_TOKEN: 'secret-jwt',
        },
      );

      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://saibhajanstudio-s9veda.aws-us-west-2.turso.io/v2/pipeline');
      assert.equal(calls[0].init.headers.Authorization, 'Bearer secret-jwt');
      const sentBody = JSON.parse(calls[0].init.body);
      assert.equal(sentBody.requests[0].type, 'execute');
      assert.deepEqual(sentBody.requests[0].stmt.args, [{ type: 'text', value: 'song-1' }]);
      assert.equal(sentBody.requests[1].type, 'close');

      assert.deepEqual(rows, [
        {
          id: 'song-1',
          name: 'Ganesha Sharanam',
          golden_voice: 1,
          meaning: null,
        },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('surfaces SQL errors from pipeline responses', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      Response.json({
        results: [
          {
            type: 'error',
            error: { message: 'SQLite error: no such table: missing', code: 'SQLITE_ERROR' },
          },
        ],
      });

    try {
      await assert.rejects(
        () =>
          query('SELECT * FROM missing', [], {
            TURSO_DATABASE_URL: 'libsql://saibhajanstudio-s9veda.aws-us-west-2.turso.io',
            TURSO_AUTH_TOKEN: 'secret-jwt',
          }),
        /no such table: missing/,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
