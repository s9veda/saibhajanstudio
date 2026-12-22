import { Platform } from 'react-native';

/**
 * Registers the web service worker (src/public/sw.js) that caches the app
 * shell and static assets. Runs only in production web builds.
 */
export function registerWebServiceWorker(): void {
  if (Platform.OS !== 'web') return;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof __DEV__ !== 'undefined' && __DEV__) return;
  if (!('serviceWorker' in navigator)) return;

  const register = () => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => undefined);
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
