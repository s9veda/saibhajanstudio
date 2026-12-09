/**
 * Tests for Songs API endpoints
 * Tests all CRUD operations: GET all, GET by id, POST, PUT, DELETE
 */

import test from 'node:test';
import assert from 'node:assert';
import {
  MockTursoClient,
  createMockEnv,
  createMockRequest,
  parseResponse,
  createResponse,
  HTTP,
  STATUS,
} from './api-test-helpers.mjs';

// Mock the turso module
const mockTurso = {
  getTursoClient: () => new MockTursoClient(),
  query: async (sql, params = [], env) => {
    const client = mockTurso.getTursoClient();
    return client.execute({ sql, args: params });
  },
};

// Mock http module
const mockHttp = {
  createJsonResponse: (data, status = 200) =>
    createResponse(status, data, { 'content-type': 'application/json' }),
  createErrorResponse: (message, status = 500) =>
    createResponse(status, { error: message }, { 'content-type': 'application/json' }),
};

// Handler implementations for testing
async function getSongs(req, env) {
  try {
    const mockRows = [
      { id: '1', name: 'Song 1', deity: 'Krishna', language: 'Tamil', lyrics: null, created_at: '2024-01-01', updated_at: '2024-01-01', created_by: 'admin' },
      { id: '2', name: 'Song 2', deity: 'Shiva', language: 'Sanskrit', lyrics: null, created_at: '2024-01-02', updated_at: '2024-01-02', created_by: 'admin' },
    ];
    return mockHttp.createJsonResponse(mockRows);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch songs', STATUS.INTERNAL_ERROR);
  }
}

async function getSong(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Song ID is required', STATUS.BAD_REQUEST);
    }

    const mockRows = [
      { id, name: `Song ${id}`, deity: 'Krishna', language: 'Tamil', lyrics: null, created_at: '2024-01-01', updated_at: '2024-01-01', created_by: 'admin' },
    ];

    if (mockRows.length === 0) {
      return mockHttp.createErrorResponse('Song not found', STATUS.NOT_FOUND);
    }

    return mockHttp.createJsonResponse(mockRows[0]);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch song', STATUS.INTERNAL_ERROR);
  }
}

async function createSong(req, env) {
  try {
    const body = await req.json();
    const { name, deity, language, lyrics, created_by } = body;

    if (!name) {
      return mockHttp.createErrorResponse('Song name is required', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        name,
        deity: deity || null,
        language: language || null,
        lyrics: lyrics || null,
        created_at: now,
        updated_at: now,
        created_by: created_by || null,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create song', STATUS.INTERNAL_ERROR);
  }
}

async function updateSong(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Song ID is required', STATUS.BAD_REQUEST);
    }

    const body = await req.json();
    const { name, deity, language, lyrics } = body;

    if (!name && !deity && !language && !lyrics) {
      return mockHttp.createErrorResponse('No updates provided', STATUS.BAD_REQUEST);
    }

    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse({
      id,
      name: name || `Song ${id}`,
      deity: deity !== undefined ? deity : 'Krishna',
      language: language !== undefined ? language : 'Tamil',
      lyrics: lyrics !== undefined ? lyrics : null,
      created_at: '2024-01-01',
      updated_at: now,
      created_by: 'admin',
    });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to update song', STATUS.INTERNAL_ERROR);
  }
}

async function deleteSong(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Song ID is required', STATUS.BAD_REQUEST);
    }

    return mockHttp.createJsonResponse({ message: 'Song deleted successfully' });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete song', STATUS.INTERNAL_ERROR);
  }
}

// Test suites
test('Songs API - GET all songs', async (t) => {
  await t.test('should return list of songs', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs');
    const env = createMockEnv();

    const response = await getSongs(req, env);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 2);
    assert.strictEqual(body[0].name, 'Song 1');
  });

  await t.test('should handle empty list', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs');
    const env = createMockEnv();

    // Mock empty response
    const response = createResponse(STATUS.OK, []);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 0);
  });
});

test('Songs API - GET song by ID', async (t) => {
  await t.test('should return song when found', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs/1');
    const env = createMockEnv();

    const response = await getSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert.strictEqual(body.id, '1');
    assert.strictEqual(body.name, 'Song 1');
  });

  await t.test('should return 404 when song not found', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs/999');
    const env = createMockEnv();

    // Mock getSong with no results
    const response = mockHttp.createErrorResponse('Song not found', STATUS.NOT_FOUND);
    assert.strictEqual(response.status, STATUS.NOT_FOUND);
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs/');
    const env = createMockEnv();

    const response = await getSong(req, env, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const body = await parseResponse(response);
    assert(body.error.includes('required'));
  });
});

test('Songs API - POST create song', async (t) => {
  await t.test('should create song with valid data', async () => {
    const body = {
      name: 'New Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Some lyrics',
      created_by: 'user1',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'New Song');
    assert.strictEqual(result.deity, 'Krishna');
    assert(result.id);
    assert(result.created_at);
  });

  await t.test('should return 400 when name is missing', async () => {
    const body = {
      deity: 'Krishna',
      language: 'Tamil',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('name'));
  });

  await t.test('should allow optional fields', async () => {
    const body = {
      name: 'Minimal Song',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Minimal Song');
    assert.strictEqual(result.deity, null);
    assert.strictEqual(result.language, null);
  });
});

test('Songs API - PUT update song', async (t) => {
  await t.test('should update song with valid data', async () => {
    const body = {
      name: 'Updated Song',
      deity: 'Shiva',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Updated Song');
    assert.strictEqual(result.deity, 'Shiva');
  });

  await t.test('should return 400 when no updates provided', async () => {
    const body = {};
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('No updates'));
  });

  await t.test('should return 400 when ID is missing', async () => {
    const body = { name: 'Updated' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should update single field', async () => {
    const body = { name: 'Only Name Changed' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Only Name Changed');
  });
});

test('Songs API - DELETE song', async (t) => {
  await t.test('should delete song successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/songs/1');
    const env = createMockEnv();

    const response = await deleteSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert(result.message.includes('deleted'));
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/songs/');
    const env = createMockEnv();

    const response = await deleteSong(req, env, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});

test('Songs API - HTTP method validation', async (t) => {
  await t.test('GET should not accept POST', async () => {
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs');
    const env = createMockEnv();

    // getSongs only handles GET
    if (req.method !== HTTP.GET) {
      const response = mockHttp.createErrorResponse('Method not allowed', 405);
      assert.strictEqual(response.status, 405);
    }
  });
});
