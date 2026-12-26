import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DataCache, fetchConditionalJson } from '../src/web/lib/cacheCore.ts';

function createMemoryStorage({ throwOnSet = false } = {}) {
  const store = new Map();
  return {
    store,
    adapter: {
      async getItem(key) {
        return store.has(key) ? store.get(key) : null;
      },
      async setItem(key, value) {
        if (throwOnSet) {
          throw new Error('QuotaExceededError');
        }
        store.set(key, value);
      },
      async removeItem(key) {
        store.delete(key);
      },
      async getAllKeys() {
        return Array.from(store.keys());
      },
    },
  };
}

describe('DataCache (in-memory + AsyncStorage SWR layer)', () => {
  it('hydrates persisted values across fresh cache instances', async () => {
    const { adapter } = createMemoryStorage();
    const writer = new DataCache(adapter);
    await writer.set('songs:all', [{ id: '1', name: 'Om Sai Ram' }], { etag: '"abc"' });

    const coldReader = new DataCache(adapter);
    assert.equal(coldReader.getSync('songs:all'), null);

    const hydrated = await coldReader.get('songs:all');
    assert.deepEqual(hydrated?.value, [{ id: '1', name: 'Om Sai Ram' }]);
    assert.equal(hydrated?.etag, '"abc"');
    assert.deepEqual(coldReader.getSync('songs:all')?.value, [{ id: '1', name: 'Om Sai Ram' }]);
  });

  it('serves fresh entries without network calls and deduplicates concurrent refreshes', async () => {
    const { adapter } = createMemoryStorage();
    const cache = new DataCache(adapter);
    let fetchCount = 0;

    const first = await cache.fetch(
      'templates:all',
      async () => {
        fetchCount += 1;
        return { value: [{ id: 't1', name: 'Default' }], etag: '"t-1"' };
      },
      { ttlMs: 60_000 },
    );
    assert.equal(fetchCount, 1);
    assert.deepEqual(first, [{ id: 't1', name: 'Default' }]);

    const cached = await cache.fetch(
      'templates:all',
      async () => {
        fetchCount += 1;
        return { value: [{ id: 't2', name: 'Changed' }] };
      },
      { ttlMs: 60_000 },
    );
    assert.equal(fetchCount, 1);
    assert.deepEqual(cached, [{ id: 't1', name: 'Default' }]);

    let releaseFetch;
    const gate = new Promise((resolve) => {
      releaseFetch = resolve;
    });
    const p1 = cache.fetch(
      'pitches:all',
      async () => {
        fetchCount += 1;
        await gate;
        return { value: [{ id: 'p1' }] };
      },
      { ttlMs: 0 },
    );
    const p2 = cache.fetch(
      'pitches:all',
      async () => {
        fetchCount += 1;
        return { value: [{ id: 'p2' }] };
      },
      { ttlMs: 0 },
    );
    releaseFetch();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(fetchCount, 2);
    assert.deepEqual(r1, [{ id: 'p1' }]);
    assert.deepEqual(r2, [{ id: 'p1' }]);
  });

  it('supports conditional 304 Not Modified responses and updates ETag metadata', async () => {
    const { adapter } = createMemoryStorage();
    const cache = new DataCache(adapter);

    await cache.set('songs:all', [{ id: 's1', name: 'Bhajan 1' }], {
      etag: '"etag-v1"',
      updatedAt: Date.now() - 120_000,
    });

    let seenEtag = null;
    const result = await cache.fetch(
      'songs:all',
      async ({ cached }) => {
        seenEtag = cached?.etag ?? null;
        return { notModified: true, etag: '"etag-v1"' };
      },
      { ttlMs: 1_000 },
    );

    assert.equal(seenEtag, '"etag-v1"');
    assert.deepEqual(result, [{ id: 's1', name: 'Bhajan 1' }]);
    assert.equal(cache.isFresh(cache.getSync('songs:all'), 60_000), true);
  });

  it('prevents an in-flight read from overwriting a newer invalidation', async () => {
    const { adapter } = createMemoryStorage();
    const cache = new DataCache(adapter);

    let finishRead;
    const readGate = new Promise((resolve) => {
      finishRead = resolve;
    });

    const inFlightRead = cache.fetch('songs:all', async () => {
      await readGate;
      return { value: [{ id: 'stale-song' }] };
    });

    await cache.invalidate('songs:all');
    finishRead();
    await inFlightRead;

    assert.equal(cache.getSync('songs:all'), null);
    assert.equal(await cache.get('songs:all'), null);
  });

  it('revalidates expired entries, keeps them for offline use, and drops reads already in flight', async () => {
    const cache = new DataCache(createMemoryStorage().adapter);
    await cache.set('songs:all', 'old view');
    await cache.set('templates:all', 'untouched');
    let release;
    const inFlight = cache.fetch('sessions:all', () => new Promise((resolve) => { release = resolve; }));
    await new Promise((resolve) => setImmediate(resolve));

    cache.expire('songs:');
    cache.expire('sessions:');
    release({ value: 'previous account' });
    await inFlight;
    assert.equal(cache.getSync('sessions:all'), null);

    const offline = async () => { throw new Error('offline'); };
    assert.equal(await cache.fetch('songs:all', offline), 'old view');
    assert.equal(await cache.fetch('templates:all', offline), 'untouched');
    await new Promise((resolve) => setTimeout(resolve, 2));
    assert.equal(await cache.fetch('songs:all', async () => ({ value: 'new view' })), 'new view');
    assert.equal(await cache.fetch('songs:all', offline), 'new view');
  });

  it('invalidates only matching prefix keys and tolerates storage quota errors', async () => {
    const { adapter } = createMemoryStorage({ throwOnSet: true });
    const cache = new DataCache(adapter);

    await cache.set('songs:all', ['song']);
    await cache.set('user:u1:singers:all', ['singer-u1']);
    await cache.set('user:u2:singers:all', ['singer-u2']);

    assert.deepEqual(cache.getSync('songs:all')?.value, ['song']);
    await cache.invalidate('user:u1:', { prefix: true });

    assert.equal(cache.getSync('user:u1:singers:all'), null);
    assert.deepEqual(cache.getSync('user:u2:singers:all')?.value, ['singer-u2']);
    assert.deepEqual(cache.getSync('songs:all')?.value, ['song']);
  });
});

