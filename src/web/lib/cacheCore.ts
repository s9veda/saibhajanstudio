export interface CacheStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys?: () => Promise<readonly string[]>;
}

export interface CacheEntry<T> {
  value: T;
  updatedAt: number;
  etag?: string;
  version: number;
}

export type CacheFetchResult<T> =
  | {
      notModified: true;
      etag?: string;
    }
  | {
      notModified?: false;
      value: T;
      etag?: string;
    };

export interface CacheFetchOptions {
  /** Freshness window in ms before a network revalidation is triggered. Defaults to 60_000 (1 min). */
  ttlMs?: number;
  /** Bypass freshness window and force a network fetch (still allows 304 ETag if caller uses it). */
  forceRefresh?: boolean;
  /** Whether to persist to AsyncStorage/localStorage in addition to in-memory cache. Defaults to true. */
  persist?: boolean;
}

export const DEFAULT_CACHE_PREFIX = 'sai-bhajans:cache:v1:';
export const DEFAULT_CACHE_VERSION = 1;
export const DEFAULT_TTL_MS = 60_000;

interface ConditionalFetchOptions {
  url: string;
  init?: RequestInit;
  etag?: string;
  fallbackError: string;
}

/**
 * Performs a conditional HTTP GET using `If-None-Match` when a cached ETag is present.
 * Returns `{ notModified: true }` on HTTP 304 so callers can refresh timestamps without re-parsing payloads.
 */
