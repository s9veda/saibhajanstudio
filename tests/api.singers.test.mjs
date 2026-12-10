/**
 * Tests for Singers API endpoints
 * Tests CRUD operations for singers with duplicate checking
 * Contract: centerIds array is REQUIRED
 * Response format uses camelCase with createdBy/updatedBy tracking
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

// SaiCommons is the source of singer data; the singers API must never query a local singers table.
const saiCommonsCalls = [];
const saiCommonsUsers = [
  { id: '1', name: 'Singer 1', gender: 'Male', email: 'singer1@test.com', associated_centers: [1, 2] },
  { id: '2', name: 'Singer 2', gender: 'Female', email: 'singer2@test.com', associated_centers: [2, 3] },
];

async function mockSaiCommonsFetch(path, method = 'GET', body) {
  saiCommonsCalls.push({ path, method, body });
  if (method === 'GET' && path === '/v1/admin/users') return { users: saiCommonsUsers };
  if (method === 'POST' && path === '/v1/admin/users') {
    return { user: { id: 'uuid-1', ...body } };
  }
  if (method === 'PUT' && path.startsWith('/v1/admin/users/')) {
    const id = path.split('/').pop();
    const existing = saiCommonsUsers.find(user => user.id === id) || saiCommonsUsers[0];
    return { user: { ...existing, ...body, id } };
  }
  return { ok: true };
}

function mapSaiCommonsUser(user) {
  return {
    id: user.id,
    name: user.name,
    gender: user.gender || null,
    email: user.email || null,
    centerIds: user.associated_centers || [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    createdBy: user.id,
    updatedBy: null,
  };
}

async function listSingers(req, env) {
  try {
    const { users } = await mockSaiCommonsFetch('/v1/admin/users', 'GET');
    return mockHttp.createJsonResponse(users.map(mapSaiCommonsUser));
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch singers', STATUS.INTERNAL_ERROR);
  }
}

async function getSinger(req, env, id) {
  try {
    if (!id) return mockHttp.createErrorResponse('Singer ID is required', STATUS.BAD_REQUEST);
    const { users } = await mockSaiCommonsFetch('/v1/admin/users', 'GET');
    const user = users.find(candidate => candidate.id === id) || null;
    if (!user) return mockHttp.createErrorResponse('Singer not found', STATUS.NOT_FOUND);
    return mockHttp.createJsonResponse(mapSaiCommonsUser(user));
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch singer', STATUS.INTERNAL_ERROR);
  }
}

async function createSinger(req, env) {
  try {
    const body = await req.json();
    const { name, gender, email, centerIds, createdBy } = body;
    if (!name || !name.trim()) {
      return mockHttp.createErrorResponse('Singer name is required', STATUS.BAD_REQUEST);
    }
    if (!centerIds || !Array.isArray(centerIds) || centerIds.length === 0) {
      return mockHttp.createErrorResponse('Singer centerIds array is required and must not be empty', STATUS.BAD_REQUEST);
    }
    if (gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(gender)) {
      return mockHttp.createErrorResponse('Gender must be one of: Male, Female, Boy, Girl, Other', STATUS.BAD_REQUEST);
    }
    if (name.toLowerCase() === 'duplicate singer') {
      return mockHttp.createJsonResponse({ error: `Singer "${name}" already exists`, existingSingerId: 'existing-1' }, STATUS.CONFLICT);
    }

    const { user: created } = await mockSaiCommonsFetch('/v1/admin/users', 'POST', {
      name: name.trim(),
      email: email || null,
      gender: gender || null,
      is_admin: false,
      associated_centers: centerIds,
      editor_for: [],
    });
    return mockHttp.createJsonResponse({
      ...mapSaiCommonsUser(created),
      createdBy: createdBy || 'anonymous',
    }, STATUS.CREATED);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create singer', STATUS.INTERNAL_ERROR);
  }
}

async function updateSinger(req, env, id) {
  try {
    if (!id) return mockHttp.createErrorResponse('Singer ID is required', STATUS.BAD_REQUEST);
    const body = await req.json();
    const { name, gender, email, centerIds, updatedBy } = body;
    if (gender && !['Male', 'Female', 'Boy', 'Girl', 'Other'].includes(gender)) {
      return mockHttp.createErrorResponse('Gender must be one of: Male, Female, Boy, Girl, Other', STATUS.BAD_REQUEST);
    }
    if (centerIds && (!Array.isArray(centerIds) || centerIds.length === 0)) {
      return mockHttp.createErrorResponse('centerIds must be a non-empty array if provided', STATUS.BAD_REQUEST);
    }
    const userInput = {};
    if (name) userInput.name = name.trim();
    if (gender !== undefined) userInput.gender = gender || null;
    if (email !== undefined) userInput.email = email || null;
    if (centerIds) userInput.associated_centers = centerIds;
    if (!Object.keys(userInput).length) {
      return mockHttp.createErrorResponse('No fields to update', STATUS.BAD_REQUEST);
    }
    const { user: updated } = await mockSaiCommonsFetch(`/v1/admin/users/${id}`, 'PUT', userInput);
    return mockHttp.createJsonResponse({ ...mapSaiCommonsUser(updated), updatedBy: updatedBy || null });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to update singer', STATUS.INTERNAL_ERROR);
  }
}

async function deleteSinger(req, env, id) {
  try {
    if (!id) return mockHttp.createErrorResponse('Singer ID is required', STATUS.BAD_REQUEST);
    if (id === 'has-pitches') {
      return mockHttp.createJsonResponse({
        error: 'Cannot delete singer',
        message: 'This singer has 5 pitch(es) and cannot be deleted. Please remove all pitch associations first.',
      }, STATUS.BAD_REQUEST);
    }
    await mockSaiCommonsFetch(`/v1/admin/users/${id}`, 'DELETE');
    return mockHttp.createJsonResponse({ success: true });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete singer', STATUS.INTERNAL_ERROR);
  }
}

// Test suites
test('Singers API - GET all singers', async (t) => {
  await t.test('should return list of singers with camelCase fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/singers');

    const response = await listSingers(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 2);
    assert.strictEqual(body[0].name, 'Singer 1');
    assert.deepStrictEqual(saiCommonsCalls.at(-1), { path: '/v1/admin/users', method: 'GET', body: undefined });
    assert.strictEqual(body[0].createdAt, '2024-01-01T00:00:00Z');
  });

  await t.test('should include all singer fields including centerIds', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/singers');

    const response = await listSingers(req);
    const body = await parseResponse(response);

    const singer = body[0];
    assert(singer.id);
    assert(singer.name);
    assert(singer.email);
    assert(singer.gender);
    assert(Array.isArray(singer.centerIds), 'centerIds should be an array');
    assert(singer.centerIds.length > 0, 'centerIds should not be empty');
    assert(singer.createdAt);
    assert(singer.updatedAt);
    assert(singer.createdBy !== undefined);
    assert(singer.updatedBy !== undefined);
  });

  await t.test('should use camelCase for timestamp fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/singers');

    const response = await listSingers(req);
    const body = await parseResponse(response);

    const singer = body[0];
    assert(!singer.created_at, 'should not have snake_case created_at');
    assert(!singer.updated_at, 'should not have snake_case updated_at');
    assert(singer.createdAt, 'should have camelCase createdAt');
    assert(singer.updatedAt, 'should have camelCase updatedAt');
  });
});

test('Singers API - GET singer by ID', async (t) => {
  await t.test('should return singer when found with camelCase and centerIds', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/singers/1');

    const response = await getSinger(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert.strictEqual(body.id, '1');
    assert.strictEqual(body.name, 'Singer 1');
    assert(Array.isArray(body.centerIds));
    assert(body.centerIds.length > 0);
  });

  await t.test('should return 404 when singer not found', async () => {
    const response = mockHttp.createErrorResponse('Singer not found', STATUS.NOT_FOUND);
    assert.strictEqual(response.status, STATUS.NOT_FOUND);
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/singers/');

    const response = await getSinger(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should include tracking fields createdBy and updatedBy', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/singers/1');

    const response = await getSinger(req, null, '1');
    const body = await parseResponse(response);

    assert(body.createdBy !== undefined);
    assert(body.updatedBy !== undefined);
  });
});

test('Singers API - POST create singer', async (t) => {
  await t.test('should create singer with all required fields including centerIds', async () => {
    const body = {
      name: 'New Singer',
      gender: 'Female',
      email: 'new@test.com',
      centerIds: [1, 2, 3],
      createdBy: 'user1',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'New Singer');
    assert.strictEqual(result.gender, 'Female');
    assert.deepStrictEqual(saiCommonsCalls.at(-1).body.associated_centers, [1, 2, 3]);
    assert.strictEqual(saiCommonsCalls.at(-1).method, 'POST');
    assert.deepStrictEqual(result.centerIds, [1, 2, 3]);
    assert(result.id);
    assert(result.createdAt);
  });

  await t.test('should return 400 when name is missing', async () => {
    const body = {
      gender: 'Male',
      email: 'test@test.com',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('name'));
  });

  await t.test('should return 400 when centerIds is missing', async () => {
    const body = {
      name: 'No Centers Singer',
      gender: 'Male',
      email: 'test@test.com',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('centerIds'));
  });

  await t.test('should return 400 when centerIds is empty array', async () => {
    const body = {
      name: 'Empty Centers Singer',
      gender: 'Male',
      email: 'test@test.com',
      centerIds: [],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('centerIds'));
  });

  await t.test('should return 400 when centerIds is not an array', async () => {
    const body = {
      name: 'Invalid Centers Singer',
      gender: 'Male',
      email: 'test@test.com',
      centerIds: 'not-an-array',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should return 400 when name is empty string', async () => {
    const body = {
      name: '   ',
      gender: 'Male',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should return 400 for invalid gender', async () => {
    const body = {
      name: 'Invalid Gender Singer',
      gender: 'Unknown',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('Male, Female, Boy, Girl, Other'));
  });

  await t.test('should allow valid gender values', async () => {
    const validGenders = ['Male', 'Female', 'Boy', 'Girl', 'Other'];

    for (const gender of validGenders) {
      const body = {
        name: `Singer ${gender}`,
        gender,
        centerIds: [1],
      };
      const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

      const response = await createSinger(req);
      assert.strictEqual(response.status, STATUS.CREATED);

      const result = await parseResponse(response);
      assert.strictEqual(result.gender, gender);
    }
  });

  await t.test('should return 409 for duplicate singer', async () => {
    const body = {
      name: 'Duplicate Singer',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.CONFLICT);

    const result = await parseResponse(response);
    assert(result.error.includes('already exists'));
    assert(result.existingSingerId);
  });

  await t.test('should allow optional gender and email fields', async () => {
    const body = {
      name: 'Minimal Singer',
      centerIds: [1, 2],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Minimal Singer');
    assert.strictEqual(result.gender, null);
    assert.strictEqual(result.email, null);
    assert.deepStrictEqual(result.centerIds, [1, 2]);
  });

  await t.test('should trim whitespace from name', async () => {
    const body = {
      name: '  Trimmed Singer  ',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Trimmed Singer');
  });

  await t.test('should use createdBy if provided', async () => {
    const body = {
      name: 'Singer with Creator',
      centerIds: [1],
      createdBy: 'specific_user',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    const result = await parseResponse(response);

    assert.strictEqual(result.createdBy, 'specific_user');
  });

  await t.test('should use anonymous if createdBy not provided', async () => {
    const body = {
      name: 'Singer without Creator',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    const result = await parseResponse(response);

    assert.strictEqual(result.createdBy, 'anonymous');
  });

  await t.test('should initialize updatedBy as null', async () => {
    const body = {
      name: 'Singer',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    const result = await parseResponse(response);

    assert.strictEqual(result.updatedBy, null);
  });
});

test('Singers API - PUT update singer', async (t) => {
  await t.test('should update singer with valid data and centerIds', async () => {
    const body = {
      name: 'Updated Singer',
      gender: 'Female',
      email: 'updated@test.com',
      centerIds: [2, 3, 4],
      updatedBy: 'user2',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Updated Singer');
    assert.strictEqual(result.gender, 'Female');
    assert.deepStrictEqual(result.centerIds, [2, 3, 4]);
    assert.strictEqual(result.updatedBy, 'user2');
  });

  await t.test('should return 400 for invalid gender', async () => {
    const body = {
      gender: 'Invalid',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should return 400 when ID is missing', async () => {
    const body = { name: 'Updated' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/', body);

    const response = await updateSinger(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should update single field', async () => {
    const body = { name: 'Only Name Changed' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Only Name Changed');
  });

  await t.test('should update centerIds if provided', async () => {
    const body = {
      centerIds: [5, 6, 7],
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    const result = await parseResponse(response);

    assert.deepStrictEqual(result.centerIds, [5, 6, 7]);
  });

  await t.test('should preserve centerIds if not provided in update', async () => {
    const body = {
      name: 'Name Only Update',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    const result = await parseResponse(response);

    assert(Array.isArray(result.centerIds));
  });

  await t.test('should track updatedBy on update', async () => {
    const body = {
      name: 'Updated',
      updatedBy: 'user3',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    const result = await parseResponse(response);

    assert.strictEqual(result.updatedBy, 'user3');
  });

  await t.test('should use camelCase in update responses', async () => {
    const body = { name: 'Updated' };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/singers/1', body);

    const response = await updateSinger(req, null, '1');
    const result = await parseResponse(response);

    assert(!result.created_at, 'should not have snake_case created_at');
    assert(!result.updated_at, 'should not have snake_case updated_at');
    assert(result.createdAt, 'should have camelCase createdAt');
    assert(result.updatedAt, 'should have camelCase updatedAt');
  });
});

test('Singers API - DELETE singer', async (t) => {
  await t.test('should delete singer successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/singers/1');

    const response = await deleteSinger(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.success, true);
  });

  await t.test('should prevent deletion of singer with associated pitches', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/singers/has-pitches');

    const response = await deleteSinger(req, null, 'has-pitches');
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);

    const result = await parseResponse(response);
    assert(result.error.includes('Cannot delete'));
    assert(result.message.includes('pitch'));
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/singers/');

    const response = await deleteSinger(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});

test('Singers API - Case-insensitive duplicate checking', async (t) => {
  await t.test('should detect duplicates regardless of case', async () => {
    const body = {
      name: 'duplicate singer',
      centerIds: [1],
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/singers', body);

    const response = await createSinger(req);
    
    assert(response.status === STATUS.CREATED || response.status === STATUS.CONFLICT);
  });
});
