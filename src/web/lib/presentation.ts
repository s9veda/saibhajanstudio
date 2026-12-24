import { appCache, CACHE_KEYS, CACHE_TTLS, fetchConditionalJson } from './cache';
import { asRecord as toRecord, extractHttpErrorMessage } from './httpErrors';
import { apiBaseUrl, getCachedSongSync, fetchSong } from './songs';
import {
  canUserEditTemplate,
  filterTemplatesForUser,
  parseCenterIds,
  type TemplateAccessUser,
} from './templateLayout';
import {
  canUserEditSession,
  filterSessionsForUser,
  resolveDefaultSessionCenterIds,
  resolveSessionTemplate,
  toggleSessionCenterSelection,
  type SessionAccessUser,
} from './sessionAccess';

export {
  canUserEditTemplate,
  filterTemplatesForUser,
  parseCenterIds,
  canUserEditSession,
  filterSessionsForUser,
  resolveDefaultSessionCenterIds,
  resolveSessionTemplate,
  toggleSessionCenterSelection,
};
export type { TemplateAccessUser, SessionAccessUser };

export interface PresentationItem {
  id: string;
  songId: string;
  songName: string;
  singerId?: string;
  singerName?: string;
  singerGender?: string;
  pitch?: string;
  language?: string | null;
  deity?: string | null;
  sequenceOrder: number;
}

export interface PresentationSession {
  id: string;
  name: string;
  description?: string;
  centerIds?: number[];
  /** Presentation's default template (null/undefined = global default template). */
  templateId?: string | null;
  createdBy?: string;
  items: PresentationItem[];
}

export interface PresentationTextStyle {
  fontSize?: string;
  fontWeight?: string;
  fontStyle?: 'normal' | 'italic';
  fontFamily?: string;
  textAlign?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  color?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  zIndex?: number;
  locked?: boolean;
}

export interface PresentationBackground {
  type: 'color' | 'image' | 'video';
  value: string;
  opacity?: number;
}

export interface PresentationImageOverlay {
  id: string;
  url: string;
  position?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  opacity?: number;
  zIndex?: number;
  rotation?: number;
  locked?: boolean;
}

export interface PresentationVideoOverlay {
  id: string;
  url: string;
  position?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  opacity?: number;
  zIndex?: number;
  rotation?: number;
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  hideVideo?: boolean;
  hideAudio?: boolean;
  locked?: boolean;
}

export interface PresentationAudioOverlay {
  id: string;
  url: string;
  position?: string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  opacity?: number;
  zIndex?: number;
  rotation?: number;
  autoPlay?: boolean;
  loop?: boolean;
  volume?: number;
  visualHidden?: boolean;
  startSlide?: number;
  endSlide?: number;
  playAcrossAllSlides?: boolean;
  locked?: boolean;
}

export interface PresentationTextOverlay extends PresentationTextStyle {
  id: string;
  content: string;
  position?: string;
  opacity?: number;
  rotation?: number;
  maxWidth?: number | string;
}

export interface PresentationTemplateSlide {
  background?: PresentationBackground;
  images?: PresentationImageOverlay[];
  videos?: PresentationVideoOverlay[];
  audios?: PresentationAudioOverlay[];
  text?: PresentationTextOverlay[];
  songTitleStyle?: PresentationTextStyle;
  songLyricsStyle?: PresentationTextStyle;
  songTranslationStyle?: PresentationTextStyle;
  bottomLeftTextStyle?: PresentationTextStyle;
  bottomRightTextStyle?: PresentationTextStyle;
}

export interface PresentationTemplate {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  centerIds?: number[];
  aspectRatio?: '16:9' | '4:3';
  slides?: PresentationTemplateSlide[];
  referenceSlideIndex?: number;
  backgroundAudio?: PresentationAudioOverlay;
  background?: PresentationBackground;
  images?: PresentationImageOverlay[];
  videos?: PresentationVideoOverlay[];
  audios?: PresentationAudioOverlay[];
  text?: PresentationTextOverlay[];
  songTitleStyle?: PresentationTextStyle;
  songLyricsStyle?: PresentationTextStyle;
  songTranslationStyle?: PresentationTextStyle;
  bottomLeftTextStyle?: PresentationTextStyle;
  bottomRightTextStyle?: PresentationTextStyle;
}

