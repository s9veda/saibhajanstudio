export function json(status: number, data: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

export function convertSnakeToCamel<T = any>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map(convertSnakeToCamel) as T;
  }
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  const camelCased: Record<string, unknown> = {};
  for (const key in obj as Record<string, unknown>) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
    camelCased[camelKey] = (obj as Record<string, unknown>)[key];
  }
  return camelCased as T;
}

export function normalizeCenterIds(raw: unknown): number[] {
  let candidates: unknown[] = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        candidates = parsed;
      }
    } catch {
      candidates = raw.split(',');
    }
  }
  const unique = new Set<number>();
  for (const item of candidates) {
    const parsed = typeof item === 'number' ? item : Number(String(item).trim());
    if (Number.isInteger(parsed) && parsed > 0) {
      unique.add(parsed);
    }
  }
  return Array.from(unique);
}

export function resolveRouteParam(
  req: Request,
  resource: string,
  segmentIndex = 1,
  routeValue?: string,
): string | undefined {
  if (routeValue) return routeValue;
  const parts = new URL(req.url).pathname
    .split('/')
    .filter(Boolean);
  if (parts[0] === resource && parts[segmentIndex]) {
    return decodeURIComponent(parts[segmentIndex]);
  }
  return undefined;
}

const DEFAULT_ALLOW_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-API-Key',
  'Accept',
  'Cache-Control',
  'Pragma',
  'If-None-Match',
  'Range',
];

function normalizeEtag(value: string): string {
  return value.trim().replace(/^W\//i, '');
}

export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const target = normalizeEtag(etag);
  return ifNoneMatch
    .split(',')
    .map((candidate) => candidate.trim())
    .some((candidate) => candidate === '*' || normalizeEtag(candidate) === target);
}

async function computeStrongEtag(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `"${hex}"`;
}

export async function applyConditionalCacheHeaders(
  request: Request,
  response: Response,
  cacheControl: string,
): Promise<Response> {
  if (request.method !== 'GET' || response.status !== 200) {
    return response;
  }

  const body = await response.arrayBuffer();
  const etag = await computeStrongEtag(body);
  const headers = new Headers(response.headers);
  headers.set('ETag', etag);
  headers.set('Cache-Control', cacheControl);

  if (etagMatches(request.headers.get('if-none-match'), etag)) {
    headers.delete('Content-Length');
    return new Response(null, { status: 304, headers });
  }

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function corsHeaders(request: Request, _env?: unknown): Record<string, string> {
  const requestOrigin = request.headers.get('origin');
  const origin = requestOrigin || '*';
  const requestedHeaders = (request.headers.get('access-control-request-headers') || '')
    .split(',')
    .map((header) => header.trim())
    .filter((header) => /^[a-z0-9-]+$/i.test(header));
  const seen = new Set(DEFAULT_ALLOW_HEADERS.map((header) => header.toLowerCase()));
  const allowHeaders = [...DEFAULT_ALLOW_HEADERS];
  for (const header of requestedHeaders) {
    if (!seen.has(header.toLowerCase())) {
      seen.add(header.toLowerCase());
      allowHeaders.push(header);
    }
  }
  const varyParts = [...(requestOrigin ? ['Origin'] : []), ...(requestedHeaders.length ? ['Access-Control-Request-Headers'] : [])];

  return {
    'Access-Control-Allow-Origin': origin,
    ...(requestOrigin ? { 'Access-Control-Allow-Credentials': 'true' } : {}),
    ...(varyParts.length ? { Vary: varyParts.join(', ') } : {}),
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': allowHeaders.join(', '),
    'Access-Control-Expose-Headers': 'ETag, Content-Range, Accept-Ranges, Content-Length, Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

/** Compares two secrets without leaking their contents through timing. */
export async function equalSecret(provided: string | null, expected: string): Promise<boolean> {
  if (!provided) return false;
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(provided), digest(expected)]);
  return a.reduce((diff, byte, index) => diff | (byte ^ b[index]), 0) === 0;
}
