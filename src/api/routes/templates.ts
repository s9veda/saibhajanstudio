import type { Env } from '../env';
import { query, type SqlParam } from '../turso';
import { json } from '../http';
import type { PresentationTemplate } from '../types';
import { deleteUnreferencedTemplateMedia } from './media';

function normalizeCenterIds(raw: unknown): number[] {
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

function extractLayoutCenterIds(rawLayout: unknown): number[] {
  if (typeof rawLayout !== 'string' || !rawLayout.trim()) return [];
  try {
    const parsed = JSON.parse(rawLayout) as { centerIds?: unknown; center_ids?: unknown } | null;
    if (!parsed || typeof parsed !== 'object') return [];
    return normalizeCenterIds(parsed.centerIds ?? parsed.center_ids);
  } catch {
    return [];
  }
}

function serializeTemplateRow(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(serializeTemplateRow);
  }
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }

  const source = obj as Record<string, unknown>;
  const camelCased: Record<string, unknown> = {};
  for (const key in source) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
    camelCased[camelKey] = source[key];
  }
  // The persisted DB column is template_json, while clients consume layout.
  if (camelCased.layout === undefined && camelCased.templateJson !== undefined) {
    camelCased.layout = camelCased.templateJson;
  }
  const explicitCenters = camelCased.centerIds;
  const centerIds = explicitCenters !== undefined && explicitCenters !== null
    ? normalizeCenterIds(explicitCenters)
    : extractLayoutCenterIds(camelCased.layout ?? camelCased.templateJson);
  camelCased.centerIds = centerIds;
  return camelCased;
}

async function runWithCenterIdsColumn<T>(fn: () => Promise<T>, env: Env): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/no such column.*center_ids/i.test(message)) {
      throw error;
    }
    await query("ALTER TABLE presentation_templates ADD COLUMN center_ids TEXT DEFAULT '[]'", [], env);
    return await fn();
  }
}

function resolveTemplateId(req: Request, routeId?: string): string | undefined {
  if (routeId) return decodeURIComponent(routeId);
  const parts = new URL(req.url).pathname
    .replace(/^\/api(?=\/|$)/, '')
    .split('/')
    .filter(Boolean);
  if (parts[0] === 'templates' && parts[1]) {
    return decodeURIComponent(parts[1]);
  }
  return undefined;
}

function isDuplicateNameError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /unique|already exists|constraint/i.test(error.message);
}

export async function getTemplates(_req: Request, env: Env) {
  try {
    const templates = await query('SELECT * FROM presentation_templates ORDER BY name', [], env) as unknown[];
    return json(200, serializeTemplateRow(templates));
  } catch (error) {
    console.error('Error fetching templates:', error);
    return json(500, { error: 'Failed to fetch templates' });
  }
}

export async function getTemplate(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveTemplateId(req, routeId);

    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    const templates = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown[];

    if (templates.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    return json(200, serializeTemplateRow(templates[0]));
  } catch (error) {
    console.error('Error fetching template:', error);
    return json(500, { error: 'Failed to fetch template' });
  }
}

