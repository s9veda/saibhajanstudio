# Saibhajan Studio - Complete API Routes

## Overview
Cloudflare Workers API with 23 endpoints across 4 resources + 7 existing resources

### Existing Routes (7 endpoints)
#### Songs
- `GET /api/songs` - List all songs
- `POST /api/songs` - Create song
- `GET /api/songs/:id` - Get song details

#### Pitches
- `GET /api/pitches` - List all pitches
- `POST /api/pitches` - Create pitch
- `GET /api/pitches/:id` - Get pitch details
- `GET /api/pitches/song/:songId` - Get pitches for a song

#### Sessions
- `GET /api/sessions` - List all sessions
- `POST /api/sessions` - Create session
- `GET /api/sessions/:id` - Get session details
- `PUT /api/sessions/:id` - Update session

#### Templates
- `GET /api/templates` - List all templates
- `POST /api/templates` - Create template
- `GET /api/templates/:id` - Get template details

### New Routes (23 endpoints)

#### Analytics (3)
- `POST /api/analytics/track` - Track visitor (IP, page, referrer)
- `GET /api/analytics/summary?days=30` - Get analytics summary
- `GET /api/analytics/locations?days=30` - Get visitor location data

#### Feedback (4)
- `POST /api/feedback` - Submit feedback (bug/feature/improvement/question/other)
- `GET /api/feedback?status=new&category=bug&limit=100&offset=0` - List feedback (filtered/paginated)
- `PATCH /api/feedback/:id` - Update feedback status and admin notes
- `DELETE /api/feedback/:id` - Delete feedback

#### Singers (5)
- `GET /api/singers` - List all singers
- `POST /api/singers` - Create new singer
- `GET /api/singers/:id` - Get singer details
- `PUT /api/singers/:id` - Update singer
- `DELETE /api/singers/:id` - Delete singer (checks for pitch associations)

#### Import Mappings (8)
- `GET /api/import-mappings/songs` - List song mappings
- `POST /api/import-mappings/songs` - Create song mapping
- `GET /api/import-mappings/songs/:id` - Get song mapping by CSV name
- `DELETE /api/import-mappings/songs/:id` - Delete song mapping
- `GET /api/import-mappings/pitches` - List pitch mappings
- `POST /api/import-mappings/pitches` - Create pitch mapping
- `GET /api/import-mappings/pitches/:id` - Get pitch mapping by format
- `DELETE /api/import-mappings/pitches/:id` - Delete pitch mapping

## Implementation Details

### Files
- `src/api/routes/analytics.ts` - Analytics endpoints
- `src/api/routes/feedback.ts` - Feedback management
- `src/api/routes/singers.ts` - Singer CRUD operations
- `src/api/routes/importMappings.ts` - CSV mapping management
- `src/api/index.ts` - Main router with all 23 endpoints registered
- `src/api/http.ts` - HTTP utilities (createJsonResponse, createErrorResponse)

### Database
All endpoints use Turso SQLite database via `src/api/turso.ts`

### Key Features
- Full CRUD operations on all resources
- Parameterized queries to prevent SQL injection
- Proper HTTP status codes (200, 201, 204, 400, 404, 409, 500)
- Error handling and validation
- Pagination support for list endpoints
- IP tracking and referrer capture for analytics
- Duplicate checking for singers and songs

## Deployment
Deploy to Cloudflare Workers with:
```bash
cd src/api
npm install
npm run build
npm run deploy
```

Configuration via `wrangler.jsonc` with Turso database bindings.
