/*
 * Service worker for the Sai Bhajan Studio web app.
 *
 * Saves the whole web build on the first visit, so every screen opens without a connection. Bhajans,
 * presentations and other data are kept by the app's own IndexedDB cache (see src/web/lib/cache.ts).
 *
 * `scripts/precache-web.mjs` fills in the two values below after `expo export`.
 */
const BUILD = 'dev';
const PRECACHE = [];

const PREFIX = 'sbs-build-';
const CACHE = `${PREFIX}${BUILD}`;
const SHELL_URL = '/';
const NAVIGATION_TIMEOUT_MS = 4000;

async function precache() {
  const cache = await caches.open(CACHE);
  await cache.add(new Request(SHELL_URL, { cache: 'reload' }));
  await Promise.all(PRECACHE.map(async (url) => {
    // Build files have hashed names, so one an earlier build saved is still right.
    const saved = await caches.match(url);
    if (saved) return cache.put(url, saved);
    return cache.add(url);
  }));
}

self.addEventListener('install', (event) => {
  // All or nothing: after a failed download the previous worker stays in charge.
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // Keep the build before this one for pages that are still open on it.
        const older = keys.filter((key) => key.startsWith('sbs-') && key !== CACHE);
        const previous = older.filter((key) => key.startsWith(PREFIX)).pop();
        return Promise.all(older.filter((key) => key !== previous).map((key) => caches.delete(key)));
      })
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_expo/') ||
    pathname.startsWith('/assets/') ||
    PRECACHE.includes(pathname)
  );
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(SHELL_URL);
  const controller = new AbortController();
  // On a connection that goes nowhere, open the saved app instead of waiting.
  const timer = saved ? setTimeout(() => controller.abort(), NAVIGATION_TIMEOUT_MS) : undefined;
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (saved && response.status >= 500) return saved;
    return response;
  } catch (error) {
    if (saved) return saved;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function handleStaticAsset(request) {
  const saved = await caches.match(request);
  if (saved) return saved;

  const response = await fetch(request);
  // A missing file is answered with the app's HTML, which must not be saved as that file.
  const isPage = (response.headers.get('content-type') || '').includes('text/html');
  if (response.ok && response.type === 'basic' && !isPage) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Leave partial-content requests (audio/video seeking) to the browser.
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(handleStaticAsset(request));
  }
});