describe('fetchConditionalJson', () => {
  it('sends If-None-Match and handles 304 and 200 responses', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), headers: new Headers(init?.headers) });
      if (calls.length === 1) {
        return new Response(JSON.stringify([{ id: '1' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"hash-1"' },
        });
      }
      return new Response(null, {
        status: 304,
        headers: { ETag: '"hash-1"' },
      });
    };

    try {
      const first = await fetchConditionalJson({
        url: 'https://api.test/songs',
        fallbackError: 'Songs failed',
      });
      assert.equal(first.notModified, undefined);
      assert.equal(first.etag, '"hash-1"');
      assert.deepEqual(first.value, [{ id: '1' }]);

      const second = await fetchConditionalJson({
        url: 'https://api.test/songs',
        etag: first.etag,
        fallbackError: 'Songs failed',
      });
      assert.equal(second.notModified, true);
      assert.equal(calls[1].headers.get('if-none-match'), '"hash-1"');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('serves stale cached entries on network failure unless forceRefresh or HTTP error status', async () => {
    const { adapter } = createMemoryStorage();
    const cache = new DataCache(adapter);
    await cache.set('sessions:detail:s1', { id: 's1', name: 'Offline Session' }, {
      updatedAt: Date.now() - 120_000,
    });

    const stale = await cache.fetch(
      'sessions:detail:s1',
      async () => {
        throw new TypeError('Network request failed');
      },
      { ttlMs: 1_000 },
    );
    assert.deepEqual(stale, { id: 's1', name: 'Offline Session' });

    await assert.rejects(
      () =>
        cache.fetch(
          'sessions:detail:s1',
          async () => {
            throw new TypeError('Network request failed');
          },
          { ttlMs: 1_000, forceRefresh: true },
        ),
      /Network request failed/,
    );

    await assert.rejects(
      () =>
        cache.fetch(
          'sessions:detail:s1',
          async () => {
            const err = new Error('Not found');
            err.status = 404;
            throw err;
          },
          { ttlMs: 1_000 },
        ),
      /Not found/,
    );
  });
});