function asRecord(value: unknown): Record<string, unknown> {
  return toRecord(value, 'The sessions service returned an unexpected response.');
}

function normalizeItem(value: unknown, index: number): PresentationItem {
  const row = asRecord(value);
  const id = row.id ?? row.ID;
  const songId = row.songId ?? row.song_id ?? row.SONG_ID;
  const songName = row.songName ?? row.song_name ?? row.SONG_NAME;
  const singerId = row.singerId ?? row.singer_id ?? row.SINGER_ID;
  const singerName = row.singerName ?? row.singer_name ?? row.SINGER_NAME;
  const singerGender = row.singerGender ?? row.singer_gender ?? row.SINGER_GENDER;
  const pitch = row.pitch ?? row.PITCH;
  const language = row.songLanguage ?? row.song_language ?? row.SONG_LANGUAGE ?? row.language ?? row.LANGUAGE;
  const deity = row.songDeity ?? row.song_deity ?? row.SONG_DEITY ?? row.deity ?? row.DEITY;
  const sequenceOrder = row.sequenceOrder ?? row.sequence_order ?? row.SEQUENCE_ORDER;

  if (typeof songId !== 'string') {
    throw new Error('A session item is missing its bhajan.');
  }

  return {
    id: typeof id === 'string' ? id : `${songId}-${index}`,
    songId,
    songName: typeof songName === 'string' ? songName : 'Bhajan',
    singerId: typeof singerId === 'string' ? singerId : undefined,
    singerName: typeof singerName === 'string' ? singerName : undefined,
    singerGender: typeof singerGender === 'string' ? singerGender : undefined,
    pitch: pitch == null ? undefined : String(pitch),
    language: typeof language === 'string' ? language : undefined,
    deity: typeof deity === 'string' ? deity : undefined,
    sequenceOrder: typeof sequenceOrder === 'number' ? sequenceOrder : Number(sequenceOrder) || index,
  };
}

function normalizeSession(value: unknown): PresentationSession {
  const row = asRecord(value);
  const id = row.id ?? row.ID;
  const name = row.name ?? row.NAME;
  const description = row.description ?? row.DESCRIPTION;
  const centerIds = row.centerIds ?? row.center_ids ?? row.CENTER_IDS;
  const templateId = row.templateId ?? row.template_id ?? row.TEMPLATE_ID;
  const createdBy = row.createdBy ?? row.created_by ?? row.CREATED_BY;
  const items = row.items ?? row.ITEMS;

  if (typeof id !== 'string' || typeof name !== 'string') {
    throw new Error('The sessions service returned an invalid session.');
  }

  return {
    id,
    name,
    description: typeof description === 'string' ? description : undefined,
    centerIds: parseCenterIds(centerIds),
    templateId: typeof templateId === 'string' && templateId.trim() ? templateId.trim() : null,
    createdBy: typeof createdBy === 'string' ? createdBy : undefined,
    items: Array.isArray(items)
      ? items.map(normalizeItem).sort((first, second) => first.sequenceOrder - second.sequenceOrder)
      : [],
  };
}

async function sendSessionData(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      extractHttpErrorMessage(payload, `The sessions service returned ${response.status}.`, true),
    );
  }
  return payload;
}

export interface PresentationTemplateInput {
  name: string;
  description?: string;
  layout: string;
  isDefault?: boolean;
  centerIds?: number[];
  createdBy?: string;
  updatedBy?: string;
}

function normalizeTemplate(value: unknown): PresentationTemplate | null {
  const row = asRecord(value);
  const id = row.id ?? row.ID;
  const name = row.name ?? row.NAME;
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  let parsedLayout: Record<string, unknown> = {};
  const rawLayout = row.layout ?? row.templateJson ?? row.template_json;
  if (typeof rawLayout === 'string' && rawLayout.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawLayout);
      if (typeof parsed === 'object' && parsed !== null) {
        parsedLayout = parsed as Record<string, unknown>;
      }
    } catch {
      // Ignore malformed layout JSON and fall back to top-level properties.
    }
  }
  const rawCenters = row.centerIds ?? row.center_ids ?? parsedLayout.centerIds;
  return {
    ...parsedLayout,
    ...row,
    id,
    name,
    centerIds: parseCenterIds(rawCenters),
    isDefault: row.isDefault === true || row.isDefault === 1 || row.is_default === 1,
  } as unknown as PresentationTemplate;
}

