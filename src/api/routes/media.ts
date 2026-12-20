import type { Env, ExecutionContextLike, R2ObjectLike } from '../env';
import { etagMatches, json } from '../http';

const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ['image/', 'audio/', 'video/'] as const;
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
};

function sanitizeFolder(raw?: string | null): string {
  const cleaned = String(raw || '')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .map((segment) => segment.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .join('/');
  return cleaned || 'templates';
}

function sanitizeFilename(rawName?: string | null): string {
  const basename = String(rawName || 'media')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'media';
  const cleaned = basename.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+/, '');
  return (cleaned || 'media').slice(0, 120);
}

function inferContentType(declaredType: string | undefined, filename: string): string | null {
  const normalized = String(declaredType || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_MIME_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return normalized;
  }
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return EXT_TO_MIME[ext] ?? null;
}

function encodeMediaKey(key: string): string {
  return key
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildPublicMediaUrl(reqOrigin: string, key: string, env: Env): string {
  const encoded = encodeMediaKey(key);
  const publicBase = env.MEDIA_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (publicBase) {
    return `${publicBase}/${encoded}`;
  }
  return `${reqOrigin}/media/${encoded}`;
}

function getEdgeCache(): {
  match: (req: Request) => Promise<Response | undefined>;
  put: (req: Request, res: Response) => Promise<void>;
} | undefined {
  if (typeof caches === 'undefined') return undefined;
  return (caches as unknown as {
    default?: {
      match: (req: Request) => Promise<Response | undefined>;
      put: (req: Request, res: Response) => Promise<void>;
    };
  }).default;
}

function decodeMediaKey(rawKey?: string): string | null {
  if (!rawKey) return null;
  const parts = rawKey.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const decoded: string[] = [];
  for (const part of parts) {
    let value: string;
    try {
      value = decodeURIComponent(part);
    } catch {
      return null;
    }
    if (!value || value === '.' || value === '..' || value.includes('\0') || /[\x00-\x1f\x7f]/.test(value)) {
      return null;
    }
    decoded.push(value);
  }
  return decoded.join('/');
}

function formatObjectEtag(obj: R2ObjectLike): string | undefined {
  if (obj.httpEtag) return obj.httpEtag;
  const raw = obj.etag?.replace(/^"+|"+$/g, '');
  return raw ? `"${raw}"` : undefined;
}

function baseMediaHeaders(obj: R2ObjectLike, key: string): Headers {
  const headers = new Headers();
  const contentType =
    obj.httpMetadata?.contentType ||
    inferContentType(undefined, key) ||
    'application/octet-stream';
  headers.set('Content-Type', contentType);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', obj.httpMetadata?.cacheControl || IMMUTABLE_CACHE_CONTROL);
  const etag = formatObjectEtag(obj);
  if (etag) headers.set('ETag', etag);
  return headers;
}

function parseByteRange(
  rangeHeader: string,
  totalSize: number,
): { start: number; end: number } | 'invalid' {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return 'invalid';
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return 'invalid';
  if (totalSize <= 0) return 'invalid';

  if (!rawStart) {
    const suffixLength = Number(rawEnd);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return 'invalid';
    const start = Math.max(0, totalSize - suffixLength);
    return { start, end: totalSize - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Math.min(Number(rawEnd), totalSize - 1) : totalSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= totalSize) {
    return 'invalid';
  }
  return { start, end };
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  if (host === '::1' || host === '::') return true;
  if (host.includes(':')) {
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return true;
    }
    const v4Mapped = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) return isBlockedHostname(v4Mapped[1]);
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((o) => o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

/** Uploads image, audio, or video media into Cloudflare R2. */
export async function uploadMedia(req: Request, env: Env): Promise<Response> {
  const bucket = env.saibhajanstudio_media;
  if (!bucket) {
    return json(503, { error: 'Media storage is not configured.' });
  }

  let formData: { get(name: string): unknown };
  try {
    formData = (await req.formData()) as unknown as { get(name: string): unknown };
  } catch {
    return json(400, { error: 'Expected multipart/form-data upload.' });
  }

  const entry = formData.get('file');
  if (!entry || typeof entry === 'string' || typeof (entry as Blob).arrayBuffer !== 'function') {
    return json(400, { error: 'A media file is required.' });
  }

  const file = entry as Blob & { name?: string };
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength === 0) {
    return json(400, { error: 'Uploaded file is empty.' });
  }
  if (bytes.byteLength > MAX_MEDIA_BYTES) {
    return json(413, { error: 'File exceeds maximum 50 MB size limit.' });
  }

  const safeName = sanitizeFilename(file.name);
  const contentType = inferContentType(file.type, safeName);
  if (!contentType) {
    return json(415, { error: 'Unsupported media type. Only image, audio, and video files are allowed.' });
  }

  const rawFolder = formData.get('folder') ?? formData.get('destinationPath');
  const folder = sanitizeFolder(typeof rawFolder === 'string' ? rawFolder : undefined);
  const key = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;

  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType,
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    },
    customMetadata: {
      originalFilename: safeName,
    },
  });

  const path = `/media/${encodeMediaKey(key)}`;
  const url = buildPublicMediaUrl(new URL(req.url).origin, key, env);

  return json(201, {
    url,
    path,
    key,
    filename: safeName,
    size: bytes.byteLength,
    mimeType: contentType,
  });
}

