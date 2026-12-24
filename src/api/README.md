# Saibhajan Studio API

Cloudflare Worker API for Sai Bhajan Studio. It uses TypeScript, Turso (SQLite) over Hrana v2 HTTP, Cloudflare R2 for media, and proxies singer data to Sai Commons.

## Setup

### Prerequisites

- Node.js 18+
- Wrangler (`npx wrangler` or the local dev dependency in `src/api`)
- Turso database credentials
- R2 bucket `saibhajanstudio-media` (binding `saibhajanstudio_media`)
- Sai Commons API key/URL for singer routes

### Environment

Local development reads env files from the repo root: `env/.dev.vars` and optional `env/.dev.vars.api` via `scripts/launch-api.sh` (`npm run api:dev` from the root). Production deployment uses `env/.prod.vars` and optional `env/.prod.vars.api` via `bash scripts/deploy-api.sh`, which passes these variables as secrets.

- `TURSO_DATABASE_URL` (required) - `libsql://`, `wss://`, `ws://`, or `https://` URL; converted to an HTTP base URL.
- `TURSO_AUTH_TOKEN` - Bearer token for Turso.
- `MEDIA_PUBLIC_BASE_URL` - Optional base URL used for uploaded/listed media URLs; defaults to the request origin.
- `SAICOMMONS_API_URL` - Sai Commons API base URL (falls back to `EXPO_PUBLIC_SAICOMMONS_API_URL`, then `https://saicommons-api.s9veda.org`).
- `SAICOMMONS_API_KEY`, `SAICOMMONS_ADMIN_KEY` - Keys for Sai Commons calls; incoming `Authorization`/`x-api-key` headers are forwarded when present.
- `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY` - Fallback names read by the singer proxy.
- `ALLOWED_ORIGINS` - Forwarded by `scripts/deploy-api.sh` but not currently read by `http.ts` (CORS reflects the request `Origin`).

Do not put these in `src/api/.env.local`; the repo uses root `env/` files. R2 binding and compatibility date are in `wrangler.jsonc`; R2 CORS rules are in `r2-cors.json`.

See `env/.env.vars.example` and `env/README.md`.

### Install and run

```bash
# From repo root (recommended; loads env/.dev.vars and optional env/.dev.vars.api)
npm run api:dev          # http://localhost:8787

# Or inside src/api
npm install
npm run dev
npm run typecheck
```

### Deploy

```bash
# From repo root; injects secrets from env/.prod.vars (+ .api)
bash scripts/deploy-api.sh
```

`npm run api:deploy` runs `wrangler deploy` without injecting secrets. `npm run api:build` runs `wrangler build`.

## Routing

`index.ts` strips an optional `/api` prefix and trailing slash, then matches exact routes and parameterized routes (`/songs/:id`, `/pitches/song/:songId`, `/sessions/:id/items`, `/templates/:id/set-default`, `/templates/:id/duplicate`, `/singers/:id`, multi-segment `/media/:key`, `/pptx-media/:key`). Responses are JSON with camelCase keys.

All responses include CORS headers (request `Origin` reflected with credentials, default headers plus requested headers, exposed range/ETag headers). GET responses for `songs`, `templates`, `pitches`, `sessions`, and `singers` get strong SHA-1 ETags and `304 Not Modified` support on matching `If-None-Match`:

- `songs`, `templates`: `Cache-Control: public, max-age=0, must-revalidate`
- `pitches`, `sessions`, `singers`: `Cache-Control: private, no-cache`
- `GET /media` (list): `private, max-age=0, must-revalidate`

## Endpoints

### Songs (`routes/songs.ts`)

- `GET /songs` - List songs ordered by name.
- `GET /songs/:id` - Get one song.
- `POST /songs` - Create a song. Required: `name`, `language`, `deity`, `lyrics`. Accepts `raaga`/`raga`, `referenceGentsPitch`/`refGents`, `referenceLadiesPitch`/`refLadies`, plus optional metadata (`meaning`, `tempo`, `beat`, `level`, `songTags`, `audioLink`, `videoLink`, `goldenVoice`, `externalSourceUrl`).
- `PUT /songs/:id` - Update provided fields.
- `DELETE /songs/:id` - Delete a song.
- `POST /songs/merge` - Merge `duplicateSongId` into `targetSongId` (accepts snake_case aliases). Moves non-conflicting pitches and session items, deletes duplicate pitches, deletes the duplicate song in one transaction.
- `POST /songs/extract-pitches` - Fetch an external song page (`url`, http/https) and extract reference gents/ladies pitches.

### Pitches (`routes/pitches.ts`)

- `GET /pitches` - List all pitch assignments with `songName`.
- `GET /pitches/:id` - Get one pitch.
- `GET /pitches/song/:songId` - List pitches for a song.
- `POST /pitches` - Create or upsert the pitch for a song+singer pair. Requires `songId` (or `song_id`), `singerId` (or `singer_id`), `pitch`. Idempotent: returns `created`/`updated`/`skipped` flags.
- `PUT /pitches/:id` - Update `pitch`.
- `DELETE /pitches/:id` - Delete a pitch.

`isValidPitch` accepts scientific notation (`C4`, `Bb3`), scale notation (`C`, `C#`, `C major`, `Am`, `Bb minor`), and numeric kattai notation (`1`, `1.5`, `2M`, `4m`, `1 Madhyam`, `4.5 Madhyam`, `5 Pancham`, `5 Pancham/A`).

