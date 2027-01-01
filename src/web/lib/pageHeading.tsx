import { useEffect, useSyncExternalStore } from 'react';

/** What the top bar shows for a screen: its title and count, which the screen itself works out. */
export interface Heading {
  title: string;
  /** The full line, for wide windows. */
  detail?: string;
  /** Just the count, for narrow ones. */
  count?: string;
}

const headings = new Map<string, Heading>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Renders nothing; hands the screen's heading to the top bar. Screens are told apart by path. */
export function PageHeading({ path, title, detail, count }: Heading & { path: string }) {
  useEffect(() => {
    headings.set(path, { title, detail, count });
    listeners.forEach((listener) => listener());
  }, [path, title, detail, count]);
  return null;
}

export function usePageHeading(path: string): Heading | null {
  const read = () => headings.get(path) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}
