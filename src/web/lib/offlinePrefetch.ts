import { fetchPresentationSessions, fetchPresentationTemplates } from './presentation';
import { fetchAccountCenters, fetchSingers, fetchSingerSongPitches } from './singers';
import { fetchSongs } from './songs';

/**
 * Saves what the screens read, so they work without a connection even if not opened before.
 * Each request is skipped while its saved copy is fresh, and fails quietly offline.
 */
export async function saveForOffline(signedIn: boolean): Promise<void> {
  // Browsers may otherwise clear saved data when space runs low.
  if (typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => undefined);
  await Promise.allSettled([
    fetchSongs(),
    fetchPresentationSessions(),
    fetchPresentationTemplates(),
    ...(signedIn ? [fetchSingers(), fetchSingerSongPitches(), fetchAccountCenters()] : []),
  ]);
}
