import { router, type Href } from 'expo-router';
import { Platform, type GestureResponderEvent } from 'react-native';

export type PreviewTarget = { pathname: string; params?: Record<string, string> };

/** The web address of a screen: `[id]` is filled from the params and the rest become the query. */
export function previewPath({ pathname, params = {} }: PreviewTarget): string {
  const query = new URLSearchParams(params);
  const path = pathname.replace('/(tabs)', '').replace(/\[(\w+)\]/g, (_, name: string) => {
    const value = query.get(name) ?? '';
    query.delete(name);
    return encodeURIComponent(value);
  }) || '/';
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

/** On the web, Cmd+click (Mac) or Ctrl+click opens the target in a new tab and switches to it. Returns whether it did. */
export function openedInNewTab(event: GestureResponderEvent | undefined, target: PreviewTarget): boolean {
  if (Platform.OS !== 'web') return false;
  const click = event as unknown as { metaKey?: boolean; ctrlKey?: boolean } | undefined;
  if (!click?.metaKey && !click?.ctrlKey) return false;
  // Opened during the click, the browser would copy Cmd/Ctrl+click and keep the tab in the background.
  // Just after it, the new tab is brought to the front, and the click still counts for the popup blocker.
  const path = previewPath({ ...target, params: { ...target.params, newTab: '1' } });
  setTimeout(() => window.open(path, '_blank', 'noopener'), 0);
  return true;
}

/**
 * Leaves a preview that has its own tab (`newTab=1`) by closing the tab. `leave` runs instead when the
 * browser will not close it, such as a copied link opened by hand.
 */
export function closePreview(newTab: string | string[] | undefined, leave: () => void): void {
  if (Platform.OS !== 'web' || newTab !== '1') return leave();
  window.close();
  // A closed tab never gets here.
  setTimeout(leave, 200);
}

/** Opens a preview screen, in a new tab when asked for. */
export function openPreview(event: GestureResponderEvent | undefined, target: PreviewTarget): void {
  if (!openedInNewTab(event, target)) router.push(target as Href);
}
