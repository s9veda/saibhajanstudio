import { authorize } from './auth';
import { hasPersonFields, redactPeople } from './privacy';
import type { Env, ExecutionContextLike } from './env';
import { applyConditionalCacheHeaders, corsHeaders, json } from './http';
import { getSongs, getSong, createSong, updateSong, deleteSong, mergeSongs, extractPitches } from './routes/songs';
import { getPitches, getPitch, getSongPitches, createPitch, updatePitch, deletePitch } from './routes/pitches';
import { getSessions, getSession, createSession, updateSession, deleteSession, updateSessionItems } from './routes/sessions';
import {
  getTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  setDefaultTemplate,
  duplicateTemplate,
} from './routes/templates';
import { listSingers, getSinger, createSinger, updateSinger, deleteSinger, mergeSingers } from './routes/singers';
import { cleanUpAccount } from './routes/account';
import { uploadMedia, getMedia, getPptxMedia, listMedia, deleteMedia, proxyOfflineMedia } from './routes/media';

type Handler = ((req: Request, env?: Env, ...args: any[]) => Response | Promise<Response>) | ((req: Request, ...args: any[]) => Response | Promise<Response>);

const routes: Record<string, Partial<Record<string, Handler>>> = {
  '/songs': { GET: getSongs, POST: createSong },
  '/songs/merge': { POST: mergeSongs },
  '/songs/extract-pitches': { POST: extractPitches },
  '/songs/:id': { GET: getSong, PUT: updateSong, DELETE: deleteSong },
  '/pitches': { GET: getPitches, POST: createPitch },
  '/pitches/:id': { GET: getPitch, PUT: updatePitch, DELETE: deletePitch },
  '/pitches/song/:songId': { GET: getSongPitches },
  '/sessions': { GET: getSessions, POST: createSession },
  '/sessions/:id': { GET: getSession, PUT: updateSession, DELETE: deleteSession },
  '/sessions/:id/items': { PUT: updateSessionItems },
  '/templates': { GET: getTemplates, POST: createTemplate },
  '/templates/:id': { GET: getTemplate, PUT: updateTemplate, DELETE: deleteTemplate },
  '/templates/:id/set-default': { POST: setDefaultTemplate },
  '/templates/:id/duplicate': { POST: duplicateTemplate },
  '/singers': { GET: listSingers, POST: createSinger },
  '/singers/merge': { POST: mergeSingers },
  '/singers/:id': { GET: getSinger, PUT: updateSinger, DELETE: deleteSinger },
  '/account-cleanup': { POST: cleanUpAccount },
  '/upload-media': { POST: uploadMedia },
  '/media': { GET: listMedia },
  '/media/:key': { GET: getMedia, HEAD: getMedia, DELETE: deleteMedia },
  '/pptx-media/:key': { GET: getPptxMedia, HEAD: getPptxMedia },
  '/offline/proxy-media': { GET: proxyOfflineMedia },
};

