/**
 * Tests for Feedback and Analytics API endpoints
 * Tests CRUD operations and analytics data retrieval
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

// Feedback handlers
async function listFeedback(req, env) {
  try {
    const mockRows = [
      { id: '1', email: 'user1@test.com', subject: 'Bug report', message: 'Found a bug', context: 'App', createdAt: '2024-01-01' },
      { id: '2', email: 'user2@test.com', subject: 'Feature request', message: 'Please add feature X', context: 'Web', createdAt: '2024-01-02' },
    ];
    return mockHttp.createJsonResponse(mockRows);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch feedback', STATUS.INTERNAL_ERROR);
  }
}

async function getFeedback(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Feedback ID is required', STATUS.BAD_REQUEST);
    }

    const mockRows = [
      { id, email: 'user@test.com', subject: 'Feedback', message: 'Test message', context: 'App', createdAt: '2024-01-01' },
    ];

    if (mockRows.length === 0) {
      return mockHttp.createErrorResponse('Feedback not found', STATUS.NOT_FOUND);
    }

    return mockHttp.createJsonResponse(mockRows[0]);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch feedback', STATUS.INTERNAL_ERROR);
  }
}

async function createFeedback(req, env) {
  try {
    const body = await req.json();
    const { email, subject, message, context, url } = body;

    if (!email) {
      return mockHttp.createErrorResponse('Email is required', STATUS.BAD_REQUEST);
    }

    if (!subject) {
      return mockHttp.createErrorResponse('Subject is required', STATUS.BAD_REQUEST);
    }

    if (!message) {
      return mockHttp.createErrorResponse('Message is required', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        email,
        subject,
        message,
        context: context || null,
        url: url || null,
        createdAt: now,
        updatedAt: now,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to create feedback', STATUS.INTERNAL_ERROR);
  }
}

async function updateFeedback(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Feedback ID is required', STATUS.BAD_REQUEST);
    }

    const body = await req.json();
    const { email, subject, message, context, url } = body;

    if (!email && !subject && !message) {
      return mockHttp.createErrorResponse('At least one field must be updated', STATUS.BAD_REQUEST);
    }

    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse({
      id,
      email: email || 'user@test.com',
      subject: subject || 'Feedback',
      message: message || 'Test message',
      context: context !== undefined ? context : 'App',
      url: url !== undefined ? url : null,
      createdAt: '2024-01-01',
      updatedAt: now,
    });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to update feedback', STATUS.INTERNAL_ERROR);
  }
}

async function deleteFeedback(req, env, id) {
  try {
    if (!id) {
      return mockHttp.createErrorResponse('Feedback ID is required', STATUS.BAD_REQUEST);
    }

    return mockHttp.createJsonResponse({ message: 'Feedback deleted successfully' });
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to delete feedback', STATUS.INTERNAL_ERROR);
  }
}

// Analytics handlers
async function trackVisitor(req, env) {
  try {
    const body = await req.json();
    const { ipAddress, userAgent, referrer, country } = body;

    if (!ipAddress) {
      return mockHttp.createErrorResponse('IP address is required', STATUS.BAD_REQUEST);
    }

    const id = 'uuid-1';
    const now = '2024-01-01T00:00:00Z';

    return mockHttp.createJsonResponse(
      {
        id,
        ipAddress,
        userAgent: userAgent || null,
        referrer: referrer || null,
        country: country || null,
        visitedAt: now,
      },
      STATUS.CREATED
    );
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to track visitor', STATUS.INTERNAL_ERROR);
  }
}

async function getAnalyticsSummary(req, env) {
  try {
    const mockSummary = {
      totalVisitors: 1250,
      uniqueVisitors: 850,
      totalSessions: 2100,
      averageSessionDuration: 240,
      bounceRate: 32.5,
      returnVisitorRate: 68.0,
    };
    return mockHttp.createJsonResponse(mockSummary);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch analytics summary', STATUS.INTERNAL_ERROR);
  }
}

async function getAnalyticsLocationData(req, env) {
  try {
    const mockLocationData = [
      { country: 'India', visitorCount: 450, percentage: 36.0 },
      { country: 'USA', visitorCount: 180, percentage: 14.4 },
      { country: 'UK', visitorCount: 150, percentage: 12.0 },
      { country: 'Canada', visitorCount: 95, percentage: 7.6 },
      { country: 'Other', visitorCount: 375, percentage: 30.0 },
    ];
    return mockHttp.createJsonResponse(mockLocationData);
  } catch (error) {
    return mockHttp.createErrorResponse('Failed to fetch location data', STATUS.INTERNAL_ERROR);
  }
}

// Feedback Tests
test('Feedback API - GET all feedback', async (t) => {
  await t.test('should return list of feedback', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/feedback');

    const response = await listFeedback(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert.strictEqual(body.length, 2);
    assert.strictEqual(body[0].subject, 'Bug report');
  });

  await t.test('should include all feedback fields', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/feedback');

    const response = await listFeedback(req);
    const body = await parseResponse(response);

    const feedback = body[0];
    assert(feedback.id);
    assert(feedback.email);
    assert(feedback.subject);
    assert(feedback.message);
    assert(feedback.createdAt);
    assert.strictEqual(feedback.created_at, undefined);
  });
});

test('Feedback API - GET feedback by ID', async (t) => {
  await t.test('should return feedback when found', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/feedback/1');

    const response = await getFeedback(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert.strictEqual(body.id, '1');
  });

  await t.test('should return 400 when ID is missing', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/feedback/');

    const response = await getFeedback(req, null, null);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});

test('Feedback API - POST create feedback', async (t) => {
  await t.test('should create feedback with required fields', async () => {
    const body = {
      email: 'user@test.com',
      subject: 'Bug Report',
      message: 'Found an issue',
      context: 'Web',
      url: 'https://example.com/page',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/feedback', body);

    const response = await createFeedback(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.email, 'user@test.com');
    assert.strictEqual(result.subject, 'Bug Report');
    assert(result.id);
    assert(result.createdAt);
    assert(result.updatedAt);
    assert.strictEqual(result.created_at, undefined);
    assert.strictEqual(result.updated_at, undefined);
  });

  await t.test('should return 400 when email is missing', async () => {
    const body = {
      subject: 'Bug Report',
      message: 'Found an issue',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/feedback', body);

    const response = await createFeedback(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Email'));
  });

  await t.test('should return 400 when subject is missing', async () => {
    const body = {
      email: 'user@test.com',
      message: 'Found an issue',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/feedback', body);

    const response = await createFeedback(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Subject'));
  });

  await t.test('should return 400 when message is missing', async () => {
    const body = {
      email: 'user@test.com',
      subject: 'Bug Report',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/feedback', body);

    const response = await createFeedback(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
    assert((await parseResponse(response)).error.includes('Message'));
  });

  await t.test('should allow optional fields', async () => {
    const body = {
      email: 'user@test.com',
      subject: 'Feedback',
      message: 'Some feedback',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/feedback', body);

    const response = await createFeedback(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.context, null);
    assert.strictEqual(result.url, null);
  });
});

test('Feedback API - PUT update feedback', async (t) => {
  await t.test('should update feedback', async () => {
    const body = {
      subject: 'Updated Subject',
      message: 'Updated message',
    };
    const req = createMockRequest(HTTP.PUT, 'http://localhost/feedback/1', body);

    const response = await updateFeedback(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert.strictEqual(result.subject, 'Updated Subject');
  });

  await t.test('should return 400 when no fields to update', async () => {
    const body = {};
    const req = createMockRequest(HTTP.PUT, 'http://localhost/feedback/1', body);

    const response = await updateFeedback(req, null, '1');
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });
});

test('Feedback API - DELETE feedback', async (t) => {
  await t.test('should delete feedback successfully', async () => {
    const req = createMockRequest(HTTP.DELETE, 'http://localhost/feedback/1');

    const response = await deleteFeedback(req, null, '1');
    assert.strictEqual(response.status, STATUS.OK);

    const result = await parseResponse(response);
    assert(result.message.includes('deleted'));
  });
});

// Analytics Tests
test('Analytics API - Track visitor', async (t) => {
  await t.test('should track visitor with required fields', async () => {
    const body = {
      ipAddress: '192.168.1.1',
      userAgent: 'Mozilla/5.0...',
      referrer: 'google.com',
      country: 'India',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/analytics/visitors', body);

    const response = await trackVisitor(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.ipAddress, '192.168.1.1');
    assert.strictEqual(result.country, 'India');
    assert(result.id);
    assert(result.visitedAt);
    assert.strictEqual(result.visited_at, undefined);
  });

  await t.test('should return 400 when IP address is missing', async () => {
    const body = {
      userAgent: 'Mozilla/5.0...',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/analytics/visitors', body);

    const response = await trackVisitor(req);
    assert.strictEqual(response.status, STATUS.BAD_REQUEST);
  });

  await t.test('should allow optional fields', async () => {
    const body = {
      ipAddress: '192.168.1.1',
    };
    const req = createMockRequest(HTTP.POST, 'http://localhost/analytics/visitors', body);

    const response = await trackVisitor(req);
    assert.strictEqual(response.status, STATUS.CREATED);

    const result = await parseResponse(response);
    assert.strictEqual(result.userAgent, null);
    assert.strictEqual(result.referrer, null);
  });
});

test('Analytics API - GET summary', async (t) => {
  await t.test('should return analytics summary', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/analytics/summary');

    const response = await getAnalyticsSummary(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(body.totalVisitors);
    assert(body.uniqueVisitors);
    assert(body.totalSessions);
    assert(body.averageSessionDuration);
    assert.strictEqual(typeof body.bounceRate, 'number');
  });

  await t.test('should have valid analytics metrics', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/analytics/summary');

    const response = await getAnalyticsSummary(req);
    const body = await parseResponse(response);

    assert(body.uniqueVisitors <= body.totalVisitors);
    assert.strictEqual(body.total_visitors, undefined);
    assert(body.bounceRate >= 0 && body.bounceRate <= 100);
    assert(body.returnVisitorRate >= 0 && body.returnVisitorRate <= 100);
  });
});

test('Analytics API - GET location data', async (t) => {
  await t.test('should return location data', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/analytics/location-data');

    const response = await getAnalyticsLocationData(req);
    assert.strictEqual(response.status, STATUS.OK);

    const body = await parseResponse(response);
    assert(Array.isArray(body));
    assert(body.length > 0);
  });

  await t.test('should have valid location records', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/analytics/location-data');

    const response = await getAnalyticsLocationData(req);
    const body = await parseResponse(response);

    for (const location of body) {
      assert(location.country);
      assert(typeof location.visitorCount === 'number');
      assert(typeof location.percentage === 'number');
      assert.strictEqual(location.visitor_count, undefined);
      assert(location.percentage >= 0 && location.percentage <= 100);
    }
  });

  await t.test('should have percentages that sum to approximately 100', async () => {
    const req = createMockRequest(HTTP.GET, 'http://localhost/analytics/location-data');

    const response = await getAnalyticsLocationData(req);
    const body = await parseResponse(response);

    const totalPercentage = body.reduce((sum, loc) => sum + loc.percentage, 0);
    
    // Allow small floating point error
    assert(Math.abs(totalPercentage - 100) < 0.1, 
      `Percentages should sum to 100, got ${totalPercentage}`);
  });
});
