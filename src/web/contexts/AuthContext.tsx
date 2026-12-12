import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { loadToken, readSsoPresenceMarker, setToken, subscribeSsoSync } from '@saicommons/drawer';
import { SaiCommonsApiError, saicommonsApi, setSaiCommonsToken } from '../lib/saicommons';
import { clearUserCacheScope, setActiveCacheScope } from '../lib/cache';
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
    setSaiCommonsToken(token);
    const marker = await readSsoPresenceMarker();
    if (!token && !marker) {
      ssoMarkerRef.current = null;
      return null;
    }
    try {
      const { user: sessionUser } = await saicommonsApi.session({ skipAuth: options?.skipAuth || !token });
      ssoMarkerRef.current = await readSsoPresenceMarker();
      const mappedUser = toSingerUser(sessionUser);
      setActiveCacheScope(mappedUser.id);
      return mappedUser;
    } catch (error) {
      if (error instanceof SaiCommonsApiError && error.status === 401) {
        setSaiCommonsToken(null);
        await setToken(null);
        ssoMarkerRef.current = null;
        return null;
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
            setSaiCommonsToken(null);
            await setToken(null);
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
      await saicommonsApi.logout();
    } catch {
      // Clear local session even if the logout request fails.
    }
    await setToken(null);
    setSaiCommonsToken(null);
    ssoMarkerRef.current = null;
    await clearUserCacheScope(previousScope);
    setActiveCacheScope(null);
    setUserState(null);
  }, []);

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