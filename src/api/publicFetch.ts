const MAX_REDIRECTS = 5;

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (host.includes(':')) {
    // Loopback, unspecified, IPv4-mapped, unique-local, and link-local IPv6.
    return host === '::1' || host === '::' || host.startsWith('::ffff:') || /^(f[cd]|fe[89ab])/.test(host);
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) return false;
  const [a, b] = ipv4.slice(1).map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function isPublicHttpUrl(url: URL): boolean {
  return (url.protocol === 'http:' || url.protocol === 'https:') && !isBlockedHostname(url.hostname);
}

/**
 * Fetches a caller-supplied URL, re-checking every redirect hop.
 * Returns null when the URL or a redirect target is not a public HTTP address.
 */
export async function fetchPublicUrl(url: URL, init: RequestInit = {}): Promise<Response | null> {
  let target = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isPublicHttpUrl(target)) return null;
    const response = await fetch(target.toString(), { ...init, redirect: 'manual' });
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (!location) return response;
    target = new URL(location, target);
  }
  return null;
}
