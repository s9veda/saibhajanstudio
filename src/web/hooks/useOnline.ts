import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { apiBaseUrl } from '../lib/songs';

const CHECK_MS = 30_000;
const TIMEOUT_MS = 5_000;

/** Whether the API can be reached: a network can be up and still lead nowhere. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        // Any answer counts. The root path reads nothing from the database.
        await fetch(`${apiBaseUrl}/`, { cache: 'no-store', signal: controller.signal });
        if (active) setOnline(true);
      } catch {
        if (active) setOnline(false);
      } finally {
        clearTimeout(timer);
      }
    };
    void check();
    const interval = setInterval(() => void check(), CHECK_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    const onWeb = Platform.OS === 'web' && typeof window !== 'undefined';
    const lost = () => setOnline(false);
    const back = () => void check();
    if (onWeb) {
      window.addEventListener('offline', lost);
      window.addEventListener('online', back);
    }
    return () => {
      active = false;
      clearInterval(interval);
      appState.remove();
      if (onWeb) {
        window.removeEventListener('offline', lost);
        window.removeEventListener('online', back);
      }
    };
  }, []);

  return online;
}
