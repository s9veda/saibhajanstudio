import AsyncStorage from '@react-native-async-storage/async-storage';
import { DataCache } from './cacheCore';

export * from './cacheCore';

export const appCache = new DataCache({
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
  getAllKeys: () => AsyncStorage.getAllKeys(),
});

export const CACHE_KEYS = {
  songsAll: 'songs:all',
  songDetail: (songId: string) => `songs:detail:${songId}`,
  songDetailPrefix: 'songs:detail:',
  templatesAll: 'templates:all',
  sessionsAll: 'sessions:all',
  sessionDetail: (sessionId: string) => `sessions:detail:${sessionId}`,
  sessionDetailPrefix: 'sessions:detail:',
  userPrefix: (scope: string) => `user:${scope}:`,
  singersAll: (scope: string) => `user:${scope}:singers:all`,
  pitchesAll: (scope: string) => `user:${scope}:pitches:all`,
  centersAll: (scope: string) => `user:${scope}:centers:all`,
};

export const CACHE_TTLS = {
  songsMs: 5 * 60_000,
  songDetailMs: 5 * 60_000,
  templatesMs: 5 * 60_000,
  sessionsMs: 60_000,
  singersMs: 2 * 60_000,
  pitchesMs: 2 * 60_000,
  centersMs: 5 * 60_000,
};

let activeCacheScope = 'public';

export function setActiveCacheScope(userId: string | null | undefined): void {
  activeCacheScope = userId?.trim() || 'public';
}

export function getActiveCacheScope(): string {
  return activeCacheScope;
}

export async function clearUserCacheScope(scope?: string): Promise<void> {
  const target = scope?.trim() || activeCacheScope;
  await appCache.invalidate(CACHE_KEYS.userPrefix(target), { prefix: true });
}
