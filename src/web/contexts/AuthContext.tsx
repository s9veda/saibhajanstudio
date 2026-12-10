import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { loadToken, setToken } from '@saicommons/drawer';
import { SaiCommonsApiError, saicommonsApi, setSaiCommonsToken } from '../lib/saicommons';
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
  const [user, setUser] = useState<SingerUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const token = await loadToken();
      setSaiCommonsToken(token);
      if (!token) {
        setUser(null);
        return;
      }
      const { user: sessionUser } = await saicommonsApi.session();
      setUser(toSingerUser(sessionUser));
    } catch (error) {
      if (error instanceof SaiCommonsApiError && error.status === 401) {
        setSaiCommonsToken(null);
        await setToken(null);
        setUser(null);
      } else {
        throw error;
      }
    }
  }, []);

  useEffect(() => {
    let isActive = true;
    void loadToken()
      .then(async (token) => {
        setSaiCommonsToken(token);
        if (!token) {
          if (isActive) setUser(null);
          return;
        }
        const { user: sessionUser } = await saicommonsApi.session();
        if (isActive) setUser(toSingerUser(sessionUser));
      })
      .catch(async (error: unknown) => {
        if (error instanceof SaiCommonsApiError && error.status === 401) {
          setSaiCommonsToken(null);
          await setToken(null);
        }
        if (isActive) setUser(null);
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });
    return () => {
      isActive = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    await setToken(null);
    setSaiCommonsToken(null);
    setUser(null);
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