import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { saicommonsApi, setSaiCommonsToken, SaiCommonsUser, SaiCommonsApiError } from '../services/saicommons';

export interface AuthContextType {
  user: SaiCommonsUser | null;
  isLoading: boolean;
  error: string | null;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = 'saicommons_auth_token';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SaiCommonsUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const getStoredToken = async (): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return sessionStorage.getItem(TOKEN_KEY);
    }
    try {
      return await SecureStore.getItemAsync(TOKEN_KEY);
    } catch {
      return null;
    }
  };

  const setStoredToken = async (token: string | null): Promise<void> => {
    if (Platform.OS === 'web') {
      if (token) {
        sessionStorage.setItem(TOKEN_KEY, token);
      } else {
        sessionStorage.removeItem(TOKEN_KEY);
      }
    } else {
      try {
        if (token) {
          await SecureStore.setItemAsync(TOKEN_KEY, token);
        } else {
          await SecureStore.deleteItemAsync(TOKEN_KEY);
        }
      } catch {
        // Silently fail on secure store errors
      }
    }
  };

  const login = async (token: string): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      setSaiCommonsToken(token);
      await setStoredToken(token);
      const sessionUser = await saicommonsApi.session();
      setUser(sessionUser.user);
    } catch (err) {
      const message = err instanceof SaiCommonsApiError ? err.message : 'Login failed';
      setError(message);
      setUser(null);
      setSaiCommonsToken(null);
      await setStoredToken(null);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    setUser(null);
    setError(null);
    setSaiCommonsToken(null);
    await setStoredToken(null);
  };

  const refresh = async (): Promise<void> => {
    if (!user) return;
    try {
      setError(null);
      const sessionUser = await saicommonsApi.session();
      setUser(sessionUser.user);
    } catch (err) {
      const message = err instanceof SaiCommonsApiError ? err.message : 'Session refresh failed';
      setError(message);
      await logout();
    }
  };

  useEffect(() => {
    const initAuth = async (): Promise<void> => {
      try {
        const token = await getStoredToken();
        if (token) {
          setSaiCommonsToken(token);
          const sessionUser = await saicommonsApi.session();
          setUser(sessionUser.user);
        }
      } catch (err) {
        const message = err instanceof SaiCommonsApiError ? err.message : 'Auth initialization failed';
        setError(message);
        setSaiCommonsToken(null);
        await setStoredToken(null);
      } finally {
        setIsLoading(false);
      }
    };
    initAuth();
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, error, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
