# Saibhajan Studio API

Cloudflare Workers API for Saibhajan Studio built with TypeScript and Turso SQLite.

## Setup

### Prerequisites

- Node.js 18+
- Wrangler CLI (`npm install -g wrangler`)
- Turso database credentials

### Environment Variables

Create a `.env.local` file in the `src/api` directory:

```
TURSO_DATABASE_URL=libsql://your-database-your-org.turso.io
TURSO_AUTH_TOKEN=your-turso-auth-token
```

Or set them in `wrangler.jsonc`:

```jsonc
{
  "env": {
    "production": {
      "vars": {
        "TURSO_DATABASE_URL": "libsql://...",
        "TURSO_AUTH_TOKEN": "..."
      }
    }
  }
}
```

### Installation

```bash
cd src/api
npm install
```

### Development

```bash
npm run dev
```

This starts a local development server at `http://localhost:8787`.

### Deployment

```bash
npm run deploy
```

## API Endpoints

### Songs

- `GET /api/songs` - Get all songs
- `GET /api/songs/:id` - Get a specific song
- `POST /api/songs` - Create a new song

### Pitches

- `GET /api/pitches` - Get all pitch mappings
- `GET /api/pitches/:id` - Get a specific pitch
- `GET /api/pitches/song/:songId` - Get pitches for a song
- `POST /api/pitches` - Create a new pitch mapping

### Sessions

- `GET /api/sessions` - Get all sessions with items
- `GET /api/sessions/:id` - Get a specific session with items
- `POST /api/sessions` - Create a new session
- `PUT /api/sessions/:id` - Update a session

### Templates

- `GET /api/templates` - Get all presentation templates
- `GET /api/templates/:id` - Get a specific template
- `POST /api/templates` - Create a new template

## Project Structure

```
src/api/
├── index.ts              # Main entry point and routing
├── env.ts                # Environment types
├── http.ts               # HTTP utilities
├── turso.ts              # Turso database client
├── types.ts              # TypeScript interfaces
├── routes/
│   ├── songs.ts          # Song endpoints
│   ├── pitches.ts        # Pitch endpoints
│   ├── sessions.ts       # Session endpoints
│   └── templates.ts      # Template endpoints
├── package.json          # Dependencies
├── tsconfig.json         # TypeScript config
└── wrangler.jsonc        # Wrangler config
```

## Testing

Test the API locally:

```bash
# Get all songs
curl http://localhost:8787/api/songs

# Get a specific song
curl http://localhost:8787/api/songs/{id}

# Create a song
curl -X POST http://localhost:8787/api/songs \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Song","deity":"Krishna","language":"Sanskrit"}'
```
