import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const localStore = new Map();
const idbStore = new Map();
let failNextIdbWrite = false;

const localStorageMock = {
  get length() {
    return localStore.size;
  },
  key(index) {
    return Array.from(localStore.keys())[index] ?? null;
  },
  getItem(key) {
    return localStore.has(key) ? localStore.get(key) : null;
  },
  setItem(key, value) {
    localStore.set(key, String(value));
  },
  removeItem(key) {
    localStore.delete(key);
  },
};

globalThis.localStorage = localStorageMock;
globalThis.__mockAsyncStorage = {
  async getItem(key) {
    return localStorageMock.getItem(key);
  },
  async setItem(key, value) {
    localStorageMock.setItem(key, value);
  },
  async removeItem(key) {
    localStorageMock.removeItem(key);
  },
  async getAllKeys() {
    return Array.from(localStore.keys());
  },
};

const fakeDb = {
  objectStoreNames: { contains: () => true },
  createObjectStore() {},
  close() {},
  transaction() {
    const tx = {
      error: null,
      oncomplete: null,
      onerror: null,
      onabort: null,
    };
    tx.objectStore = () => ({
      get(key) {
        const request = { result: undefined, error: null, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          request.result = idbStore.get(key);
          request.onsuccess?.();
        });
        return request;
      },
      put(value, key) {
        if (failNextIdbWrite) {
          failNextIdbWrite = false;
          throw new DOMException('The storage quota has been exceeded.', 'QuotaExceededError');
        }
        idbStore.set(key, value);
        queueMicrotask(() => tx.oncomplete?.());
        return {};
      },
      delete(key) {
        idbStore.delete(key);
        queueMicrotask(() => tx.oncomplete?.());
        return {};
      },
      getAllKeys() {
        const request = { result: undefined, error: null, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          request.result = Array.from(idbStore.keys());
          request.onsuccess?.();
        });
        return request;
      },
    });
    return tx;
  },
};

globalThis.indexedDB = {
  open() {
    const request = {
      result: undefined,
      onupgradeneeded: null,
      onsuccess: null,
      onerror: null,
      onblocked: null,
    };
    queueMicrotask(() => {
      request.result = fakeDb;
      request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  },
};

const reactNativeMockUrl = `data:text/javascript,${encodeURIComponent(
  "export const Platform = { OS: 'web' };",
)}`;
const asyncStorageMockUrl = `data:text/javascript,${encodeURIComponent(
  'export default globalThis.__mockAsyncStorage;',
)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react-native') {
      return { url: reactNativeMockUrl, shortCircuit: true };
    }
    if (specifier === '@react-native-async-storage/async-storage') {
      return { url: asyncStorageMockUrl, shortCircuit: true };
    }
    if (context.parentURL?.startsWith('file:') && specifier.startsWith('.')) {
      const target = fileURLToPath(new URL(specifier, context.parentURL));
      if (!/\.[a-z]+$/i.test(target) && existsSync(`${target}.ts`)) {
        return { url: pathToFileURL(`${target}.ts`).href, shortCircuit: true };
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

const { kvStorage } = await import('../src/web/lib/kvStorage.ts');
const { DataCache, DEFAULT_CACHE_PREFIX } = await import('../src/web/lib/cacheCore.ts');

beforeEach(() => {
  localStore.clear();
  idbStore.clear();
  failNextIdbWrite = false;
});

test('legacy cache keys remain readable and visible until each value migrates', async () => {
  const songsKey = `${DEFAULT_CACHE_PREFIX}songs:all`;
  const templatesKey = `${DEFAULT_CACHE_PREFIX}templates:all`;
  localStore.set(songsKey, 'cached-songs');
  localStore.set(templatesKey, 'cached-templates');

  const keys = await kvStorage.getAllKeys();
  assert.ok(keys.includes(songsKey));
  assert.ok(keys.includes(templatesKey));
  assert.equal(localStore.get(songsKey), 'cached-songs');
  assert.equal(localStore.get(templatesKey), 'cached-templates');

  assert.equal(await kvStorage.getItem(songsKey), 'cached-songs');
  assert.equal(idbStore.get(songsKey), 'cached-songs');
  assert.equal(localStore.has(songsKey), false);
  assert.equal(localStore.get(templatesKey), 'cached-templates');
});

test('a failed migration write returns and retains the legacy value', async () => {
  const key = `${DEFAULT_CACHE_PREFIX}sessions:all`;
  localStore.set(key, 'cached-sessions');
  failNextIdbWrite = true;

  assert.equal(await kvStorage.getItem(key), 'cached-sessions');
  assert.equal(localStore.get(key), 'cached-sessions');
  assert.equal(idbStore.has(key), false);

  assert.equal(await kvStorage.getItem(key), 'cached-sessions');
  assert.equal(idbStore.get(key), 'cached-sessions');
  assert.equal(localStore.has(key), false);
});

test('setItem removes the old local copy only after a successful IndexedDB write', async () => {
  const key = `${DEFAULT_CACHE_PREFIX}templates:all`;
  localStore.set(key, 'old-value');
  failNextIdbWrite = true;

  await assert.rejects(() => kvStorage.setItem(key, 'new-value'), /quota/i);
  assert.equal(localStore.get(key), 'old-value');
  assert.equal(idbStore.has(key), false);

  await kvStorage.setItem(key, 'new-value');
  assert.equal(idbStore.get(key), 'new-value');
  assert.equal(localStore.has(key), false);
});

test('a cold DataCache serves migrated stale data when the network is unavailable', async () => {
  const key = 'sessions:detail:s1';
  const storageKey = `${DEFAULT_CACHE_PREFIX}${key}`;
  const session = { id: 's1', name: 'Offline Session', items: [] };
  localStore.set(storageKey, JSON.stringify({
    value: session,
    updatedAt: Date.now() - 120_000,
    version: 1,
  }));
  const cache = new DataCache(kvStorage);

  const value = await cache.fetch(key, async () => {
    throw new TypeError('Network request failed');
  }, { ttlMs: 1_000 });

  assert.deepEqual(value, session);
  const migratedEntry = JSON.parse(idbStore.get(storageKey));
  assert.deepEqual(migratedEntry.value, session);
  assert.equal(migratedEntry.version, 1);
  assert.equal(localStore.has(storageKey), false);
});
