import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/** Where the main sections are listed: tabs along the bottom, or a navigation column on the left. */
export type NavLayout = 'bottom' | 'left';

/** From this window width the left navigation stays on screen; below it, it opens on demand. */
export const PINNED_NAV_MIN_WIDTH = 900;
export const PINNED_NAV_WIDTH = 200;

const STORAGE_KEY = 'sai-bhajans:nav-layout';
const listeners = new Set<() => void>();
let layout: NavLayout = 'bottom';
let isLoaded = false;

function publish(next: NavLayout) {
  layout = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Read after mounting, so the pre-rendered web page and its first client render match.
  if (!isLoaded) {
    isLoaded = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (stored === 'left') publish('left');
      })
      .catch(() => {});
  }
  return () => {
    listeners.delete(listener);
  };
}

export function setNavLayout(next: NavLayout) {
  isLoaded = true;
  publish(next);
  void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
}

export function useNavLayout(): NavLayout {
  return useSyncExternalStore(subscribe, () => layout, () => 'bottom' as const);
}
