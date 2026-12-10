import { router } from 'expo-router';

/**
 * Dismisses the active stack route when possible, falling back to `router.back()`
 * or replacing with an explicit tab route (e.g. after direct URL load on web).
 */
export function navigateBackOrReplace(fallbackHref: '/' | '/live' | '/presentation' | '/pitches') {
  try {
    if (router.canDismiss()) {
      router.dismiss();
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
  } catch {
    // Fall through to explicit route replacement when stack state cannot be inspected or popped.
  }
  router.replace(fallbackHref);
}