export async function createTemplate(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<PresentationTemplate>;

    // Enforce required fields to match saisongs contract
    if (!body.name || !body.name.trim()) {
      return json(400, { error: 'Template name is required' });
    }

    if (!body.layout || !body.layout.trim()) {
      return json(400, { error: 'Layout is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';
    const isDefault = Boolean(body.isDefault);
    const rawBody = body as Record<string, unknown>;
    const centerIds = normalizeCenterIds(rawBody.centerIds ?? rawBody.center_ids);

    if (isDefault) {
      await query('UPDATE presentation_templates SET is_default = 0', [], env);
    }

    await runWithCenterIdsColumn(
      () =>
        query(
          `INSERT INTO presentation_templates (id, name, description, template_json, is_default, center_ids, created_at, updated_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            body.name!.trim(),
            body.description || null,
            body.layout || null,
            isDefault ? 1 : 0,
            JSON.stringify(centerIds),
            now,
            now,
            createdBy,
          ],
          env,
        ),
      env,
    );

    return json(201, {
      id,
      name: body.name.trim(),
      description: body.description || null,
      layout: body.layout,
      isDefault,
      centerIds,
      createdAt: now,
      updatedAt: now,
      createdBy,
      updatedBy: null,
    });
  } catch (error) {
    console.error('Error creating template:', error);
    if (isDuplicateNameError(error)) {
      return json(409, { error: 'A template with this name already exists' });
    }
    return json(500, { error: 'Failed to create template' });
  }
}

export async function updateTemplate(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveTemplateId(req, routeId);
    const body = await req.json() as Partial<PresentationTemplate>;

    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    const existing = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown[];
    if (existing.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    const updateFields: string[] = [];
    const updateParams: SqlParam[] = [];

    if (body.name !== undefined) {
      if (!body.name.trim()) {
        return json(400, { error: 'Template name is required' });
      }
      updateFields.push('name = ?');
      updateParams.push(body.name.trim());
    }
    if (body.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(body.description || null);
    }
    if (body.layout !== undefined) {
      if (!body.layout.trim()) {
        return json(400, { error: 'Layout is required' });
      }
      updateFields.push('template_json = ?');
      updateParams.push(body.layout);
    }
    if (body.isDefault !== undefined) {
      if (body.isDefault) {
        await query('UPDATE presentation_templates SET is_default = 0 WHERE id != ?', [id], env);
      }
      updateFields.push('is_default = ?');
      updateParams.push(body.isDefault ? 1 : 0);
    }
    const rawBody = body as Record<string, unknown>;
    if (rawBody.centerIds !== undefined || rawBody.center_ids !== undefined) {
      updateFields.push('center_ids = ?');
      updateParams.push(JSON.stringify(normalizeCenterIds(rawBody.centerIds ?? rawBody.center_ids)));
    }

    if (updateFields.length === 0) {
      return json(400, { error: 'No fields to update' });
    }

    const now = new Date().toISOString();
    updateFields.push('updated_at = ?');
    updateFields.push('updated_by = ?');
    updateParams.push(now);
    updateParams.push(body.updatedBy || 'system');
    updateParams.push(id);

    await runWithCenterIdsColumn(
      () =>
        query(
          `UPDATE presentation_templates SET ${updateFields.join(', ')} WHERE id = ?`,
          updateParams,
          env,
        ),
      env,
    );

    const result = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown[];
    return json(200, serializeTemplateRow(result[0]));
  } catch (error) {
    console.error('Error updating template:', error);
    if (isDuplicateNameError(error)) {
      return json(409, { error: 'A template with this name already exists' });
    }
    return json(500, { error: 'Failed to update template' });
  }
}

export async function setDefaultTemplate(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveTemplateId(req, routeId);
    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    const existing = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown[];
    if (existing.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    let updatedBy = 'system';
    try {
      const body = await req.json() as { updatedBy?: string };
      if (body?.updatedBy) updatedBy = body.updatedBy;
    } catch {
      // Optional JSON body.
    }

    const now = new Date().toISOString();
    await query('UPDATE presentation_templates SET is_default = 0 WHERE id != ?', [id], env);
    await query(
      'UPDATE presentation_templates SET is_default = 1, updated_at = ?, updated_by = ? WHERE id = ?',
      [now, updatedBy, id],
      env,
    );

    const result = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown[];
    return json(200, {
      message: 'Template set as default',
      template: serializeTemplateRow(result[0]),
    });
  } catch (error) {
    console.error('Error setting template as default:', error);
    return json(500, { error: 'Failed to set template as default' });
  }
}

export async function duplicateTemplate(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveTemplateId(req, routeId);
    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    const existing = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as Record<string, unknown>[];
    if (existing.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    const body = await req.json() as {
      name?: string;
      description?: string;
      createdBy?: string;
      centerIds?: unknown;
      center_ids?: unknown;
    };
    const name = body.name?.trim();
    if (!name) {
      return json(400, { error: 'New template name is required' });
    }

    const source = existing[0];
    const layout = String(source.template_json ?? source.layout ?? '');
    const description = body.description !== undefined ? (body.description || null) : (source.description as string | null ?? null);
    const hasExplicitCenterIds = body.centerIds !== undefined || body.center_ids !== undefined;
    const centerIds = hasExplicitCenterIds
      ? normalizeCenterIds(body.centerIds ?? body.center_ids)
      : source.center_ids !== undefined && source.center_ids !== null
        ? normalizeCenterIds(source.center_ids)
        : extractLayoutCenterIds(layout);
    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdBy = body.createdBy || 'system';

    await runWithCenterIdsColumn(
      () =>
        query(
          `INSERT INTO presentation_templates (id, name, description, template_json, is_default, center_ids, created_at, updated_at, created_by)
           VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
          [newId, name, description, layout, JSON.stringify(centerIds), now, now, createdBy],
          env,
        ),
      env,
    );

    return json(201, {
      id: newId,
      name,
      description,
      layout,
      isDefault: false,
      centerIds,
      createdAt: now,
      updatedAt: now,
      createdBy,
      updatedBy: null,
    });
  } catch (error) {
    console.error('Error duplicating template:', error);
    if (isDuplicateNameError(error)) {
      return json(409, { error: 'A template with this name already exists' });
    }
    return json(500, { error: 'Failed to duplicate template' });
  }
}

export async function deleteTemplate(req: Request, env: Env, routeId?: string) {
  try {
    const id = resolveTemplateId(req, routeId);

    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    const existing = await query('SELECT id, template_json FROM presentation_templates WHERE id = ?', [id], env) as Record<string, unknown>[];
    if (existing.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    await query('DELETE FROM presentation_templates WHERE id = ?', [id], env);

    if (env.saibhajanstudio_media) {
      try {
        const remaining = await query('SELECT template_json FROM presentation_templates WHERE id != ?', [id], env) as Record<string, unknown>[];
        await deleteUnreferencedTemplateMedia(
          env,
          id,
          existing[0].template_json ?? existing[0].layout,
          remaining.map((row) => row.template_json ?? row.layout),
        );
      } catch (cleanupError) {
        console.warn('Error cleaning up template media from R2:', cleanupError);
      }
    }

    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting template:', error);
    return json(500, { error: 'Failed to delete template' });
  }
}
