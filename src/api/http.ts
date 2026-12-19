export function json(status: number, data: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

export function createJsonResponse(data: unknown, status: number = 200, headers?: Record<string, string>): Response {
  return json(status, data, headers);
}

export function createErrorResponse(error: string, status: number = 400, headers?: Record<string, string>): Response {
  return json(status, { error }, headers);
}

export function resolveRouteParam(
  req: Request,
  resource: string,
  segmentIndex = 1,
  routeValue?: string,
): string | undefined {
  if (routeValue) return decodeURIComponent(routeValue);
  const parts = new URL(req.url).pathname
    .replace(/^\/api(?=\/|$)/, '')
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
