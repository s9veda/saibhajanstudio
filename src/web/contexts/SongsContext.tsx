import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { useTranslation } from '../i18n';
import { useAuth } from './AuthContext';
import {
  fetchSongs,
  getCachedSongs,
  getCachedSongsSync,
  type Song,
} from '../lib/songs';
import { appCache, CACHE_KEYS } from '../lib/cache';
import { useLatestRef } from '../hooks/useLatestRef';

const SAVED_SONGS_KEY = 'sai-bhajans:saved-song-ids';

interface SongCatalogValue {
  songs: Song[];
  isLoading: boolean;
  error: string | null;
  refreshSongs: () => Promise<void>;
}

interface FavoriteSongsValue {
  savedSongIds: string[];
  toggleSavedSong: (songId: string) => Promise<void>;
}

const SongCatalogContext = createContext<SongCatalogValue | null>(null);
const FavoriteSongsContext = createContext<FavoriteSongsValue | null>(null);

export function SongsProvider({ children }: PropsWithChildren) {
  const { t } = useTranslation();
  const tRef = useLatestRef(t);
  const initialCachedSongs = getCachedSongsSync();
  const [songs, setSongs] = useState<Song[]>(() => initialCachedSongs ?? []);
  const songsCountRef = useRef(initialCachedSongs?.length ?? 0);
  const [savedSongIds, setSavedSongIds] = useState<string[]>([]);
  const savedSongIdsRef = useRef<string[]>([]);
  const [isLoading, setIsLoading] = useState(() => !initialCachedSongs);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const accountId = user?.id ?? null;
  const loadedAccountRef = useRef<string | null>(null);

  // The catalog marks which bhajans the account created, so read it again when the account changes.
  useEffect(() => {
    if (loadedAccountRef.current === accountId) return;
    loadedAccountRef.current = accountId;
    void fetchSongs().then(setSongs).catch(() => {});
  }, [accountId]);

  useEffect(() => {
    songsCountRef.current = songs.length;
  }, [songs.length]);

  const refreshSongs = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setSongs(await fetchSongs({ forceRefresh: true }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tRef.current('songs.unableToLoadSongs'));
    } finally {
      setIsLoading(false);
    }
  }, [tRef]);

  const toggleSavedSong = useCallback(async (songId: string) => {
    const currentIds = savedSongIdsRef.current;
    const nextIds = currentIds.includes(songId)
      ? currentIds.filter((id) => id !== songId)
      : [...currentIds, songId];

    savedSongIdsRef.current = nextIds;
    setSavedSongIds(nextIds);
    await AsyncStorage.setItem(SAVED_SONGS_KEY, JSON.stringify(nextIds));
  }, []);

  useEffect(() => {
    let isActive = true;

    // Hydrate cached catalog from AsyncStorage/localStorage immediately before network revalidation.
    void getCachedSongs().then((cachedSongs) => {
      if (!isActive || !cachedSongs?.length) return;
      songsCountRef.current = cachedSongs.length;
      setSongs((current) => (current.length > 0 ? current : cachedSongs));
      setIsLoading(false);
    });

    // Keep context synced when mutations invalidate or update the songs cache.
    const unsubscribe = appCache.subscribe<Song[]>(CACHE_KEYS.songsAll, (entry) => {
      if (isActive && entry?.value) {
        songsCountRef.current = entry.value.length;
        setSongs(entry.value);
        setIsLoading(false);
      }
    });

    void fetchSongs({ forceRefresh: true })
      .then((loadedSongs) => {
        if (isActive) {
          songsCountRef.current = loadedSongs.length;
          setSongs(loadedSongs);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        // Only surface an error screen when we have no cached songs to display.
        if (isActive && songsCountRef.current === 0) {
          setError(cause instanceof Error ? cause.message : tRef.current('songs.unableToLoadSongs'));
        }
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });
    void AsyncStorage.getItem(SAVED_SONGS_KEY).then((storedIds) => {
      if (!isActive) return;
      if (!storedIds) return;
      try {
        const parsedIds: unknown = JSON.parse(storedIds);
        if (Array.isArray(parsedIds) && parsedIds.every((id) => typeof id === 'string')) {
          savedSongIdsRef.current = parsedIds;
          setSavedSongIds(parsedIds);
        }
      } catch {
        void AsyncStorage.removeItem(SAVED_SONGS_KEY);
      }
    });
    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [tRef]);

  const catalogValue = useMemo(
    () => ({ songs, isLoading, error, refreshSongs }),
    [songs, isLoading, error, refreshSongs],
  );
  const favoriteValue = useMemo(
    () => ({ savedSongIds, toggleSavedSong }),
    [savedSongIds, toggleSavedSong],
  );

  return (
    <SongCatalogContext.Provider value={catalogValue}>
      <FavoriteSongsContext.Provider value={favoriteValue}>
        {children}
      </FavoriteSongsContext.Provider>
    </SongCatalogContext.Provider>
  );
}

export function useSongCatalog() {
  const context = useContext(SongCatalogContext);
  if (!context) {
    throw new Error('useSongCatalog must be used inside SongsProvider.');
  }
  return context;
}

export function useFavoriteSongs() {
  const context = useContext(FavoriteSongsContext);
  if (!context) {
    throw new Error('useFavoriteSongs must be used inside SongsProvider.');
  }
  return context;
}

export function useSongs() {
  return { ...useSongCatalog(), ...useFavoriteSongs() };
}