import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { type CacheStorageAdapter } from './cacheCore';

const KV_IDB_NAME = 'saibhajanstudio-kv';
const KV_STORE_NAME = 'kv';
const KV_IDB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openKvDb(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    const timeout = setTimeout(() => finish(null), 3000);

    function finish(db: IDBDatabase | null): void {
      if (settled) {
        db?.close();
        return;
      }
      settled = true;
      clearTimeout(timeout);
      if (!db) dbPromise = null;
      resolve(db);
    }

    try {
      const request = indexedDB.open(KV_IDB_NAME, KV_IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(KV_STORE_NAME)) {
          db.createObjectStore(KV_STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (settled) {
          db.close();
          return;
        }
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        finish(db);
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });

  return dbPromise;
}

function tryReadLegacyLocalStorage(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function tryRemoveLegacyLocalStorage(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (localStorage.getItem(key) !== null) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted localStorage environments.
  }
}

async function idbGetItem(db: IDBDatabase, key: string): Promise<string | null> {
  return new Promise<string | null>((resolve, reject) => {
    const tx = db.transaction(KV_STORE_NAME, 'readonly');
    const req = tx.objectStore(KV_STORE_NAME).get(key);
    req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSetItem(db: IDBDatabase, key: string, value: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KV_STORE_NAME, 'readwrite');
    tx.objectStore(KV_STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write was aborted.'));
  });
}

async function idbRemoveItem(db: IDBDatabase, key: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KV_STORE_NAME, 'readwrite');
    tx.objectStore(KV_STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete was aborted.'));
  });
}

async function idbGetAllKeys(db: IDBDatabase): Promise<string[]> {
  return new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(KV_STORE_NAME, 'readonly');
    const req = tx.objectStore(KV_STORE_NAME).getAllKeys();
    req.onsuccess = () => resolve((req.result as IDBValidKey[]).map((k) => String(k)));
    req.onerror = () => reject(req.error);
  });
}

/**
 * Persistent key-value storage backed by IndexedDB on Web (avoiding the ~5 MB
 * `localStorage` quota) and `AsyncStorage` on iOS/Android.
 */
export const kvStorage: CacheStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      const db = await openKvDb();
      if (db) {
        try {
          const val = await idbGetItem(db, key);
          if (val !== null) return val;
          const legacyVal = tryReadLegacyLocalStorage(key);
          if (legacyVal !== null) {
            // Keep the legacy copy unless and until the IndexedDB write commits.
            await idbSetItem(db, key, legacyVal);
            tryRemoveLegacyLocalStorage(key);
            return legacyVal;
          }
          return null;
        } catch {
          // Fall through to AsyncStorage if IndexedDB transaction fails.
        }
      }
    }
    return AsyncStorage.getItem(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      const db = await openKvDb();
      if (db) {
        await idbSetItem(db, key, value);
        tryRemoveLegacyLocalStorage(key);
        return;
      }
    }
    await AsyncStorage.setItem(key, value);
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      tryRemoveLegacyLocalStorage(key);
      const db = await openKvDb();
      if (db) {
        await idbRemoveItem(db, key);
        return;
      }
    }
    await AsyncStorage.removeItem(key);
  },

  async getAllKeys(): Promise<readonly string[]> {
    if (Platform.OS === 'web') {
      const db = await openKvDb();
      if (db) {
        try {
          const [idbKeys, legacyKeys] = await Promise.all([
            idbGetAllKeys(db),
            AsyncStorage.getAllKeys().catch(() => [] as readonly string[]),
          ]);
          return Array.from(new Set([...idbKeys, ...legacyKeys]));
        } catch {
          // Fall through to AsyncStorage if IndexedDB read fails.
        }
      }
    }
    return AsyncStorage.getAllKeys();
  },
};
