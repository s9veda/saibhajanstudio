import type { Env } from '../env';
import { query } from '../turso';
import { json } from '../http';
import type { PresentationTemplate } from '../types';

function convertSnakeToCamel(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(convertSnakeToCamel);
  }
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }

  const camelCased: any = {};
  for (const key in obj) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    camelCased[camelKey] = obj[key];
  }
  // The persisted DB column is template_json, while clients consume layout.
  if (camelCased.layout === undefined && camelCased.templateJson !== undefined) {
    camelCased.layout = camelCased.templateJson;
  }
  return camelCased;
}

export async function getTemplates(_req: Request, env: Env) {
  try {
    const templates = await query('SELECT * FROM presentation_templates ORDER BY name', [], env) as unknown as any[];
    return json(200, convertSnakeToCamel(templates));
  } catch (error) {
    console.error('Error fetching templates:', error);
    return json(500, { error: 'Failed to fetch templates' });
  }
}

export async function getTemplate(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/').pop();

    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    const templates = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown as any[];

    if (templates.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    return json(200, convertSnakeToCamel(templates[0]));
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

    await query(
      `INSERT INTO presentation_templates (id, name, description, template_json, is_default, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, body.name.trim(), body.description || null, body.layout || null, body.isDefault ? 1 : 0, now, now, createdBy],
      env
    );

    return json(201, {
      id,
      name: body.name.trim(),
      description: body.description || null,
      layout: body.layout,
      isDefault: body.isDefault || false,
      createdAt: now,
      updatedAt: now,
      createdBy,
      updatedBy: null,
    });
  } catch (error) {
    console.error('Error creating template:', error);
    return json(500, { error: 'Failed to create template' });
  }
}

export async function updateTemplate(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/')[3];
    const body = await req.json() as Partial<PresentationTemplate>;

    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    // Check if template exists
    const existing = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as any[];
    if (existing.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    const updateFields: string[] = [];
    const updateParams: any[] = [];

    if (body.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(body.name ? body.name.trim() : null);
    }
    if (body.description !== undefined) {
      updateFields.push('description = ?');
      updateParams.push(body.description || null);
    }
    if (body.layout !== undefined) {
      updateFields.push('template_json = ?');
      updateParams.push(body.layout || null);
    }
    if (body.isDefault !== undefined) {
      updateFields.push('is_default = ?');
      updateParams.push(body.isDefault ? 1 : 0);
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

    await query(
      `UPDATE presentation_templates SET ${updateFields.join(', ')} WHERE id = ?`,
      updateParams,
      env
    );

    const result = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as any[];
    return json(200, convertSnakeToCamel(result[0]));
  } catch (error) {
    console.error('Error updating template:', error);
    return json(500, { error: 'Failed to update template' });
  }
}

export async function deleteTemplate(req: Request, env: Env) {
  try {
    const url = new URL(req.url);
    const id = url.pathname.split('/')[3];

    if (!id) {
      return json(400, { error: 'Template ID is required' });
    }

    await query('DELETE FROM presentation_templates WHERE id = ?', [id], env);
    return json(200, { success: true });
  } catch (error) {
    console.error('Error deleting template:', error);
    return json(500, { error: 'Failed to delete template' });
  }
}
