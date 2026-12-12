# Architecture

```
Browser / iOS / Android ──► Expo app (src/, screens in src/web/app)
   web: Cloudflare Worker "saibhajanstudio-web" (src/web/wrangler.jsonc, SSR via expo-server)
   ├─► Sai Commons API ─► Sai Commons Turso, Brevo (OTP auth, SSO, centers, users/singers)
   └─► Bhajan Studio API Worker ("saibhajanstudio-api", src/api/wrangler.jsonc)
          └─► Bhajan Studio Turso (songs, pitches, sessions, templates, analytics, feedback, import mappings)
```

Native projects are generated into `src/ios` and `src/android` via Expo Continuous Native Generation (`npx expo prebuild` from `src/`). Cross-app single sign-on integrates with Sai Commons on web, iOS Keychain (`org.s9veda.shared`), and Android ContentProvider.

## App (`src/web`)
- `app/` Expo Router: `_layout.tsx` (theme, auth, live session, songs providers, keyboard/alert/share hosts), `(tabs)/` (`index` Songs, `singers`, `pitches`, `live`, `presentation`), `song/[id].tsx`, `singers/[id].tsx`, `presentation/[id].tsx`, `centers.tsx`, `templates.tsx`, `saved.tsx`, and `import-live.tsx`.
- `contexts/` `AuthContext` (Sai Commons session + SSO sync), `SongsContext`, and `LiveSessionContext`.
- `components/` shared UI including `ProfileDrawer` (wrapping `@saicommons/drawer`), song/singer/pitch editors, live session controls, and the interactive presentation template editor (`InteractiveTemplateCanvas`, `TemplateEditorModal`, `TemplateSlideSidebar`, `TemplateSlidePreview`, `TemplateSongPickerModal`).
- `lib/` API clients (`songs.ts`, `singers.ts`, `saicommons.ts`), read-through cache with stale-while-revalidate and ETag/304 conditional requests (`cache.ts`, `cacheCore.ts`), slide/HTML rendering & keyboard/audio helpers (`presentation.ts`, `presentationHtml.ts`, `slideAudio.ts`, `webKeyboard.ts`), pitch formatting, A–Z indexing, and cross-platform sharing.

## API (`src/api`)
Cloudflare Worker (`src/api/index.ts`) backed by Turso (`turso.ts`) and conditional ETag/304 cache headers (`http.ts`):
- `routes/songs.ts`: `/songs`, `/songs/:id`
- `routes/singers.ts`: `/singers`, `/singers/:id` (proxied adapter over Sai Commons `/v1/admin/users` mapping `associated_centers` to `centerIds`)
- `routes/pitches.ts`: `/pitches`, `/pitches/:id`, `/pitches/song/:songId`
- `routes/sessions.ts`: `/sessions`, `/sessions/:id` (batched session item queries)
- `routes/templates.ts`: `/templates`, `/templates/:id`, `/templates/:id/set-default`, `/templates/:id/duplicate`
- `routes/importMappings.ts`, `routes/feedback.ts`, `routes/analytics.ts`
- Database schema in `database/schema.sql`: `songs`, `song_singer_pitches`, `song_sessions`, `song_session_items`, `presentation_templates`, `visitor_analytics`, `feedback`, `csv_song_mappings`, `csv_pitch_mappings`, `deleted_entities`.

## Web on Cloudflare
`expo export -p web --clear` from `src/` → `src/dist/client` (static assets) + `src/dist/server` (SSR render, routes manifest).
`src/cloudflare/server.mjs` wires `createRequestHandler({ build: './server' })`; `src/web/wrangler.jsonc` deploys to `saibhajanstudio.s9veda.org/*`.