async function route(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';

  // Try exact match first
  let entry = routes[path];
  let handler = entry?.[request.method];
  let params: Record<string, string> = {};

  if (!handler) {
    // Try parameterized routes
    const pathParts = path.split('/').filter(Boolean);

    // /songs/:id
    if (pathParts[0] === 'songs' && pathParts[1]) {
      entry = routes['/songs/:id'];
      handler = entry?.[request.method];
      params.id = pathParts[1];
    }
    // /pitches/:id or /pitches/song/:songId
    else if (pathParts[0] === 'pitches' && pathParts[1]) {
      if (pathParts[1] === 'song' && pathParts[2]) {
        entry = routes['/pitches/song/:songId'];
        handler = entry?.[request.method];
        params.songId = pathParts[2];
      } else {
        entry = routes['/pitches/:id'];
        handler = entry?.[request.method];
        params.id = pathParts[1];
      }
    }
    // /sessions/:id
    else if (pathParts[0] === 'sessions' && pathParts[1]) {
      if (pathParts[2] === 'items') {
        entry = routes['/sessions/:id/items'];
        handler = entry?.[request.method];
        params.id = pathParts[1];
      } else {
        entry = routes['/sessions/:id'];
        handler = entry?.[request.method];
        params.id = pathParts[1];
      }
    }
    // /templates/:id, /templates/:id/set-default, /templates/:id/duplicate
    else if (pathParts[0] === 'templates' && pathParts[1]) {
      if (pathParts[2] === 'set-default') {
        entry = routes['/templates/:id/set-default'];
        handler = entry?.[request.method];
        params.id = pathParts[1];
      } else if (pathParts[2] === 'duplicate') {
        entry = routes['/templates/:id/duplicate'];
        handler = entry?.[request.method];
        params.id = pathParts[1];
      } else {
        entry = routes['/templates/:id'];
        handler = entry?.[request.method];
        params.id = pathParts[1];
      }
    }
    // /singers/:id
    else if (pathParts[0] === 'singers' && pathParts[1]) {
      entry = routes['/singers/:id'];
      handler = entry?.[request.method];
      params.id = pathParts[1];
    }
    // /media/:key (supports multi-segment keys)
    else if (pathParts[0] === 'media' && pathParts.length >= 2) {
      entry = routes['/media/:key'];
      handler = entry?.[request.method];
      params.id = pathParts.slice(1).join('/');
    }
    // /pptx-media/:key (serves imported PPTX media from the pptx-media/ prefix in R2)
    else if (pathParts[0] === 'pptx-media' && pathParts.length >= 2) {
      entry = routes['/pptx-media/:key'];
      handler = entry?.[request.method];
      params.id = pathParts.slice(1).join('/');
    }
  }

  if (!entry) return json(404, { error: 'Not found' });
  if (!handler) return json(405, { error: 'Method not allowed' });

  // Decode once, so the permission check and the handler act on the same ID. Media keys are decoded per segment.
  if (entry !== routes['/media/:key'] && entry !== routes['/pptx-media/:key']) {
    try {
      for (const name of Object.keys(params)) params[name] = decodeURIComponent(params[name]);
    } catch {
      return json(400, { error: 'Invalid ID' });
    }
  }

  const routeKey = Object.keys(routes).find((key) => routes[key] === entry)!;
  const authorized = await authorize(request, env, routeKey, params.id || params.songId || '');
  if (authorized instanceof Response) return authorized;
  request = authorized;

  // Call handler with appropriate parameters
  if (params.id || params.songId) {
    if (entry === routes['/media/:key'] || entry === routes['/pptx-media/:key']) {
      return handler(request, env, params.id, ctx);
    }
    return handler(request, env, params.id || params.songId);
  } else {
    return handler(request, env);
  }
}

function resolveReadCacheControl(request: Request): string | null {
  if (request.method !== 'GET') return null;
  const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
  const resource = path.split('/').filter(Boolean)[0];
  if (resource === 'songs' || resource === 'templates') {
    return 'public, max-age=0, must-revalidate';
  }
  if (resource === 'pitches' || resource === 'sessions' || resource === 'singers') {
    return 'private, no-cache';
  }
  if (resource === 'media' && path === '/media') {
    return 'private, max-age=0, must-revalidate';
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    let response: Response;
    try {
      response = await route(request, env, ctx);
      const personal = hasPersonFields(request);
      if (personal) response = await redactPeople(request, env, response);
      // What a signed-in caller gets is theirs alone, so shared caches must not keep it.
      const cacheControl = personal && request.method === 'GET' && request.headers.has('authorization')
        ? 'private, no-cache'
        : resolveReadCacheControl(request);
      if (cacheControl) {
        response = await applyConditionalCacheHeaders(request, response, cacheControl);
      }
    } catch (err) {
      console.error('Unhandled error', err);
      response = json(500, { error: 'Internal server error' });
    }
    const out = new Response(response.body, response);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    if (hasPersonFields(request)) out.headers.append('Vary', 'Authorization');
    return out;
  },
};
