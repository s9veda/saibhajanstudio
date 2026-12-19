import type { Env, ExecutionContextLike } from './env';
import { applyConditionalCacheHeaders, corsHeaders, json } from './http';
import { getSongs, getSong, createSong, updateSong, deleteSong } from './routes/songs';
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
import { trackVisitor, getAnalyticsSummary, getLocationMarkers } from './routes/analytics';
import { submitFeedback, getAllFeedback, updateFeedback, deleteFeedback } from './routes/feedback';
import { listSingers, getSinger, createSinger, updateSinger, deleteSinger } from './routes/singers';
import { listImportMappings, getImportMapping, createImportMapping, deleteImportMapping } from './routes/importMappings';
import { uploadMedia, getMedia, getPptxMedia, listMedia, deleteMedia, proxyOfflineMedia } from './routes/media';

type Handler = ((req: Request, env?: Env, ...args: any[]) => Response | Promise<Response>) | ((req: Request, ...args: any[]) => Response | Promise<Response>);

const routes: Record<string, Partial<Record<string, Handler>>> = {
  '/songs': { GET: getSongs, POST: createSong },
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
  '/analytics/track': { POST: trackVisitor },
  '/analytics/summary': { GET: getAnalyticsSummary },
  '/analytics/locations': { GET: getLocationMarkers },
  '/feedback': { POST: submitFeedback, GET: getAllFeedback },
  '/feedback/:id': { PATCH: updateFeedback, DELETE: deleteFeedback },
  '/singers': { GET: listSingers, POST: createSinger },
  '/singers/:id': { GET: getSinger, PUT: updateSinger, DELETE: deleteSinger },
  '/import-mappings/songs': { GET: listImportMappings, POST: createImportMapping },
  '/import-mappings/songs/:id': { GET: getImportMapping, DELETE: deleteImportMapping },
  '/import-mappings/pitches': { GET: listImportMappings, POST: createImportMapping },
  '/import-mappings/pitches/:id': { GET: getImportMapping, DELETE: deleteImportMapping },
  '/upload-media': { POST: uploadMedia },
  '/media': { GET: listMedia },
  '/media/:key': { GET: getMedia, HEAD: getMedia, DELETE: deleteMedia },
  '/pptx-media/:key': { GET: getPptxMedia, HEAD: getPptxMedia },
  '/offline/proxy-media': { GET: proxyOfflineMedia },
};

async function route(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api(?=\/|$)/, '').replace(/\/+$/, '') || '/';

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
    // /feedback/:id
    else if (pathParts[0] === 'feedback' && pathParts[1]) {
      entry = routes['/feedback/:id'];
      handler = entry?.[request.method];
      params.id = pathParts[1];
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
    // /pptx-media/:key (serves legacy saisongs PPTX media from pptx-media/ prefix in R2)
    else if (pathParts[0] === 'pptx-media' && pathParts.length >= 2) {
      entry = routes['/pptx-media/:key'];
      handler = entry?.[request.method];
      params.id = pathParts.slice(1).join('/');
    }
    // /import-mappings/songs/:id or /import-mappings/pitches/:id
    else if (pathParts[0] === 'import-mappings' && pathParts[1]) {
      if (pathParts[1] === 'songs') {
        if (pathParts[2]) {
          entry = routes['/import-mappings/songs/:id'];
          handler = entry?.[request.method];
          params.type = 'songs';
          params.id = pathParts[2];
        } else {
          entry = routes['/import-mappings/songs'];
          handler = entry?.[request.method];
          params.type = 'songs';
        }
      } else if (pathParts[1] === 'pitches') {
        if (pathParts[2]) {
          entry = routes['/import-mappings/pitches/:id'];
          handler = entry?.[request.method];
          params.type = 'pitches';
          params.id = pathParts[2];
        } else {
          entry = routes['/import-mappings/pitches'];
          handler = entry?.[request.method];
          params.type = 'pitches';
        }
      }
    }
  }

  if (!entry) return json(404, { error: 'Not found' });
  if (!handler) return json(405, { error: 'Method not allowed' });

  // Call handler with appropriate parameters
  if (params.type) {
    if (params.id) {
      return handler(request, env, params.type, params.id);
    } else {
      return handler(request, env, params.type);
    }
  } else if (params.id || params.songId) {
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
  const path = new URL(request.url).pathname.replace(/^\/api(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  const resource = path.split('/').filter(Boolean)[0];
  if (resource === 'songs' || resource === 'templates') {
    return 'public, max-age=0, must-revalidate';
  }
  if (resource === 'pitches' || resource === 'sessions' || resource === 'singers') {
    return 'private, no-cache';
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
      const cacheControl = resolveReadCacheControl(request);
      if (cacheControl) {
        response = await applyConditionalCacheHeaders(request, response, cacheControl);
      }
    } catch (err) {
      console.error('Unhandled error', err);
      response = json(500, { error: 'Internal server error' });
    }
    const out = new Response(response.body, response);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
