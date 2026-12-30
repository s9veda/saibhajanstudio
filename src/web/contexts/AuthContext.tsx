import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { Platform } from 'react-native';
import { ApiError, getSession, loadToken, logout, readSsoPresenceMarker, setToken, subscribeSsoSync } from '@saicommons/drawer';
import '../lib/saicommons';
import { clearUserCacheScope, setActiveCacheScope } from '../lib/cache';
import { saveForOffline } from '../lib/offlinePrefetch';
import { readSessionUser, saveSessionUser } from '../lib/offlineSession';
import { toSingerUser, type SingerUser } from '../lib/singers';

interface AuthContextValue {
  user: SingerUser | null;
  isLoading: boolean;
  setUser: (user: SingerUser | null) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUserState] = useState<SingerUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const userRef = useRef<SingerUser | null>(null);
  const ssoMarkerRef = useRef<string | null>(null);
  const syncingRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
    setActiveCacheScope(user?.id);
  }, [user]);

  const setUser = useCallback((nextUser: SingerUser | null) => {
    setActiveCacheScope(nextUser?.id);
    if (nextUser) {
      void readSsoPresenceMarker().then((marker) => {
        ssoMarkerRef.current = marker;
      });
    } else {
      ssoMarkerRef.current = null;
    }
    setUserState(nextUser);
  }, []);

  const restoreCurrentSession = useCallback(async (options?: { skipAuth?: boolean }): Promise<SingerUser | null> => {
    const token = options?.skipAuth ? null : await loadToken();
    const marker = await readSsoPresenceMarker();
    if (!token && !marker) {
      ssoMarkerRef.current = null;
      await saveSessionUser(null);
      return null;
    }
    try {
      const { user: sessionUser } = await getSession({ skipAuth: options?.skipAuth || !token });
      ssoMarkerRef.current = await readSsoPresenceMarker();
      const mappedUser = toSingerUser(sessionUser);
      setActiveCacheScope(mappedUser.id);
      await saveSessionUser(mappedUser);
      return mappedUser;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await setToken(null);
        ssoMarkerRef.current = null;
        await saveSessionUser(null);
        return null;
      }
      // No answer from Sai Commons: stay signed in as the last confirmed account. The API still checks every change.
      const unreachable = !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
      const saved = unreachable ? await readSessionUser() : null;
      if (saved) {
        ssoMarkerRef.current = marker;
        setActiveCacheScope(saved.id);
        return saved;
      }
      throw error;
    }
  }, []);

  const refresh = useCallback(async () => {
    const nextUser = await restoreCurrentSession();
    setUserState(nextUser);
  }, [restoreCurrentSession]);

  useEffect(() => {
    let isActive = true;
    void restoreCurrentSession()
      .then((nextUser) => {
        if (isActive) setUserState(nextUser);
      })
      .catch(() => {
        if (isActive) setUserState(null);
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });
    return () => {
      isActive = false;
    };
  }, [restoreCurrentSession]);

  useEffect(() => {
    return subscribeSsoSync(() => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      void (async () => {
        const currentMarker = await readSsoPresenceMarker();
        if (!currentMarker) {
          if (ssoMarkerRef.current !== null) {
            const previousScope = userRef.current?.id;
            ssoMarkerRef.current = null;
            await setToken(null);
            await saveSessionUser(null);
            await clearUserCacheScope(previousScope);
            setActiveCacheScope(null);
            setUserState(null);
          }
          return;
        }
        if (userRef.current !== null && currentMarker === ssoMarkerRef.current) return;
        const nextUser = await restoreCurrentSession({ skipAuth: true });
        setUserState(nextUser);
      })()
        .catch(() => {
          // Keep existing in-memory session if background network check fails transiently.
        })
        .finally(() => {
          syncingRef.current = false;
        });
    });
  }, [restoreCurrentSession]);

  const signOut = useCallback(async () => {
    const previousScope = userRef.current?.id;
    try {
      await logout();
    } catch {
      await setToken(null);
    }
    ssoMarkerRef.current = null;
    await saveSessionUser(null);
    await clearUserCacheScope(previousScope);
    setActiveCacheScope(null);
    setUserState(null);
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (isLoading) return undefined;
    void saveForOffline(Boolean(userId));
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    // Back online: confirm the account and bring the saved data up to date.
    const reconnect = () => {
      void refresh().catch(() => undefined);
      void saveForOffline(Boolean(userId));
    };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [isLoading, userId, refresh]);

  return (
    <AuthContext.Provider value={{ user, isLoading, setUser, refresh, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}