import { useSyncExternalStore } from 'react';
import type { LayoutChangeEvent } from 'react-native';

/**
 * Heights of the green title block at the top of each screen, so the left navigation can start below it.
 * Screens without the block never report one.
 */
const DEFAULT_HEIGHT = 55;
const PATHS_WITH_HEADER = ['/', '/saved', '/pitches', '/live', '/presentation', '/templates'];
const heights = new Map<string, number>();
const listeners = new Set<() => void>();

export function onTabHeaderLayout(path: string) {
  return (event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout;
    // Hidden tabs can report zero; keep the last real height.
    if (!height || heights.get(path) === height) return;
    heights.set(path, height);
    listeners.forEach((listener) => listener());
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTabHeaderHeight(path: string): number {
  const read = () => (PATHS_WITH_HEADER.includes(path) ? heights.get(path) ?? DEFAULT_HEIGHT : 0);
  return useSyncExternalStore(subscribe, read, read);
}
