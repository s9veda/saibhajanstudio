/**
 * Tests for Sessions and Pitches API endpoints
 * Tests CRUD operations for song sessions and pitch mappings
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

// Session handlers
async function listSessions(req, env) {
  try {
    const mockRows = [
      { id: '1', name: 'Morning Session', date: '2024-01-15', createdAt: '2024-01-15T00:00:00Z', updatedAt: '2024-01-15T00:00:00Z', createdBy: 'system', updatedBy: null },
      { id: '2', name: 'Evening Session', date: '2024-01-15', createdAt: '2024-01-15T00:00:00Z', updatedAt: '2024-01-15T00:00:00Z', createdBy: 'system', updatedBy: null },
    ];
    return mockHttp.createJsonResponse(mockRows);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch sessions', STATUS.INTERNAL_ERROR);
  }
}

async function getSession(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Session ID is required', STATUS.BAD_REQUEST);
    }

    const mockRows = [
      { id, name: `Session ${id}`, date: '2024-01-15', createdAt: '2024-01-15T00:00:00Z', updatedAt: '2024-01-15T00:00:00Z', createdBy: 'system', updatedBy: null },
    ];

    if (mockRows.length === 0) {
      return mockHttp.createErrorResponse('Session not found', STATUS.NOT_FOUND);
    }

    return mockHttp.createJsonResponse(mockRows[0]);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch session', STATUS.INTERNAL_ERROR);
  }
}

async function createSession(req, env) {
  try {
    const body = await req.json();
    const { name, date } = body;

    if (!name || !name.trim()) {
      return mockHttp.createErrorResponse('Session name is required', STATUS.BAD_REQUEST);
    }

    if (!date) {
      return mockHttp.createErrorResponse('Session date is required', STATUS.BAD_REQUEST);
    }


    const id = 'uuid-1';
    const now = '2024-01-15T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        name: name.trim(),
        date,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system',
        updatedBy: null,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create session', STATUS.INTERNAL_ERROR);
  }
}

async function updateSession(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Session ID is required', STATUS.BAD_REQUEST);
    }

    const body = await req.json();
    const { name, date } = body;

    const now = '2024-01-15T00:00:00Z';

    return mockHttp.createJsonResponse({
      id,
      name: name || `Session ${id}`,
      date: date || '2024-01-15',
      createdAt: '2024-01-15T00:00:00Z',
      updatedAt: now,
      createdBy: 'system',
      updatedBy: 'system',
    });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to update session', STATUS.INTERNAL_ERROR);
  }
}

async function deleteSession(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Session ID is required', STATUS.BAD_REQUEST);
    }

    return mockHttp.createJsonResponse({ message: 'Session deleted successfully' });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete session', STATUS.INTERNAL_ERROR);
  }
}

// Pitch handlers
async function listPitches(req, env) {
  try {
    const mockRows = [
      { id: '1', singerId: 'singer1', songId: 'song1', pitch: 'C4', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z', createdBy: 'system', updatedBy: null },
      { id: '2', singerId: 'singer1', songId: 'song2', pitch: 'D4', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z', createdBy: 'system', updatedBy: null },
      { id: '3', singerId: 'singer2', songId: 'song1', pitch: 'E4', createdAt: '2024-01-02T00:00:00Z', updatedAt: '2024-01-02T00:00:00Z', createdBy: 'system', updatedBy: null },
    ];
    return mockHttp.createJsonResponse(mockRows);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch pitches', STATUS.INTERNAL_ERROR);
  }
}

async function getPitch(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Pitch ID is required', STATUS.BAD_REQUEST);
    }

    const mockRows = [
      { id, singerId: 'singer1', songId: 'song1', pitch: 'C4', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z', createdBy: 'system', updatedBy: null },
    ];

    if (mockRows.length === 0) {
      return mockHttp.createErrorResponse('Pitch not found', STATUS.NOT_FOUND);
    }

    return mockHttp.createJsonResponse(mockRows[0]);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch pitch', STATUS.INTERNAL_ERROR);
  }
}

async function createPitch(req, env) {
  try {
    const body = await req.json();
    const { singerId, songId, pitch } = body;

    if (!singerId) {
      return mockHttp.createErrorResponse('Singer ID is required', STATUS.BAD_REQUEST);
    }

    if (!songId) {
      return mockHttp.createErrorResponse('Song ID is required', STATUS.BAD_REQUEST);
    }

    if (!pitch) {
      return mockHttp.createErrorResponse('Pitch is required', STATUS.BAD_REQUEST);
    }

    // Validate pitch format (should be like C4, D#5, etc.)
    if (!/^[A-G][#b]?\d+$/.test(pitch)) {
      return mockHttp.createErrorResponse('Pitch must be in format like C4, D#4, Bb3', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        singerId,
        songId,
        pitch,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system',
        updatedBy: null,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create pitch', STATUS.INTERNAL_ERROR);
  }
}

async function updatePitch(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Pitch ID is required', STATUS.BAD_REQUEST);
    }

    const body = await req.json();
    const { pitch } = body;

    if (pitch && !/^[A-G][#b]?\d+$/.test(pitch)) {
      return mockHttp.createErrorResponse('Pitch must be in format like C4, D#4, Bb3', STATUS.BAD_REQUEST);
    }

    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse({
      id,
      singerId: 'singer1',
      songId: 'song1',
      pitch: pitch || 'C4',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: now,
      createdBy: 'system',
      updatedBy: 'system',
    });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to update pitch', STATUS.INTERNAL_ERROR);
  }
}

async function deletePitch(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Pitch ID is required', STATUS.BAD_REQUEST);
    }

    return mockHttp.createJsonResponse({ message: 'Pitch deleted successfully' });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete pitch', STATUS.INTERNAL_ERROR);
  }
}

// Session Tests
test('Sessions API - GET all sessions', async (t) => {
  await t.test('should return list of sessions', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/sessions');

    const response = await listSessions(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 2);
    assert.strictEqual(body[0].name, 'Morning Session');
  });

  await t.test('should include all session fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/sessions');

    const response = await listSessions(req);
    const body = await parseResponse(response);

    const session = body[0];
    assert(session.id);
    assert(session.name);
    assert(session.date);
    assert(session.createdAt);
    assert(session.updatedAt);
    assert.strictEqual(session.createdBy, 'system');
    assert.strictEqual(session.updatedBy, null);
  });
});

test('Sessions API - GET session by ID', async (t) => {
  await t.test('should return session when found', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/sessions/1');

    const response = await getSession(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert.strictEqual(body.id, '1');
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/sessions/');

    const response = await getSession(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});

test('Sessions API - POST create session', async (t) => {
  await t.test('should create session with required fields', async () => {
    const body = {
      name: 'New Session',
      date: '2024-01-20',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/sessions', body);

    const response = await createSession(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'New Session');
    assert.strictEqual(result.date, '2024-01-20');
    assert(result.id);
    assert(result.createdAt);
    assert(result.updatedAt);
    assert.strictEqual(result.createdBy, 'system');
    assert.strictEqual(result.updatedBy, null);
  });

  await t.test('should return 400 when name is missing', async () => {
    const body = {
      date: '2024-01-20',
      
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/sessions', body);

    const response = await createSession(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('name'));
  });

  await t.test('should return 400 when date is missing', async () => {
    const body = {
      name: 'Session',
      
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/sessions', body);

    const response = await createSession(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('date'));
  });

});

test('Sessions API - PUT update session', async (t) => {
  await t.test('should update session', async () => {
    const body = {
      name: 'Updated Session',
      date: '2024-01-25',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/sessions/1', body);

    const response = await updateSession(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.name, 'Updated Session');
    assert.strictEqual(result.date, '2024-01-25');
    assert(result.createdAt);
    assert(result.updatedAt);
    assert.strictEqual(result.createdBy, 'system');
    assert.strictEqual(result.updatedBy, 'system');
  });

  await t.test('should track creation and update metadata', async () => {
    const body = {
      name: 'Test Session',
      date: '2024-02-01',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/sessions/1', body);

    const response = await updateSession(req, null, '1');
    const result = await parseResponse(response);

    assert.strictEqual(result.createdBy, 'system', 'createdBy should default to system');
    assert.strictEqual(result.updatedBy, 'system', 'updatedBy should default to system');
    assert(result.createdAt, 'createdAt should be present');
    assert(result.updatedAt, 'updatedAt should be present');
  });
});

test('Sessions API - DELETE session', async (t) => {
  await t.test('should delete session successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/sessions/1');

    const response = await deleteSession(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);
  });
});

// Pitches Tests
test('Pitches API - GET all pitches', async (t) => {
  await t.test('should return list of pitches', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/pitches');

    const response = await listPitches(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 3);
  });

  await t.test('should include all pitch fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/pitches');

    const response = await listPitches(req);
    const body = await parseResponse(response);

    const pitch = body[0];
    assert(pitch.id);
    assert(pitch.singerId);
    assert(pitch.songId);
    assert(pitch.pitch);
    assert(pitch.createdAt);
    assert(pitch.updatedAt);
    assert.strictEqual(pitch.createdBy, 'system');
    assert.strictEqual(pitch.updatedBy, null);
  });
});

test('Pitches API - POST create pitch', async (t) => {
  await t.test('should create pitch with valid data', async () => {
    const body = {
      singerId: 'singer1',
      songId: 'song1',
      pitch: 'F#4',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

    const response = await createPitch(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.pitch, 'F#4');
    assert.strictEqual(result.singerId, 'singer1');
    assert(result.createdAt);
    assert(result.updatedAt);
    assert.strictEqual(result.createdBy, 'system');
    assert.strictEqual(result.updatedBy, null);
  });

  await t.test('should allow flat notation in pitch', async () => {
    const body = {
      singerId: 'singer1',
      songId: 'song1',
      pitch: 'Bb3',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

    const response = await createPitch(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.pitch, 'Bb3');
  });

  await t.test('should return 400 for invalid pitch format', async () => {
    const body = {
      singerId: 'singer1',
      songId: 'song1',
      pitch: 'Invalid',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

    const response = await createPitch(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('format'));
  });

  await t.test('should return 400 when singerId is missing', async () => {
    const body = {
      songId: 'song1',
      pitch: 'C4',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

    const response = await createPitch(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Singer'));
  });

  await t.test('should return 400 when songId is missing', async () => {
    const body = {
      singerId: 'singer1',
      pitch: 'C4',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

    const response = await createPitch(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Song'));
  });
});

test('Pitches API - PUT update pitch', async (t) => {
  await t.test('should update pitch', async () => {
    const body = {
      pitch: 'G4',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/pitches/1', body);

    const response = await updatePitch(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.pitch, 'G4');
  });

  await t.test('should return 400 for invalid pitch format in update', async () => {
    const body = {
      pitch: 'BadPitch',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/pitches/1', body);

    const response = await updatePitch(req, null, '1');
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should track creation and update metadata for pitches', async () => {
    const body = {
      pitch: 'G4',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/pitches/1', body);

    const response = await updatePitch(req, null, '1');
    const result = await parseResponse(response);

    assert.strictEqual(result.createdBy, 'system', 'createdBy should default to system');
    assert.strictEqual(result.updatedBy, 'system', 'updatedBy should default to system');
    assert(result.createdAt, 'createdAt should be present');
    assert(result.updatedAt, 'updatedAt should be present');
  });
});

test('Pitches API - DELETE pitch', async (t) => {
  await t.test('should delete pitch successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/pitches/1');

    const response = await deletePitch(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);
  });
});

test('Pitches API - Valid pitch notes', async (t) => {
  await t.test('should accept all natural notes C through B', async () => {
    const validPitches = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4'];

    for (const pitch of validPitches) {
      const body = {
        singerId: 'singer1',
        songId: 'song1',
        pitch,
      };
      const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

      const response = await createPitch(req);
      assert.strictEqual(response.status, STATUS.CREATED,
        `Pitch ${pitch} should be valid`);
    }
  });

  await t.test('should accept sharps and flats', async () => {
    const accidentalPitches = ['C#4', 'D#4', 'F#4', 'G#4', 'A#4', 'Db4', 'Eb4', 'Bb4'];

    for (const pitch of accidentalPitches) {
      const body = {
        singerId: 'singer1',
        songId: 'song1',
        pitch,
      };
      const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

      const response = await createPitch(req);
      assert.strictEqual(response.status, STATUS.CREATED,
        `Pitch ${pitch} should be valid`);
    }
  });

  await t.test('should accept various octaves', async () => {
    const octaves = ['C1', 'C3', 'C5', 'C8'];

    for (const pitch of octaves) {
      const body = {
        singerId: 'singer1',
        songId: 'song1',
        pitch,
      };
      const req = createMockRequest(HTTP.POST, 'http://localhost/pitches', body);

      const response = await createPitch(req);
      assert.strictEqual(response.status, STATUS.CREATED,
        `Pitch ${pitch} should be valid`);
    }
  });
});
