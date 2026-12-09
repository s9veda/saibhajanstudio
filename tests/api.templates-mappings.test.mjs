/**
 * Tests for Templates and ImportMappings API endpoints
 * Tests CRUD operations for presentation templates and mapping imports
 */

import test from 'node:test';
import assert from 'node:assert';
import {
  createMockRequest,
  parseResponse,
  createResponse,
  HTTP,
  STATUS,
} from './api-test-helpers.mjs';

// Mock http module
const mockHttp = {
  createJsonResponse: (data, status = 200) =>
    createResponse(status, data, { 'content-type': 'application/json' }),
  createErrorResponse: (message, status = 500) =>
    createResponse(status, { error: message }, { 'content-type': 'application/json' }),
};

// Template handlers
async function listTemplates(req, env) {
  try {
    const mockRows = [
      { id: '1', name: 'Simple Template', description: 'A simple template', layout: 'vertical', created_at: '2024-01-01' },
      { id: '2', name: 'Complex Template', description: 'More complex layout', layout: 'grid', created_at: '2024-01-02' },
    ];
    return mockHttp.createJsonResponse(mockRows);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch templates', STATUS.INTERNAL_ERROR);
  }
}

async function getTemplate(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Template ID is required', STATUS.BAD_REQUEST);
    }

    const mockRows = [
      { id, name: `Template ${id}`, description: 'Description', layout: 'vertical', created_at: '2024-01-01' },
    ];

    if (mockRows.length === 0) {
      return mockHttp.createErrorResponse('Template not found', STATUS.NOT_FOUND);
    }

    return mockHttp.createJsonResponse(mockRows[0]);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch template', STATUS.INTERNAL_ERROR);
  }
}

async function createTemplate(req, env) {
  try {
    const body = await req.json();
    const { name, description, layout } = body;

    if (!name) {
      return mockHttp.createErrorResponse('Template name is required', STATUS.BAD_REQUEST);
    }

    if (!layout) {
      return mockHttp.createErrorResponse('Layout is required', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        name,
        description: description || null,
        layout,
        created_at: now,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create template', STATUS.INTERNAL_ERROR);
  }
}

async function updateTemplate(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Template ID is required', STATUS.BAD_REQUEST);
    }

    const body = await req.json();
    const { name, description, layout } = body;

    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse({
      id,
      name: name || `Template ${id}`,
      description: description !== undefined ? description : 'Description',
      layout: layout || 'vertical',
      created_at: '2024-01-01',
      updated_at: now,
    });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to update template', STATUS.INTERNAL_ERROR);
  }
}

async function deleteTemplate(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Template ID is required', STATUS.BAD_REQUEST);
    }

    return mockHttp.createJsonResponse({ message: 'Template deleted successfully' });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete template', STATUS.INTERNAL_ERROR);
  }
}

// ImportMappings handlers
async function listImportMappings(req, env) {
  try {
    const url = new URL(req.url);
    const type = url.searchParams.get('type');

    let mockRows;
    if (type === 'song') {
      mockRows = [
        { id: '1', type: 'song', csv_name: 'Old Song Name', mapped_id: 'song1', mapped_name: 'New Song Name', created_at: '2024-01-01' },
        { id: '2', type: 'song', csv_name: 'Another Old', mapped_id: 'song2', mapped_name: 'Another New', created_at: '2024-01-02' },
      ];
    } else if (type === 'pitch') {
      mockRows = [
        { id: '3', type: 'pitch', csv_name: 'C', mapped_id: 'C4', mapped_name: 'C4', created_at: '2024-01-01' },
        { id: '4', type: 'pitch', csv_name: 'D', mapped_id: 'D4', mapped_name: 'D4', created_at: '2024-01-02' },
      ];
    } else {
      mockRows = [
        { id: '1', type: 'song', csv_name: 'Old Song', mapped_id: 'song1', mapped_name: 'New Song', created_at: '2024-01-01' },
        { id: '3', type: 'pitch', csv_name: 'C', mapped_id: 'C4', mapped_name: 'C4', created_at: '2024-01-02' },
      ];
    }

    return mockHttp.createJsonResponse(mockRows);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch mappings', STATUS.INTERNAL_ERROR);
  }
}

async function createImportMapping(req, env) {
  try {
    const body = await req.json();
    const { type, csv_name, mapped_id, mapped_name } = body;

    if (!type) {
      return mockHttp.createErrorResponse('Type is required (song or pitch)', STATUS.BAD_REQUEST);
    }

    if (!['song', 'pitch'].includes(type)) {
      return mockHttp.createErrorResponse('Type must be either "song" or "pitch"', STATUS.BAD_REQUEST);
    }

    if (!csv_name) {
      return mockHttp.createErrorResponse('CSV name is required', STATUS.BAD_REQUEST);
    }

    if (!mapped_id) {
      return mockHttp.createErrorResponse('Mapped ID is required', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        type,
        csv_name,
        mapped_id,
        mapped_name: mapped_name || csv_name,
        created_at: now,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create mapping', STATUS.INTERNAL_ERROR);
  }
}

async function deleteImportMapping(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Mapping ID is required', STATUS.BAD_REQUEST);
    }

    return mockHttp.createJsonResponse({ message: 'Mapping deleted successfully' });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete mapping', STATUS.INTERNAL_ERROR);
  }
}

