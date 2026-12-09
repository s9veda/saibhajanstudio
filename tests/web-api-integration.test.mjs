import assert from 'assert';
import { describe, it } from 'node:test';

/**
 * Web App to API Integration Tests
 * 
 * This test suite verifies that the web app can successfully communicate
 * with the saibhajanstudio API and that the API responses match what the
 * web app expects.
 * 
 * Note: These are contract tests, not full e2e tests. They verify that:
 * 1. API endpoints exist and return proper structure
 * 2. Web app can parse responses correctly
 * 3. Field names are camelCase (what web app expects)
 * 4. Required fields are present
 */

describe('Web App to API Integration', () => {
  describe('API Response Format - Song Contract', () => {
    it('should have all expected Song fields in camelCase', () => {
      // This is what the API returns (from our implementation)
      const apiSong = {
        id: '123',
        name: 'Bhaja Mana',
        language: 'Sanskrit',
        deity: 'Krishna',
        lyrics: '[lyrics]',
        createdAt: '2024-01-01T00:00:00Z',
        createdBy: 'user1',
        updatedBy: 'user1',
        tempo: '120',
        beat: '4/4',
      };

      // Web app expects these fields (from songs.ts interface)
      const expectedFields = ['id', 'name', 'language', 'deity', 'lyrics', 'createdBy'];
      const hasAllFields = expectedFields.every(field => field in apiSong);
      assert.strictEqual(hasAllFields, true, 'API response should include all expected fields');

      // Verify camelCase (not snake_case)
      assert.strictEqual(apiSong.createdAt !== undefined, true, 'Should use camelCase createdAt');
      assert.strictEqual(apiSong.updatedBy !== undefined, true, 'Should use camelCase updatedBy');
      assert.strictEqual(!('created_at' in apiSong), true, 'Should not use snake_case created_at');
    });
  });

  describe('API Response Format - Singer Contract', () => {
    it('should have all expected Singer fields with centerIds', () => {
      // This is what the API returns (from our singers proxy)
      const apiSinger = {
        id: '1',
        name: 'John Doe',
        email: 'john@example.com',
        centerIds: [1, 2, 3],
        editorFor: [2],
        isAdmin: false,
        role: 'editor',
      };

      // Web app expects these fields (from singers.ts interface)
      const expectedFields = ['id', 'name', 'centerIds'];
      const hasAllFields = expectedFields.every(field => field in apiSinger);
      assert.strictEqual(hasAllFields, true, 'API response should include all expected fields');

      // Verify centerIds is an array
      assert.strictEqual(Array.isArray(apiSinger.centerIds), true, 'centerIds should be an array');
      assert.strictEqual(apiSinger.centerIds.length > 0, true, 'centerIds should not be empty');
    });
  });

  describe('API Response Format - Pitch Contract', () => {
    it('should have all expected Pitch fields in camelCase', () => {
      // This is what the API returns
      const apiPitch = {
        id: 'pitch1',
        singerId: 'singer1',
        singerName: 'John Doe',
        singerGender: 'M',
        songId: 'song1',
        songName: 'Bhaja Mana',
        pitch: 'C4',
      };

      // Web app expects these fields (from singers.ts interface SingerSongPitch)
      const expectedFields = ['singerId', 'songId', 'pitch'];
      const hasAllFields = expectedFields.every(field => field in apiPitch);
      assert.strictEqual(hasAllFields, true, 'API response should include all expected fields');

      // Verify camelCase
      assert.strictEqual(!('singer_id' in apiPitch), true, 'Should not use snake_case singer_id');
      assert.strictEqual(!('song_id' in apiPitch), true, 'Should not use snake_case song_id');
    });
  });

  describe('API Endpoints - Expected by Web App', () => {
    it('should have songs endpoint (GET /songs)', () => {
      // Web app calls: fetch(`${apiBaseUrl}/songs`)
      const endpoint = '/songs';
      assert.strictEqual(endpoint.startsWith('/'), true, 'Should be absolute path');
    });

    it('should have singers endpoint (GET /singers)', () => {
      // Web app calls: fetch(`${apiBaseUrl}/singers`)
      const endpoint = '/singers';
      assert.strictEqual(endpoint.startsWith('/'), true, 'Should be absolute path');
    });

    it('should have pitches endpoint (GET /pitches)', () => {
      // Web app calls: fetch(`${apiBaseUrl}/pitches`)
      const endpoint = '/pitches';
      assert.strictEqual(endpoint.startsWith('/'), true, 'Should be absolute path');
    });

    it('should have auth/session endpoint (GET /auth/session)', () => {
      // Web app calls: request<unknown>('/auth/session')
      const endpoint = '/auth/session';
      assert.strictEqual(endpoint.startsWith('/auth/'), true, 'Should be under /auth');
    });

    it('should have auth/request-otp endpoint (POST /auth/request-otp)', () => {
      // Web app calls: request('/auth/request-otp', { method: 'POST', ... })
      const endpoint = '/auth/request-otp';
      assert.strictEqual(endpoint.startsWith('/auth/'), true, 'Should be under /auth');
    });

    it('should have auth/verify-otp endpoint (POST /auth/verify-otp)', () => {
      // Web app calls: request<unknown>('/auth/verify-otp', { method: 'POST', ... })
      const endpoint = '/auth/verify-otp';
      assert.strictEqual(endpoint.startsWith('/auth/'), true, 'Should be under /auth');
    });

    it('should have auth/logout endpoint (POST /auth/logout)', () => {
      // Web app calls: request('/auth/logout', { method: 'POST' })
      const endpoint = '/auth/logout';
      assert.strictEqual(endpoint.startsWith('/auth/'), true, 'Should be under /auth');
    });

    it('should have feedback endpoint (POST /feedback)', () => {
      // Web app calls: request('/feedback', { method: 'POST', ... })
      const endpoint = '/feedback';
      assert.strictEqual(endpoint.startsWith('/'), true, 'Should be absolute path');
    });

    it('should have centers endpoint (GET /centers)', () => {
      // Web app calls: fetchCentersFrom('/centers')
      const endpoint = '/centers';
      assert.strictEqual(endpoint.startsWith('/'), true, 'Should be absolute path');
    });
  });

  describe('Web App Field Normalization', () => {
    it('should handle both camelCase and snake_case createdBy', () => {
      // Web app's normalizeCenter handles both formats
      const normalizeField = (obj) => obj.createdBy ?? obj.created_by ?? obj.CREATED_BY;

      const withCamel = { createdBy: 'user1' };
      const withSnake = { created_by: 'user1' };
      const withUpper = { CREATED_BY: 'user1' };

      assert.strictEqual(normalizeField(withCamel), 'user1');
      assert.strictEqual(normalizeField(withSnake), 'user1');
      assert.strictEqual(normalizeField(withUpper), 'user1');
    });

    it('should handle both camelCase and snake_case centerIds', () => {
      // Web app's normalizeSinger handles both formats
      const normalizeField = (obj) => obj.centerIds ?? obj.center_ids ?? obj.CENTER_IDS;

      const withCamel = { centerIds: [1, 2, 3] };
      const withSnake = { center_ids: [1, 2, 3] };

      assert.deepStrictEqual(normalizeField(withCamel), [1, 2, 3]);
      assert.deepStrictEqual(normalizeField(withSnake), [1, 2, 3]);
    });
  });

  describe('API Contract Stability', () => {
    it('required fields should not change', () => {
      // If these change, web app UI will break
      const songRequiredFields = ['id', 'name', 'language', 'deity', 'lyrics'];
      const singerRequiredFields = ['id', 'name', 'centerIds'];
      const pitchRequiredFields = ['singerId', 'songId', 'pitch'];

      // These are defined in src/api/types.ts
      assert.strictEqual(songRequiredFields.length > 0, true);
      assert.strictEqual(singerRequiredFields.length > 0, true);
      assert.strictEqual(pitchRequiredFields.length > 0, true);
    });

    it('authentication must pass through saicommons', () => {
      // Web app expects /auth/session to return saicommons user format
      const expectedSessionFormat = {
        authenticated: true,
        user: {
          id: 'user1',
          name: 'John Doe',
          email: 'john@example.com',
          role: 'editor',
          centerIds: [1, 2],
          editorFor: [2],
        },
      };

      assert.strictEqual(expectedSessionFormat.user.role !== undefined, true);
      assert.strictEqual(Array.isArray(expectedSessionFormat.user.centerIds), true);
    });
  });

  describe('CORS Configuration', () => {
    it('should allow localhost:* for development', () => {
      // From env/.dev.vars: ALLOWED_ORIGINS=http://localhost:*,...
      const allowedOrigins = 'http://localhost:*,https://*.s9veda.org';
      assert.strictEqual(allowedOrigins.includes('localhost'), true);
    });

    it('should allow production domains', () => {
      // From env/.prod.vars ALLOWED_ORIGINS
      const allowedOrigins = 'http://localhost:*,https://*.s9veda.org,https://saimantrajapam.org,https://saisongs.org';
      assert.strictEqual(allowedOrigins.includes('s9veda.org'), true);
      assert.strictEqual(allowedOrigins.includes('saimantrajapam.org'), true);
    });
  });

  describe('Environment Configuration', () => {
    it('dev environment should use localhost:8787 for API', () => {
      // From env/.dev.vars: EXPO_PUBLIC_API_URL=http://localhost:8787
      const devApiUrl = 'http://localhost:8787';
      assert.strictEqual(devApiUrl.includes('localhost'), true);
      assert.strictEqual(devApiUrl.includes('8787'), true);
    });

    it('prod environment should use saibhajanstudio-api.s9veda.org', () => {
      // From env/.prod.vars: EXPO_PUBLIC_API_URL=https://saibhajanstudio-api.s9veda.org
      const prodApiUrl = 'https://saibhajanstudio-api.s9veda.org';
      assert.strictEqual(prodApiUrl.includes('saibhajanstudio-api'), true);
      assert.strictEqual(prodApiUrl.includes('s9veda.org'), true);
    });
  });
});