export interface PresentationFetchOptions {
  forceRefresh?: boolean;
}

export function getCachedPresentationSessionsSync(): PresentationSession[] | null {
  return appCache.getSync<PresentationSession[]>(CACHE_KEYS.sessionsAll)?.value ?? null;
}

export function getCachedPresentationSessionSync(sessionId: string): PresentationSession | null {
  const detail = appCache.getSync<PresentationSession>(CACHE_KEYS.sessionDetail(sessionId))?.value;
  if (detail) return detail;
  return getCachedPresentationSessionsSync()?.find((session) => session.id === sessionId) ?? null;
}

export function getCachedPresentationTemplatesSync(): PresentationTemplate[] | null {
  return appCache.getSync<PresentationTemplate[]>(CACHE_KEYS.templatesAll)?.value ?? null;
}

export async function savePresentationSession(
  name: string,
  items: { songId: string; singerId?: string; pitch?: string }[],
  options?: { description?: string; centerIds?: number[]; templateId?: string | null; createdBy?: string },
): Promise<PresentationSession> {
  const created = asRecord(
    await sendSessionData('/sessions', 'POST', {
      name: name.trim(),
      ...(options?.description !== undefined ? { description: options.description } : {}),
      centerIds: options?.centerIds ?? [],
      ...(options?.templateId ? { templateId: options.templateId } : {}),
      ...(options?.createdBy ? { createdBy: options.createdBy } : {}),
    }),
  );
  const sessionId = created.id ?? created.ID;
  if (typeof sessionId !== 'string') throw new Error('The sessions service did not return a session ID.');

  try {
    await sendSessionData(`/sessions/${encodeURIComponent(sessionId)}/items`, 'PUT', { items });
  } catch (cause) {
    try {
      await sendSessionData(`/sessions/${encodeURIComponent(sessionId)}`, 'DELETE');
    } catch {
      // Keep the original item-save error.
    }
    throw cause;
  }

  await appCache.invalidate(CACHE_KEYS.sessionsAll);
  return fetchPresentationSession(sessionId, { forceRefresh: true });
}

export async function updatePresentationSessionItems(
  sessionId: string,
  items: { songId: string; singerId?: string; pitch?: string }[],
): Promise<PresentationSession> {
  const result = await sendSessionData(`/sessions/${encodeURIComponent(sessionId)}/items`, 'PUT', { items });
  const updated = normalizeSession(result);
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.sessionsAll),
    appCache.invalidate(CACHE_KEYS.sessionDetail(sessionId)),
  ]);
  return updated;
}

export async function updatePresentationSession(
  sessionId: string,
  input: { name?: string; description?: string | null; centerIds?: number[]; templateId?: string | null; updatedBy?: string },
): Promise<PresentationSession> {
  const result = await sendSessionData(`/sessions/${encodeURIComponent(sessionId)}`, 'PUT', input);
  const updated = normalizeSession(result);
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.sessionsAll),
    appCache.invalidate(CACHE_KEYS.sessionDetail(sessionId)),
  ]);
  return updated;
}

export async function fetchPresentationSessions(options?: PresentationFetchOptions): Promise<PresentationSession[]> {
  return appCache.fetch<PresentationSession[]>(
    CACHE_KEYS.sessionsAll,
    async ({ cached }) => {
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/sessions`,
        init: { credentials: 'include', headers: { Accept: 'application/json' } },
        etag: cached?.etag,
        fallbackError: 'The sessions service returned',
      });
      if (result.notModified) return result;
      if (!Array.isArray(result.value)) {
        throw new Error('The sessions service returned an unexpected response.');
      }
      return {
        value: result.value.map(normalizeSession).filter((session) => session.items.length > 0),
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.sessionsMs, forceRefresh: options?.forceRefresh },
  );
}

export async function fetchPresentationSession(
  sessionId: string,
  options?: PresentationFetchOptions,
): Promise<PresentationSession> {
  return appCache.fetch<PresentationSession>(
    CACHE_KEYS.sessionDetail(sessionId),
    async ({ cached }) => {
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/sessions/${encodeURIComponent(sessionId)}`,
        init: { credentials: 'include', headers: { Accept: 'application/json' } },
        etag: cached?.etag,
        fallbackError: 'The sessions service returned',
      });
      if (result.notModified) return result;
      const session = normalizeSession(result.value);
      // Enrich session items with song names from the song catalog
      const enrichedItems = session.items.map((item) => {
        const cachedSong = getCachedSongSync(item.songId);
        if (cachedSong?.name) {
          return { ...item, songName: cachedSong.name };
        }
        // Fire off async fetch for missing song (updates cache, UI will re-render)
        fetchSong(item.songId).catch(() => {});
        return item;
      });
      return {
        value: { ...session, items: enrichedItems },
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.sessionsMs, forceRefresh: options?.forceRefresh },
  );
}