/** Serves or inspects stored media objects in R2 with Edge Cache, ETag, and single-call byte-range support. */
export async function getMedia(
  req: Request,
  env: Env,
  rawKey?: string,
  ctx?: ExecutionContextLike,
): Promise<Response> {
  const bucket = env.saibhajanstudio_media;
  if (!bucket) {
    return json(503, { error: 'Media storage is not configured.' });
  }

  const key = decodeMediaKey(rawKey);
  if (!key) {
    return json(400, { error: 'Invalid media key.' });
  }

  if (req.method === 'HEAD') {
    const obj = await bucket.head(key);
    if (!obj) {
      return json(404, { error: 'Media not found.' });
    }
    const headers = baseMediaHeaders(obj, key);
    const etag = headers.get('etag');
    if (etag && etagMatches(req.headers.get('if-none-match'), etag)) {
      return new Response(null, { status: 304, headers });
    }
    headers.set('Content-Length', String(obj.size));
    return new Response(null, { status: 200, headers });
  }

  const edgeCache = getEdgeCache();
  const rangeHeader = req.headers.get('range');
  if (rangeHeader) {
    if (edgeCache && req.method === 'GET') {
      const cachedRange = await edgeCache.match(req).catch(() => undefined);
      if (cachedRange) return cachedRange;
    }

    const forwardMatch = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
    if (forwardMatch) {
      const start = Number(forwardMatch[1]);
      const rawEnd = forwardMatch[2];
      const requestedEnd = rawEnd ? Number(rawEnd) : undefined;
      if (
        Number.isFinite(start) &&
        start >= 0 &&
        (requestedEnd === undefined || (Number.isFinite(requestedEnd) && requestedEnd >= start))
      ) {
        const obj = await bucket.get(key, {
          range:
            requestedEnd !== undefined
              ? { offset: start, length: requestedEnd - start + 1 }
              : { offset: start },
        });
        if (!obj) {
          return json(404, { error: 'Media not found.' });
        }
        if (obj.size <= 0 || start >= obj.size) {
          await obj.body?.cancel?.().catch(() => {});
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': `bytes */${obj.size}` },
          });
        }

        const end = requestedEnd !== undefined ? Math.min(requestedEnd, obj.size - 1) : obj.size - 1;
        const expectedLength = end - start + 1;
        const headers = baseMediaHeaders(obj, key);
        headers.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
        headers.set('Content-Length', String(expectedLength));

        if (!obj.range && obj.size > expectedLength) {
          const fullBuffer = await obj.arrayBuffer();
          return new Response(fullBuffer.slice(start, end + 1), {
            status: 206,
            headers,
          });
        }

        return new Response(obj.body, { status: 206, headers });
      }
    }

    const meta = await bucket.head(key);
    if (!meta) {
      return json(404, { error: 'Media not found.' });
    }
    const parsedRange = parseByteRange(rangeHeader, meta.size);
    if (parsedRange === 'invalid') {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${meta.size}` },
      });
    }
    const expectedLength = parsedRange.end - parsedRange.start + 1;
    const obj = await bucket.get(key, {
      range: { offset: parsedRange.start, length: expectedLength },
    });
    if (!obj) {
      return json(404, { error: 'Media not found.' });
    }
    const headers = baseMediaHeaders(obj, key);
    headers.set('Content-Range', `bytes ${parsedRange.start}-${parsedRange.end}/${meta.size}`);
    headers.set('Content-Length', String(expectedLength));

    if (!obj.range && obj.size > expectedLength) {
      const fullBuffer = await obj.arrayBuffer();
      return new Response(fullBuffer.slice(parsedRange.start, parsedRange.end + 1), {
        status: 206,
        headers,
      });
    }

    return new Response(obj.body, { status: 206, headers });
  }

  const cacheKey = edgeCache ? new Request(new URL(req.url).toString(), { method: 'GET' }) : undefined;
  if (edgeCache && cacheKey) {
    const cached = await edgeCache.match(cacheKey).catch(() => undefined);
    if (cached) {
      const cachedEtag = cached.headers.get('etag');
      if (cachedEtag && etagMatches(req.headers.get('if-none-match'), cachedEtag)) {
        return new Response(null, { status: 304, headers: new Headers(cached.headers) });
      }
      return cached;
    }
  }

  const obj = await bucket.get(key);
  if (!obj) {
    return json(404, { error: 'Media not found.' });
  }

  const headers = baseMediaHeaders(obj, key);
  const etag = headers.get('etag');
  if (etag && etagMatches(req.headers.get('if-none-match'), etag)) {
    await obj.body?.cancel?.().catch(() => {});
    return new Response(null, { status: 304, headers });
  }

  headers.set('Content-Length', String(obj.size));
  const response = new Response(obj.body, { status: 200, headers });
  if (edgeCache && cacheKey && obj.size <= MAX_MEDIA_BYTES) {
    ctx?.waitUntil?.(edgeCache.put(cacheKey, response.clone()).catch(() => {}));
  }
  return response;
}

/** Serves legacy `saisongs` `/pptx-media/<key>` paths from the `pptx-media/` prefix in R2. */
export async function getPptxMedia(
  req: Request,
  env: Env,
  rawKey?: string,
  ctx?: ExecutionContextLike,
): Promise<Response> {
  const key = decodeMediaKey(rawKey);
  if (!key) {
    return json(400, { error: 'Invalid media key.' });
  }
  return getMedia(req, env, `pptx-media/${key}`, ctx);
}

/** Lists stored R2 media objects and aggregate byte size. */
export async function listMedia(req: Request, env: Env): Promise<Response> {
  const bucket = env.saibhajanstudio_media;
  if (!bucket) {
    return json(503, { error: 'Media storage is not configured.' });
  }

  const url = new URL(req.url);
  const prefix = url.searchParams.get('prefix') || undefined;
  const cursor = url.searchParams.get('cursor') || undefined;
  const rawLimit = Number(url.searchParams.get('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 1000) : undefined;

  const listed = await bucket.list({ prefix, limit, cursor });
  const origin = url.origin;
  const objects = listed.objects.map((obj) => {
    const path = `/media/${encodeMediaKey(obj.key)}`;
    return {
      key: obj.key,
      path,
      url: buildPublicMediaUrl(origin, obj.key, env),
      size: obj.size,
      etag: obj.etag,
      uploaded: obj.uploaded ? obj.uploaded.toISOString() : null,
      contentType: obj.httpMetadata?.contentType ?? null,
    };
  });

  return json(200, {
    objects,
    truncated: listed.truncated,
    cursor: listed.cursor ?? null,
    totalSize: listed.objects.reduce((sum, obj) => sum + (obj.size || 0), 0),
  });
}

/** Deletes a stored R2 media object by key. */
export async function deleteMedia(_req: Request, env: Env, rawKey?: string): Promise<Response> {
  const bucket = env.saibhajanstudio_media;
  if (!bucket) {
    return json(503, { error: 'Media storage is not configured.' });
  }

  const key = decodeMediaKey(rawKey);
  if (!key) {
    return json(400, { error: 'Invalid media key.' });
  }

  await bucket.delete(key);
  return json(200, { deleted: true, key });
}

function extractMediaKeyFromString(value: string, mediaPublicBaseUrl?: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let parsedUrl: URL | null = null;
  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      parsedUrl = new URL(trimmed);
      pathname = parsedUrl.pathname;
    } catch {
      return null;
    }
  } else {
    pathname = trimmed.split(/[?#]/, 1)[0];
  }

  const cleanPublicBase = mediaPublicBaseUrl?.trim().replace(/\/+$/, '');
  if (parsedUrl && cleanPublicBase) {
    try {
      const publicUrl = new URL(cleanPublicBase);
      const basePath = publicUrl.pathname.replace(/\/+$/, '');
      if (parsedUrl.origin === publicUrl.origin) {
        const prefix = basePath ? `${basePath}/` : '/';
        if (parsedUrl.pathname.startsWith(prefix)) {
          return decodeMediaKey(parsedUrl.pathname.slice(prefix.length));
        }
      }
    } catch {
      // Ignore malformed MEDIA_PUBLIC_BASE_URL.
    }
  }

  const normalized = pathname.replace(/^\/api(?=\/(?:media|pptx-media)\/)/, '');
  if (normalized.startsWith('/media/')) {
    return decodeMediaKey(normalized.slice('/media/'.length));
  }
  if (normalized.startsWith('/pptx-media/')) {
    const subkey = decodeMediaKey(normalized.slice('/pptx-media/'.length));
    return subkey ? `pptx-media/${subkey}` : null;
  }
  return null;
}

function collectMediaKeysRecursive(
  node: unknown,
  keys: Set<string>,
  mediaPublicBaseUrl?: string,
): void {
  if (typeof node === 'string') {
    const key = extractMediaKeyFromString(node, mediaPublicBaseUrl);
    if (key) keys.add(key);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectMediaKeysRecursive(item, keys, mediaPublicBaseUrl);
    }
    return;
  }
  if (node && typeof node === 'object') {
    for (const val of Object.values(node as Record<string, unknown>)) {
      collectMediaKeysRecursive(val, keys, mediaPublicBaseUrl);
    }
  }
}

/** Extracts all unique R2 media keys referenced inside a template layout JSON string or object. */
export function extractMediaKeysFromLayout(
  rawLayout: unknown,
  mediaPublicBaseUrl?: string,
): string[] {
  if (rawLayout === null || rawLayout === undefined) return [];
  let parsed: unknown = rawLayout;
  if (typeof rawLayout === 'string') {
    const trimmed = rawLayout.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = trimmed;
    }
  }
  const keys = new Set<string>();
  collectMediaKeysRecursive(parsed, keys, mediaPublicBaseUrl);
  return Array.from(keys);
}

/**
 * Deletes R2 media belonging to a deleted template (its layout references and dedicated
 * `templates/<templateId>/` folder) unless still referenced by any remaining template.
 */
export async function deleteUnreferencedTemplateMedia(
  env: Env,
  templateId: string,
  deletedLayout: unknown,
  remainingLayouts: readonly unknown[],
): Promise<string[]> {
  const bucket = env.saibhajanstudio_media;
  if (!bucket) return [];

  const candidates = new Set<string>(extractMediaKeysFromLayout(deletedLayout, env.MEDIA_PUBLIC_BASE_URL));
  const safeTemplateFolder = sanitizeFolder(templateId);
  if (safeTemplateFolder && safeTemplateFolder !== 'templates') {
    const prefix = `templates/${safeTemplateFolder}/`;
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, limit: 1000, cursor });
      for (const obj of page.objects) {
        if (obj.key) candidates.add(obj.key);
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }

  if (candidates.size === 0) return [];

  const referencedElsewhere = new Set<string>();
  for (const layout of remainingLayouts) {
    for (const key of extractMediaKeysFromLayout(layout, env.MEDIA_PUBLIC_BASE_URL)) {
      referencedElsewhere.add(key);
    }
  }

  const keysToDelete = Array.from(candidates).filter((key) => !referencedElsewhere.has(key));
  for (let i = 0; i < keysToDelete.length; i += 1000) {
    await bucket.delete(keysToDelete.slice(i, i + 1000));
  }
  return keysToDelete;
}

/** Proxies external media assets with SSRF guards for web offline caching. */
export async function proxyOfflineMedia(req: Request, _env: Env): Promise<Response> {
  const target = new URL(req.url).searchParams.get('url')?.trim();
  if (!target) {
    return json(400, { error: 'Missing url query parameter.' });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return json(400, { error: 'Invalid target URL.' });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return json(400, { error: 'Only HTTP and HTTPS URLs are supported.' });
  }
  if (isBlockedHostname(parsed.hostname)) {
    return json(400, { error: 'Blocked target URL.' });
  }

  let upstream: Response;
  try {
    upstream = await fetch(parsed.toString(), { redirect: 'follow' });
  } catch {
    return json(502, { error: 'Failed to fetch upstream media.' });
  }

  if (!upstream.ok) {
    return json(502, { error: `Upstream returned ${upstream.status}.` });
  }

  const rawLength = Number(upstream.headers.get('content-length'));
  if (Number.isFinite(rawLength) && rawLength > MAX_MEDIA_BYTES) {
    return json(413, { error: 'Remote media exceeds 50 MB limit.' });
  }

  const rawType = (upstream.headers.get('content-type') || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const allowedType =
    rawType === 'application/octet-stream' ||
    ALLOWED_MIME_PREFIXES.some((prefix) => rawType.startsWith(prefix));
  if (!allowedType) {
    return json(415, { error: `Unsupported upstream content type: ${rawType}.` });
  }

  const headers = new Headers();
  headers.set('Content-Type', rawType);
  headers.set('Cache-Control', 'public, max-age=86400');
  if (Number.isFinite(rawLength) && rawLength > 0) {
    headers.set('Content-Length', String(rawLength));
  }

  return new Response(upstream.body, { status: 200, headers });
}
