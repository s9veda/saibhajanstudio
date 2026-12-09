/**
 * Test helpers for API testing
 * Provides mocking utilities and test utilities
 */

export class MockTursoClient {
  constructor() {
    this.data = new Map();
    this.executeCallCount = 0;
  }

  /**
   * Mock execute method that tracks calls and returns simulated results
   */
  async execute(query) {
    this.executeCallCount++;
    
    // For testing, return empty rows by default
    // Individual tests can override this behavior
    return {
      rows: [],
      columns: [],
      columnTypes: [],
      rowsAffected: 0,
      lastInsertRowid: undefined,
    };
  }

  /**
   * Reset mock state for clean tests
   */
  reset() {
    this.data.clear();
    this.executeCallCount = 0;
  }

  /**
   * Set up response for next execute call
   */
  setNextResponse(rows) {
    this.nextResponse = rows;
  }

  /**
   * Set up responses for multiple calls
   */
  setResponses(responses) {
    this.responses = responses;
    this.responseIndex = 0;
  }
}

/**
 * Create a mock environment for API handlers
 */
export function createMockEnv() {
  return {
    TURSO_DATABASE_URL: 'libsql://mock.turso.io',
    TURSO_AUTH_TOKEN: 'mock-token-12345',
  };
}

/**
 * Create a mock request
 */
export function createMockRequest(method = 'GET', url = 'http://localhost/', body = null) {
  return {
    method,
    url,
    body,
    json: async () => body || {},
    text: async () => body ? JSON.stringify(body) : '',
    headers: new Map([['content-type', 'application/json']]),
  };
}

/**
 * Parse response body
 */
export async function parseResponse(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Assert response status and body
 */
export async function assertResponse(response, expectedStatus, expectedBody = null) {
  if (response.status !== expectedStatus) {
    throw new Error(
      `Expected status ${expectedStatus}, got ${response.status}`
    );
  }

  if (expectedBody !== null) {
    const body = await parseResponse(response);
    if (JSON.stringify(body) !== JSON.stringify(expectedBody)) {
      throw new Error(
        `Expected body ${JSON.stringify(expectedBody)}, got ${JSON.stringify(body)}`
      );
    }
  }
}

/**
 * Create a simple response object
 */
export function createResponse(status, body, headers = {}) {
  const responseBody = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    status,
    headers: new Map(Object.entries(headers)),
    text: async () => responseBody,
    json: async () => typeof body === 'string' ? JSON.parse(body) : body,
  };
}

/**
 * Mock crypto.randomUUID for testing
 */
export function mockUUID() {
  let callCount = 0;
  return () => `uuid-${++callCount}`;
}

/**
 * Mock Date.now() for testing
 */
export function mockDate() {
  const baseTime = new Date('2024-01-01T00:00:00Z');
  return {
    now: () => baseTime.getTime(),
    toISOString: () => baseTime.toISOString(),
  };
}

/**
 * Utilities for database query matching
 */
export class QueryMatcher {
  constructor() {
    this.queries = [];
  }

  /**
   * Track a query
   */
  trackQuery(sql, params) {
    this.queries.push({ sql, params });
  }

  /**
   * Find a query by SQL pattern
   */
  findQuery(sqlPattern) {
    return this.queries.find(q => q.sql.includes(sqlPattern));
  }

  /**
   * Assert a query was executed
   */
  assertQueryExecuted(sqlPattern, times = null) {
    const matches = this.queries.filter(q => q.sql.includes(sqlPattern)).length;
    if (times !== null && matches !== times) {
      throw new Error(
        `Expected query matching "${sqlPattern}" to be executed ${times} times, but was ${matches}`
      );
    }
    if (times === null && matches === 0) {
      throw new Error(`Expected query matching "${sqlPattern}" to be executed, but was not`);
    }
  }

  reset() {
    this.queries = [];
  }
}

/**
 * HTTP methods for readability
 */
export const HTTP = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
};

/**
 * Common HTTP status codes
 */
export const STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_ERROR: 500,
};