### Sessions (`routes/sessions.ts`)

- `GET /sessions` - List sessions with items (batches all item queries).
- `GET /sessions/:id` - Get one session with ordered items.
- `POST /sessions` - Create a session. Requires `name`; optional `description`, `centerIds`, `templateId`.
- `PUT /sessions/:id` - Update `name`, `description`, `centerIds`, `templateId`, or `updatedBy`.
- `DELETE /sessions/:id` - Delete the session and its items.
- `PUT /sessions/:id/items` - Replace ordered items (`items: [{ songId, singerId?, pitch? }]`).

Session rows expose `centerIds` (normalized number array) and `templateId` (string or null). Missing `center_ids`/`template_id` columns are added lazily on first use.

### Templates (`routes/templates.ts`)

- `GET /templates` - List templates ordered by name. Each row exposes `layout` (from `template_json`) and normalized `centerIds`.
- `GET /templates/:id` - Get one template.
- `POST /templates` - Create a template. Requires `name` and `layout`; optional `description`, `isDefault`, `centerIds`. Duplicate names return 409.
- `PUT /templates/:id` - Update template fields; setting `isDefault` clears the flag on other templates.
- `DELETE /templates/:id` - Delete a template and clean up unreferenced R2 media for it.
- `POST /templates/:id/set-default` - Set the default template (optional JSON body `{ updatedBy }`).
- `POST /templates/:id/duplicate` - Duplicate a template with a new `name` (required), optional `description`, `centerIds`, `createdBy`.

Missing `center_ids` column is added lazily; `centerIds` falls back to `centerIds` inside the layout JSON.

### Singers (`routes/singers.ts`)

Proxy over Sai Commons `/v1/admin/users`, mapping `associated_centers` to `centerIds`. When Sai Commons rejects the caller's token with 401/403 (viewers), `GET /singers` and `GET /singers/:id` fall back to Sai Commons `/v1/directory/users`, which returns approved users in the caller's centers without email.

- `GET /singers` - List singers. Forwards `Authorization` and/or `x-api-key`.
- `GET /singers/:id` - Get one singer (404 if not found).
- `POST /singers` - Create a singer. Requires `name` and at least one `centerIds`; optional `email`, `gender` (`Male|Female|Boy|Girl|Other`).
- `PUT /singers/:id` - Update provided fields; preserves existing `is_admin` and `editor_for`.
- `DELETE /singers/:id` - Delete a singer. Returns 400 while the singer has pitch rows in `song_singer_pitches`.
- `POST /singers/merge` - Merge 1–50 source singers into a target (`targetSingerId`, `singerIdsToMerge`, snake_case aliases accepted). Verifies Turso reachability, calls Sai Commons `/v1/admin/users/merge`, then transfers/deletes duplicate pitches and updates session items in a transaction.

### Media (`routes/media.ts`)

R2 binding: `saibhajanstudio_media` (bucket `saibhajanstudio-media`). Missing binding returns 503.

- `POST /upload-media` - Multipart upload with `file` and optional `folder`/`destinationPath`. Accepts image/audio/video MIME types or known extensions, max 50 MB. Stores under `<folder>/<timestamp>-<8-char-id>-<filename>` with immutable cache headers and returns `{ url, path, key, filename, size, mimeType }`.
- `GET /media` - List objects with optional `prefix`, `cursor`, `limit` (max 1000). Returns `{ objects, truncated, cursor, totalSize }`.
- `GET /media/:key` - Serve media with ETag/304, range requests (206/416), edge cache, and `Cache-Control: public, max-age=31536000, immutable` by default.
- `HEAD /media/:key` - Same headers without body.
- `DELETE /media/:key` - Delete an object.
- `GET/HEAD /pptx-media/:key` - Serve legacy `pptx-media/<key>` objects from R2.
- `GET /offline/proxy-media?url=` - Proxy external HTTP(S) media up to 50 MB for web offline caching. Blocks private/loopback hostnames and non-media types; returns `Cache-Control: public, max-age=86400`.

## Database

Use `database/schema.sql` to create a fresh Turso/SQLite database. Tables: `songs`, `song_singer_pitches`, `song_sessions`, `song_session_items`, `presentation_templates`. Users, centers, and auth live in Sai Commons. `created_by`, `updated_by`, and `singer_id` hold Sai Commons user IDs.

## Project Structure

```
src/api/
├── index.ts          # Routing, CORS, cache headers
├── env.ts            # Worker Env and R2/ExecutionContext types
├── http.ts           # JSON, case conversion, ETag, CORS helpers
├── turso.ts          # Hrana v2 HTTP query/transaction client
├── types.ts          # Domain interfaces
├── routes/
│   ├── songs.ts
│   ├── pitches.ts
│   ├── sessions.ts
│   ├── templates.ts
│   ├── singers.ts
│   └── media.ts
├── r2-cors.json
├── package.json
├── tsconfig.json
└── wrangler.jsonc
```

## Testing

Run `npm test` from the repo root. Contract tests in `tests/api.route-contracts.test.mjs`, `tests/api.cache-contracts.test.mjs`, and `tests/api.turso.test.mjs` exercise route handlers with a fake env/query layer; they do not call live services.

Local smoke tests:

```bash
curl http://localhost:8787/songs
curl http://localhost:8787/songs/{id}
curl -X POST http://localhost:8787/songs \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Bhajan","deity":"Krishna","language":"Sanskrit","lyrics":"..."}'
```
