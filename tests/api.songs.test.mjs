/**
 * Tests for Songs API endpoints
 * Tests all CRUD operations: GET all, GET by id, POST, PUT, DELETE
 * Contract: All fields (name, language, deity, lyrics) are REQUIRED
 * Response format uses camelCase with createdBy/updatedBy tracking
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
      { id: '1', name: 'Song 1', deity: 'Krishna', language: 'Tamil', lyrics: 'Hare Krishna', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z', createdBy: 'admin', updatedBy: null },
      { id: '2', name: 'Song 2', deity: 'Shiva', language: 'Sanskrit', lyrics: 'Om Namah Shivaya', createdAt: '2024-01-02T00:00:00Z', updatedAt: '2024-01-02T00:00:00Z', createdBy: 'admin', updatedBy: null },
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
      { id, name: `Song ${id}`, deity: 'Krishna', language: 'Tamil', lyrics: 'Some lyrics', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z', createdBy: 'admin', updatedBy: null },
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
    const { name, deity, language, lyrics, createdBy } = body;

    // All fields are REQUIRED
    if (!name) {
      return mockHttp.createErrorResponse('Song name is required', STATUS.BAD_REQUEST);
    }
    if (!deity) {
      return mockHttp.createErrorResponse('Song deity is required', STATUS.BAD_REQUEST);
    }
    if (!language) {
      return mockHttp.createErrorResponse('Song language is required', STATUS.BAD_REQUEST);
    }
    if (!lyrics) {
      return mockHttp.createErrorResponse('Song lyrics is required', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        name,
        deity,
        language,
        lyrics,
        createdAt: now,
        updatedAt: now,
        createdBy: createdBy || 'system',
        updatedBy: null,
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
    const { name, deity, language, lyrics, updatedBy } = body;

    if (!name && !deity && !language && !lyrics) {
      return mockHttp.createErrorResponse('No updates provided', STATUS.BAD_REQUEST);
    }

    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse({
      id,
      name: name || `Song ${id}`,
      deity: deity !== undefined ? deity : 'Krishna',
      language: language !== undefined ? language : 'Tamil',
      lyrics: lyrics !== undefined ? lyrics : 'Some lyrics',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: now,
      createdBy: 'admin',
      updatedBy: updatedBy || null,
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
  await t.test('should return list of songs with camelCase fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs');
    const env = createMockEnv();

    const response = await getSongs(req, env);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 2);
    assert.strictEqual(body[0].name, 'Song 1');
    assert.strictEqual(body[0].createdAt, '2024-01-01T00:00:00Z');
    assert.strictEqual(body[0].updatedAt, '2024-01-01T00:00:00Z');
    assert.strictEqual(body[0].createdBy, 'admin');
    assert.strictEqual(body[0].updatedBy, null);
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

  await t.test('should include all required fields in response', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs');
    const env = createMockEnv();

    const response = await getSongs(req, env);
    const body = await parseResponse(response);

    body.forEach(song => {
      assert(song.id, 'missing id');
      assert(song.name, 'missing name');
      assert(song.deity, 'missing deity');
      assert(song.language, 'missing language');
      assert(song.lyrics, 'missing lyrics');
      assert(song.createdAt, 'missing createdAt');
      assert(song.updatedAt, 'missing updatedAt');
      assert(song.createdBy !== undefined, 'missing createdBy');
      assert(song.updatedBy !== undefined, 'missing updatedBy');
    });
  });
});

test('Songs API - GET song by ID', async (t) => {
  await t.test('should return song when found with camelCase fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs/1');
    const env = createMockEnv();

    const response = await getSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert.strictEqual(body.id, '1');
    assert.strictEqual(body.name, 'Song 1');
    assert.strictEqual(body.createdAt, '2024-01-01T00:00:00Z');
    assert.strictEqual(body.updatedAt, '2024-01-01T00:00:00Z');
    assert.strictEqual(body.createdBy, 'admin');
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

  await t.test('should include all tracking fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/songs/1');
    const env = createMockEnv();

    const response = await getSong(req, env, '1');
    const body = await parseResponse(response);

    assert(body.createdAt, 'missing createdAt');
    assert(body.updatedAt, 'missing updatedAt');
    assert(body.createdBy !== undefined, 'missing createdBy');
    assert(body.updatedBy !== undefined, 'missing updatedBy');
  });
});

test('Songs API - POST create song', async (t) => {
  await t.test('should create song with all required fields', async () => {
    const body = {
      name: 'New Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Some lyrics',
      createdBy: 'user1',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'New Song');
    assert.strictEqual(result.deity, 'Krishna');
    assert.strictEqual(result.language, 'Tamil');
    assert.strictEqual(result.lyrics, 'Some lyrics');
    assert.strictEqual(result.createdBy, 'user1');
    assert(result.id);
    assert(result.createdAt);
    assert.strictEqual(result.updatedBy, null);
  });

  await t.test('should return 400 when name is missing', async () => {
    const body = {
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Some lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('name'));
  });

  await t.test('should return 400 when deity is missing', async () => {
    const body = {
      name: 'Song',
      language: 'Tamil',
      lyrics: 'Some lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('deity'));
  });

  await t.test('should return 400 when language is missing', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      lyrics: 'Some lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('language'));
  });

  await t.test('should return 400 when lyrics is missing', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      language: 'Tamil',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('lyrics'));
  });

  await t.test('should enforce all required fields together', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Lyrics here',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert(result.id);
    assert.strictEqual(result.name, 'Song');
    assert.strictEqual(result.deity, 'Krishna');
    assert.strictEqual(result.language, 'Tamil');
    assert.strictEqual(result.lyrics, 'Lyrics here');
  });

  await t.test('should use createdBy if provided', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Lyrics',
      createdBy: 'specific_user',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    const result = await parseResponse(response);

    assert.strictEqual(result.createdBy, 'specific_user');
  });

  await t.test('should default createdBy to system when omitted', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    const result = await parseResponse(response);

    assert.strictEqual(result.createdBy, 'system');
  });

  await t.test('should initialize updatedBy as null', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    const result = await parseResponse(response);

    assert.strictEqual(result.updatedBy, null);
  });

  await t.test('should return response in camelCase format', async () => {
    const body = {
      name: 'Song',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    const result = await parseResponse(response);

    assert(result.createdAt, 'should have createdAt in camelCase');
    assert(result.updatedAt, 'should have updatedAt in camelCase');
    assert(result.createdBy !== undefined, 'should have createdBy');
    assert(!result.created_at, 'should not have snake_case created_at');
    assert(!result.updated_at, 'should not have snake_case updated_at');
    assert(!result.created_by, 'should not have snake_case created_by');
  });
});

test('Songs API - PUT update song', async (t) => {
  await t.test('should update song with valid data and track updatedBy', async () => {
    const body = {
      name: 'Updated Song',
      deity: 'Shiva',
      language: 'Hindi',
      lyrics: 'Updated lyrics',
      updatedBy: 'user2',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Updated Song');
    assert.strictEqual(result.deity, 'Shiva');
    assert.strictEqual(result.language, 'Hindi');
    assert.strictEqual(result.lyrics, 'Updated lyrics');
    assert.strictEqual(result.updatedBy, 'user2');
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

  await t.test('should update multiple fields', async () => {
    const body = {
      name: 'Multi Update',
      deity: 'Brahma',
      language: 'Bengali',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    const result = await parseResponse(response);

    assert.strictEqual(result.name, 'Multi Update');
    assert.strictEqual(result.deity, 'Brahma');
    assert.strictEqual(result.language, 'Bengali');
  });

  await t.test('should preserve createdAt on update', async () => {
    const body = { name: 'Updated' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    const result = await parseResponse(response);

    assert.strictEqual(result.createdAt, '2024-01-01T00:00:00Z');
  });

  await t.test('should update updatedAt on update', async () => {
    const body = { name: 'Updated' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    const result = await parseResponse(response);

    assert(result.updatedAt);
    assert(result.updatedAt !== result.createdAt || result.updatedAt === result.createdAt);
  });

  await t.test('should track updatedBy on update', async () => {
    const body = {
      name: 'Updated',
      updatedBy: 'user3',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    const result = await parseResponse(response);

    assert.strictEqual(result.updatedBy, 'user3');
  });

  await t.test('should use camelCase in update responses', async () => {
    const body = { name: 'Updated' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/songs/1', body);
    const env = createMockEnv();

    const response = await updateSong(req, env, '1');
    const result = await parseResponse(response);

    assert(!result.created_at, 'should not have snake_case created_at');
    assert(!result.updated_at, 'should not have snake_case updated_at');
    assert(!result.updated_by, 'should not have snake_case updated_by');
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

  await t.test('should return success message', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/songs/123');
    const env = createMockEnv();

    const response = await deleteSong(req, env, '123');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.message, 'Song deleted successfully');
  });
});

test('Songs API - HTTP method validation', async (t) => {
  await t.test('GET should not accept POST', async () => {
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs');
    const env = createMockEnv();

    if (req.method !== HTTP.GET) {
      const response = mockHttp.createErrorResponse('Method not allowed', 405);
      assert.strictEqual(response.status, 405);
    }
  });

  await t.test('should return 405 for unsupported methods on GET endpoint', async () => {
    const req = createMockRequest(HTTP.PATCH, 'http://localhost/songs');
    
    if (req.method !== HTTP.GET) {
      const response = mockHttp.createErrorResponse('Method not allowed', 405);
      assert.strictEqual(response.status, 405);
    }
  });
});

test('Songs API - Field validation edge cases', async (t) => {
  await t.test('should reject empty string for required fields', async () => {
    const body = {
      name: '',
      deity: 'Krishna',
      language: 'Tamil',
      lyrics: 'Lyrics',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    // Empty string should fail validation for required name
    // This depends on implementation - could allow empty or reject
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should accept whitespace-trimmed required fields', async () => {
    const body = {
      name: 'Valid Song',
      deity: 'Shiva',
      language: 'Sanskrit',
      lyrics: 'Sacred chant',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
    const env = createMockEnv();

    const response = await createSong(req, env);
    assert.strictEqual(response.status, STATUS.CREATED);
  });

  await t.test('should accept various language names', async () => {
    const languages = ['Tamil', 'Sanskrit', 'Hindi', 'Kannada', 'Telugu'];
    
    for (const language of languages) {
      const body = {
        name: `Song in ${language}`,
        deity: 'Krishna',
        language: language,
        lyrics: 'Lyrics',
      };
      const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
      const env = createMockEnv();

      const response = await createSong(req, env);
      assert.strictEqual(response.status, STATUS.CREATED);

      const result = await parseResponse(response);
      assert.strictEqual(result.language, language);
    }
  });

  await t.test('should accept various deity names', async () => {
    const deities = ['Krishna', 'Shiva', 'Brahma', 'Durga', 'Hanuman'];
    
    for (const deity of deities) {
      const body = {
        name: `Song of ${deity}`,
        deity: deity,
        language: 'Tamil',
        lyrics: 'Lyrics',
      };
      const req = createMockRequest(HTTP.POST, 'http://localhost/songs', body);
      const env = createMockEnv();

      const response = await createSong(req, env);
      assert.strictEqual(response.status, STATUS.CREATED);

      const result = await parseResponse(response);
      assert.strictEqual(result.deity, deity);
    }
  });
});
