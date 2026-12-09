import type { Env } from '../env';
import { query } from '../turso';
import { json } from '../http';
import type { PresentationTemplate } from '../types';

export async function getTemplates(_req: Request, env: Env) {
  try {
    const templates = await query('SELECT * FROM presentation_templates ORDER BY name', [], env) as unknown as PresentationTemplate[];
    return json(200, templates);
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

    const templates = await query('SELECT * FROM presentation_templates WHERE id = ?', [id], env) as unknown as PresentationTemplate[];

    if (templates.length === 0) {
      return json(404, { error: 'Template not found' });
    }

    return json(200, templates[0]);
  } catch (error) {
    console.error('Error fetching template:', error);
    return json(500, { error: 'Failed to fetch template' });
  }
}

export async function createTemplate(req: Request, env: Env) {
  try {
    const body = await req.json() as Partial<PresentationTemplate>;

    if (!body.name) {
      return json(400, { error: 'Template name is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await query(
      `INSERT INTO presentation_templates (id, name, description, template_json, is_default, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, body.name, body.description || null, body.template_json || null, body.is_default ? 1 : 0, now, now, body.created_by || null],
      env
    );

    return json(201, {
      id,
      name: body.name,
      description: body.description,
      template_json: body.template_json,
      is_default: body.is_default,
      created_at: now,
      updated_at: now,
      created_by: body.created_by,
    });
  } catch (error) {
    console.error('Error creating template:', error);
    return json(500, { error: 'Failed to create template' });
  }
}
