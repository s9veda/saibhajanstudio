import { DataCache } from './cacheCore';
import { kvStorage } from './kvStorage';

export * from './cacheCore';

export const appCache = new DataCache(kvStorage);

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
  templateMedia: (folder: string) => `templateFiles:${folder}`,
};

export const CACHE_TTLS = {
  songsMs: 5 * 60_000,
  songDetailMs: 5 * 60_000,
  templatesMs: 5 * 60_000,
  sessionsMs: 60_000,
  singersMs: 2 * 60_000,
  pitchesMs: 2 * 60_000,
  centersMs: 5 * 60_000,
  templateMediaMs: 2 * 60_000,
};

let activeCacheScope = 'public';

export function setActiveCacheScope(userId: string | null | undefined): void {
  const next = userId?.trim() || 'public';
  if (next === activeCacheScope) return;
  activeCacheScope = next;
  // Bhajan and presentation responses mark what the account created, so read them again.
  appCache.expire('songs:');
  appCache.expire('sessions:');
}

export function getActiveCacheScope(): string {
  return activeCacheScope;
}

export async function clearUserCacheScope(scope?: string): Promise<void> {
  const target = scope?.trim() || activeCacheScope;
  await appCache.invalidate(CACHE_KEYS.userPrefix(target), { prefix: true });
}