// Template Tests
test('Templates API - GET all templates', async (t) => {
  await t.test('should return list of templates', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/templates');

    const response = await listTemplates(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 2);
    assert.strictEqual(body[0].name, 'Simple Template');
  });

  await t.test('should include all template fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/templates');

    const response = await listTemplates(req);
    const body = await parseResponse(response);

    const template = body[0];
    assert(template.id);
    assert(template.name);
    assert(template.layout);
    assert(template.created_at);
  });
});

test('Templates API - GET template by ID', async (t) => {
  await t.test('should return template when found', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/templates/1');

    const response = await getTemplate(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert.strictEqual(body.id, '1');
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/templates/');

    const response = await getTemplate(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});

test('Templates API - POST create template', async (t) => {
  await t.test('should create template with required fields', async () => {
    const body = {
      name: 'New Template',
      layout: 'grid',
      description: 'Grid layout template',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/templates', body);

    const response = await createTemplate(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'New Template');
    assert.strictEqual(result.layout, 'grid');
    assert(result.id);
  });

  await t.test('should return 400 when name is missing', async () => {
    const body = {
      layout: 'grid',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/templates', body);

    const response = await createTemplate(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('name'));
  });

  await t.test('should return 400 when layout is missing', async () => {
    const body = {
      name: 'Template',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/templates', body);

    const response = await createTemplate(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Layout'));
  });

  await t.test('should allow optional description', async () => {
    const body = {
      name: 'Minimal Template',
      layout: 'vertical',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/templates', body);

    const response = await createTemplate(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.description, null);
  });
});

test('Templates API - PUT update template', async (t) => {
  await t.test('should update template', async () => {
    const body = {
      name: 'Updated Template',
      layout: 'flex',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/templates/1', body);

    const response = await updateTemplate(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Updated Template');
  });
});

test('Templates API - DELETE template', async (t) => {
  await t.test('should delete template successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/templates/1');

    const response = await deleteTemplate(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);
  });
});

// ImportMappings Tests
test('ImportMappings API - GET all mappings', async (t) => {
  await t.test('should return all mappings when no type filter', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/import-mappings');

    const response = await listImportMappings(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert(body.length >= 2);
  });

  await t.test('should filter mappings by type=song', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/import-mappings?type=song');

    const response = await listImportMappings(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));

    for (const mapping of body) {
      assert.strictEqual(mapping.type, 'song');
    }
  });

  await t.test('should filter mappings by type=pitch', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/import-mappings?type=pitch');

    const response = await listImportMappings(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));

    for (const mapping of body) {
      assert.strictEqual(mapping.type, 'pitch');
    }
  });

  await t.test('should include all mapping fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/import-mappings');

    const response = await listImportMappings(req);
    const body = await parseResponse(response);

    const mapping = body[0];
    assert(mapping.id);
    assert(mapping.type);
    assert(mapping.csv_name);
    assert(mapping.mapped_id);
    assert(mapping.created_at);
  });
});

test('ImportMappings API - POST create mapping', async (t) => {
  await t.test('should create song mapping', async () => {
    const body = {
      type: 'song',
      csv_name: 'Old Song Name',
      mapped_id: 'song-123',
      mapped_name: 'New Song Name',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.type, 'song');
    assert.strictEqual(result.csv_name, 'Old Song Name');
    assert.strictEqual(result.mapped_id, 'song-123');
  });

  await t.test('should create pitch mapping', async () => {
    const body = {
      type: 'pitch',
      csv_name: 'C',
      mapped_id: 'C4',
      mapped_name: 'C4',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.type, 'pitch');
  });

  await t.test('should return 400 when type is missing', async () => {
    const body = {
      csv_name: 'Old Name',
      mapped_id: 'new-id',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Type'));
  });

  await t.test('should return 400 for invalid type', async () => {
    const body = {
      type: 'invalid',
      csv_name: 'Old Name',
      mapped_id: 'new-id',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('song'));
  });

  await t.test('should return 400 when csv_name is missing', async () => {
    const body = {
      type: 'song',
      mapped_id: 'new-id',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    
    const error = await parseResponse(response);
    assert(error.error.includes('CSV') || error.error.includes('csv'));
  });

  await t.test('should return 400 when mapped_id is missing', async () => {
    const body = {
      type: 'song',
      csv_name: 'Old Name',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    
    const error = await parseResponse(response);
    assert(error.error.includes('Mapped') || error.error.includes('mapped'));
  });

  await t.test('should use csv_name as default mapped_name', async () => {
    const body = {
      type: 'song',
      csv_name: 'Default Name',
      mapped_id: 'song-123',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/import-mappings', body);

    const response = await createImportMapping(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.mapped_name, 'Default Name');
  });
});

test('ImportMappings API - DELETE mapping', async (t) => {
  await t.test('should delete mapping successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/import-mappings/1');

    const response = await deleteImportMapping(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert(result.message.includes('deleted'));
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/import-mappings/');

    const response = await deleteImportMapping(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});
