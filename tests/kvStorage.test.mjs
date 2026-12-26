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