export async function fetchConditionalJson<T = unknown>({
  url,
  init,
  etag,
  fallbackError,
}: ConditionalFetchOptions): Promise<CacheFetchResult<T>> {
  const headers = new Headers(init?.headers);
  if (etag && !headers.has('If-None-Match')) {
    headers.set('If-None-Match', etag);
  }

  const response = await fetch(url, {
    ...init,
    headers,
  });

  const nextEtag = response.headers.get('etag') || etag;
  if (response.status === 304) {
    return {
      notModified: true,
      etag: nextEtag,
    };
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const row = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
    const message =
      typeof row.message === 'string'
        ? row.message
        : typeof row.error === 'string'
          ? row.error
          : `${fallbackError} (${response.status}).`;
    const err = new Error(message) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  return {
    value: payload as T,
    etag: response.headers.get('etag') || undefined,
  };
}

/**
 * Two-tier (synchronous in-memory + persistent AsyncStorage) cache with in-flight deduplication,
 * generation-guarded mutation safety, and conditional ETag revalidation support.
 */
export class DataCache {
  private readonly memory = new Map<string, CacheEntry<unknown>>();
  private readonly diskHydrating = new Map<string, Promise<CacheEntry<unknown> | null>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly epochs = new Map<string, number>();
  private readonly listeners = new Map<string, Set<(entry: CacheEntry<unknown> | null) => void>>();
  private readonly expired = new Map<string, number>();
  private storage: CacheStorageAdapter | null;
  private readonly prefix: string;
  private readonly version: number;

  constructor(
    storage: CacheStorageAdapter | null = null,
    prefix: string = DEFAULT_CACHE_PREFIX,
    version: number = DEFAULT_CACHE_VERSION,
  ) {
    this.storage = storage;
    this.prefix = prefix;
    this.version = version;
  }

  setStorage(storage: CacheStorageAdapter | null): void {
    this.storage = storage;
  }

  private storageKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  private bumpEpoch(key: string): number {
    const next = (this.epochs.get(key) ?? 0) + 1;
    this.epochs.set(key, next);
    return next;
  }

  private currentEpoch(key: string): number {
    return this.epochs.get(key) ?? 0;
  }

  private notify(key: string, entry: CacheEntry<unknown> | null): void {
    const subs = this.listeners.get(key);
    if (!subs) return;
    for (const listener of subs) {
      listener(entry);
    }
  }

  subscribe<T>(key: string, listener: (entry: CacheEntry<T> | null) => void): () => void {
    let subs = this.listeners.get(key);
    if (!subs) {
      subs = new Set();
      this.listeners.set(key, subs);
    }
    const typedListener = listener as (entry: CacheEntry<unknown> | null) => void;
    subs.add(typedListener);
    return () => {
      subs?.delete(typedListener);
      if (subs && subs.size === 0) {
        this.listeners.delete(key);
      }
    };
  }

  /** Returns the in-memory cached entry synchronously if present. */
  getSync<T>(key: string): CacheEntry<T> | null {
    return (this.memory.get(key) as CacheEntry<T> | undefined) ?? null;
  }

  /** Returns true when a cached entry is within its freshness window. */
  isFresh(entry: CacheEntry<unknown> | null, ttlMs: number = DEFAULT_TTL_MS): boolean {
    if (!entry) return false;
    return Date.now() - entry.updatedAt < ttlMs;
  }

  /**
   * Makes entries under a key prefix revalidate on their next fetch, keeping their values for offline use.
   * Responses still in flight are not stored.
   */
  expire(prefix: string): void {
    this.expired.set(prefix, Date.now());
    for (const key of Array.from(this.inflight.keys())) {
      if (!key.startsWith(prefix)) continue;
      this.bumpEpoch(key);
      this.inflight.delete(key);
    }
  }

  private isUsable(key: string, entry: CacheEntry<unknown> | null, ttlMs: number): boolean {
    if (!this.isFresh(entry, ttlMs)) return false;
    return !Array.from(this.expired).some(([prefix, at]) => key.startsWith(prefix) && entry!.updatedAt <= at);
  }

  /** Reads from memory first, then hydrates from persistent storage if needed. */
  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    const mem = this.getSync<T>(key);
    if (mem) return mem;
    if (!this.storage) return null;

    const existingHydration = this.diskHydrating.get(key);
    if (existingHydration) {
      return (await existingHydration) as CacheEntry<T> | null;
    }

    const startEpoch = this.currentEpoch(key);
    const fullKey = this.storageKey(key);
    const hydrationPromise = this.storage
      .getItem(fullKey)
      .then((raw) => {
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null) return null;
        const record = parsed as Partial<CacheEntry<T>>;
        if (record.version !== this.version || typeof record.updatedAt !== 'number' || !('value' in record)) {
          void this.storage?.removeItem(fullKey).catch(() => undefined);
          return null;
        }
        const entry: CacheEntry<T> = {
          value: record.value as T,
          updatedAt: record.updatedAt,
          etag: typeof record.etag === 'string' ? record.etag : undefined,
          version: this.version,
        };
        if (this.currentEpoch(key) === startEpoch && !this.memory.has(key)) {
          this.memory.set(key, entry);
          this.notify(key, entry);
        }
        return (this.memory.get(key) as CacheEntry<T> | undefined) ?? entry;
      })
      .catch(() => {
        void this.storage?.removeItem(fullKey).catch(() => undefined);
        return null;
      })
      .finally(() => {
        this.diskHydrating.delete(key);
      });

    this.diskHydrating.set(key, hydrationPromise as Promise<CacheEntry<unknown> | null>);
    return (await hydrationPromise) as CacheEntry<T> | null;
  }

  /** Writes a value to memory immediately and persists asynchronously to storage when enabled. */
  async set<T>(
    key: string,
    value: T,
    options?: { etag?: string; persist?: boolean; updatedAt?: number; preserveEpoch?: boolean },
  ): Promise<CacheEntry<T>> {
    if (!options?.preserveEpoch) {
      this.bumpEpoch(key);
    }
    const entry: CacheEntry<T> = {
      value,
      updatedAt: options?.updatedAt ?? Date.now(),
      etag: options?.etag,
      version: this.version,
    };
    this.memory.set(key, entry);
    this.notify(key, entry);

    if (options?.persist !== false && this.storage) {
      try {
        await this.storage.setItem(this.storageKey(key), JSON.stringify(entry));
      } catch {
        // Ignore storage quota or serialization errors so in-memory cache stays intact.
      }
    }

    return entry;
  }

  /**
   * Fetches or returns cached data with deduplication and conditional revalidation.
   * When cached data is still within `ttlMs` and `forceRefresh` is not set, returns immediately.
   */
  async fetch<T>(
    key: string,
    fetcher: (context: { cached: CacheEntry<T> | null }) => Promise<CacheFetchResult<T>>,
    options: CacheFetchOptions = {},
  ): Promise<T> {
    const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    const persist = options.persist !== false;

    const cachedSync = this.getSync<T>(key);
    if (!options.forceRefresh && cachedSync && this.isUsable(key, cachedSync, ttlMs)) {
      return cachedSync.value;
    }

    if (!options.forceRefresh) {
      const existing = this.inflight.get(key);
      if (existing) {
        return existing as Promise<T>;
      }
    }

    const startEpoch = this.currentEpoch(key);
    const runPromise = (async () => {
      const cached = cachedSync ?? (await this.get<T>(key));
      if (!options.forceRefresh && cached && this.isUsable(key, cached, ttlMs) && this.currentEpoch(key) === startEpoch) {
        return cached.value;
      }

      let result: CacheFetchResult<T>;
      try {
        result = await fetcher({ cached });
      } catch (error) {
        const httpStatus = typeof (error as { status?: unknown })?.status === 'number'
          ? (error as { status: number }).status
          : undefined;
        // Serve stale cached data when offline or transient network failure occurs,
        // unless forceRefresh was explicitly requested or the server returned an HTTP error status.
        if (!options.forceRefresh && cached && httpStatus === undefined) {
          return cached.value;
        }
        throw error;
      }

      // If a mutation invalidated or updated this key while the read was in flight, avoid clobbering it.
      if (this.currentEpoch(key) !== startEpoch) {
        if (result.notModified && cached) {
          return cached.value;
        }
        return !result.notModified ? result.value : (cached as CacheEntry<T>).value;
      }

      if (result.notModified) {
        if (!cached) {
          throw new Error(`Received 304 Not Modified for "${key}" without a cached value.`);
        }
        const refreshed = await this.set(key, cached.value, {
          etag: result.etag ?? cached.etag,
          persist,
          preserveEpoch: true,
        });
        return refreshed.value;
      }

      const saved = await this.set(key, result.value, {
        etag: result.etag,
        persist,
        preserveEpoch: true,
      });
      return saved.value;
    })();

    this.inflight.set(key, runPromise);
    try {
      return await runPromise;
    } finally {
      if (this.inflight.get(key) === runPromise) {
        this.inflight.delete(key);
      }
    }
  }

  /** Invalidates a single key or all keys starting with a prefix (memory + persistent storage). */
  async invalidate(keyOrPrefix: string, options?: { prefix?: boolean }): Promise<void> {
    const matchPrefix = Boolean(options?.prefix);
    const matches = (candidate: string) =>
      matchPrefix ? candidate.startsWith(keyOrPrefix) : candidate === keyOrPrefix;

    for (const key of Array.from(this.memory.keys())) {
      if (matches(key)) {
        this.bumpEpoch(key);
        this.memory.delete(key);
        this.notify(key, null);
      }
    }
    for (const key of Array.from(this.inflight.keys())) {
      if (matches(key)) {
        this.bumpEpoch(key);
        this.inflight.delete(key);
      }
    }

    if (!this.storage) return;
    if (!matchPrefix) {
      this.bumpEpoch(keyOrPrefix);
      await this.storage.removeItem(this.storageKey(keyOrPrefix)).catch(() => undefined);
      return;
    }

    if (this.storage.getAllKeys) {
      try {
        const allKeys = await this.storage.getAllKeys();
        const fullPrefix = this.storageKey(keyOrPrefix);
        const matchingFullKeys = allKeys.filter((fullKey) => fullKey.startsWith(fullPrefix));
        await Promise.all(matchingFullKeys.map((fullKey) => this.storage?.removeItem(fullKey).catch(() => undefined)));
      } catch {
        // Ignore storage errors during prefix cleanup.
      }
    }
  }

  /** Clears all cache entries from memory and persistent storage (useful in tests or hard resets). */
  async clearAll(): Promise<void> {
    await this.invalidate('', { prefix: true });
  }
}