export async function deletePresentationSession(sessionId: string): Promise<void> {
  await sendSessionData(`/sessions/${encodeURIComponent(sessionId)}`, 'DELETE');
  await Promise.all([
    appCache.invalidate(CACHE_KEYS.sessionsAll),
    appCache.invalidate(CACHE_KEYS.sessionDetail(sessionId)),
  ]);
}

export async function fetchPresentationTemplates(options?: PresentationFetchOptions): Promise<PresentationTemplate[]> {
  return appCache.fetch<PresentationTemplate[]>(
    CACHE_KEYS.templatesAll,
    async ({ cached }) => {
      const result = await fetchConditionalJson<unknown>({
        url: `${apiBaseUrl}/templates`,
        init: { credentials: 'include', headers: { Accept: 'application/json' } },
        etag: cached?.etag,
        fallbackError: 'The templates service returned',
      });
      if (result.notModified) return result;
      if (!Array.isArray(result.value)) {
        throw new Error('The templates service returned an unexpected response.');
      }
      return {
        value: result.value.flatMap((value) => {
          const template = normalizeTemplate(value);
          return template ? [template] : [];
        }),
        etag: result.etag,
      };
    },
    { ttlMs: CACHE_TTLS.templatesMs, forceRefresh: options?.forceRefresh },
  );
}

export async function createPresentationTemplate(input: PresentationTemplateInput): Promise<PresentationTemplate> {
  const result = await sendSessionData('/templates', 'POST', input);
  const template = normalizeTemplate(result);
  if (!template) throw new Error('The templates service returned an invalid template.');
  await appCache.invalidate(CACHE_KEYS.templatesAll);
  return template;
}

export async function updatePresentationTemplate(
  templateId: string,
  input: Partial<PresentationTemplateInput>,
): Promise<PresentationTemplate> {
  const result = await sendSessionData(`/templates/${encodeURIComponent(templateId)}`, 'PUT', input);
  const template = normalizeTemplate(result);
  if (!template) throw new Error('The templates service returned an invalid template.');
  await appCache.invalidate(CACHE_KEYS.templatesAll);
  return template;
}

export async function deletePresentationTemplate(templateId: string): Promise<void> {
  await sendSessionData(`/templates/${encodeURIComponent(templateId)}`, 'DELETE');
  await appCache.invalidate(CACHE_KEYS.templatesAll);
}

export async function setDefaultPresentationTemplate(templateId: string, updatedBy?: string): Promise<PresentationTemplate> {
  const result = await sendSessionData(
    `/templates/${encodeURIComponent(templateId)}/set-default`,
    'POST',
    updatedBy ? { updatedBy } : {},
  );
  const record = asRecord(result);
  const template = normalizeTemplate(record.template ?? record);
  if (!template) throw new Error('The templates service returned an invalid template.');
  await appCache.invalidate(CACHE_KEYS.templatesAll);
  return template;
}

export async function duplicatePresentationTemplate(
  templateId: string,
  name: string,
  createdBy?: string,
  centerIds?: number[],
): Promise<PresentationTemplate> {
  const result = await sendSessionData(
    `/templates/${encodeURIComponent(templateId)}/duplicate`,
    'POST',
    {
      name: name.trim(),
      ...(createdBy ? { createdBy } : {}),
      ...(centerIds !== undefined ? { centerIds } : {}),
    },
  );
  const template = normalizeTemplate(result);
  if (!template) throw new Error('The templates service returned an invalid template.');
  await appCache.invalidate(CACHE_KEYS.templatesAll);
  return template;
}