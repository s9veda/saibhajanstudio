# Architecture

```
Browser / iOS / Android
  └─► Expo app (src/web, router root web/app)
        ├─► Cloudflare Worker API "saibhajanstudio-api" (src/api)
        │     ├─► Turso (songs, song_singer_pitches, song_sessions,
        │     │           song_session_items, presentation_templates)
        │     ├─► Cloudflare R2 bucket "saibhajanstudio-media"
        │     └─► Sai Commons API (/v1/admin/users for singers/centers proxy, /v1/directory/users for viewer singer lists)
        └─► Sai Commons API (auth/OTP, SSO, centers, users, shared profile drawer)
```

Web is served as static assets from `src/dist` by Worker `saibhajanstudio-web` (`src/web/cloudflare.config.ts`) at `saibhajanstudio.s9veda.org/*` with SPA fallback. The API Worker is configured in `src/api/cloudflare.config.ts` as `saibhajanstudio-api` with R2 binding `saibhajanstudio_media` (bucket `saibhajanstudio-media`). Native projects are generated into `src/ios` and `src/android` by Expo CNG; there is no hand-written native code.

## App (`src/web`)

The app runs on Android, iOS, and Web through React Native Web and Expo Router.

- `app/_layout.tsx` wraps providers in this order: `SafeAreaProvider` → `LocaleProvider` → `AuthProvider` → `LiveSessionProvider` → `SongsProvider`, plus `AppHeader`, `Stack`, `ShareFeedbackHost`, `AlertDialogHost`, and `WebTooltipHost`. It registers the web service worker on web production builds.
- Routes:
  - `(tabs)/index` - Songs library (search/filter/sort, A–Z rail, favorites toggle, add/edit/delete for editor/admin)
  - `(tabs)/pitches` - Pitch catalog (signed-in only; My/center/all scopes, grouping, presentation launch)
  - `(tabs)/live` - Current live queue (reorder, remove, share, clear, load/save file, save to presentations, present)
  - `(tabs)/presentation` - Saved presentation sessions (present, offline download, load to live, share `/s/:id`, PPTX export, edit/delete)
  - `(tabs)/templates` - Presentation templates (editor/admin only; create/edit/duplicate/default/delete, preview, PPTX import/export)
  - `song/[id]` - Bhajan detail/lyrics; `presentation/[id]` - slideshow for a saved session, `live`, or shared `/s/:id`; `saved` - favorite bhajans; `import-live` - open shared live queue from query
  - `admin-import-songs`, `admin-dedupe-songs`, `admin-import-pitches` - admin tools linked from the profile drawer
  - `+native-intent.ts` maps `https://saibhajanstudio.s9veda.org/s/<id>` to `/presentation/<id>`
- `contexts/`:
  - `AuthContext` restores the Sai Commons session (`loadToken`/`getSession`/`logout` from `@saicommons/drawer`), syncs SSO changes, sets the user cache scope, and clears user-scoped cache on sign-out.
  - `SongsContext` loads the song catalog and saved favorite IDs (persisted at `sai-bhajans:saved-song-ids`).
  - `LiveSessionContext` stores the live queue (persisted at `sai-bhajans:live-session`), with add/remove/move/replace/clear actions and dedupe by `songId|singerId`.
- `components/`: header, profile drawer wrapper, dialogs (`BottomSheetModal`, `AlertDialogHost`, `ShareFeedbackHost`, `WebTooltipHost`), song/pitch/filter editors and comparison views, center badges, progress bar, slider/audio/video players, `SongLibrary`, and the template editor (`InteractiveTemplateCanvas`, `TemplateEditorModal`, `TemplateSlideSidebar`, `TemplateSlidePreview`, `TemplatePreviewModal`, `TemplateSongPickerModal`, `TemplateCenterPicker`, `TemplatePropertiesControls`, and `components/templateEditor/*`).
- `lib/`:
  - API/data: `songs.ts`, `singers.ts`, `presentation.ts`, `saicommons.ts`, `httpErrors.ts`, `concurrency.ts`.
  - Cache/storage: `cache.ts`, `cacheCore.ts`, `kvStorage.ts`, `webServiceWorker.ts`.
  - Media/offline: `mediaUpload.ts`, `templateFiles.ts`, `offlineMediaStore.ts`, `offlineMediaUtils.ts`, `offlinePresentations.ts`.
  - Presentation: `presentation.ts`, `presentationHtml.ts`, `presentationNavigation.ts`, `templateLayout.ts`, `templateEditorOps.ts`, `templateFonts.ts`, `templateFontAssets.ts`, `pptxCodec.ts`, `pptxIo.ts`, `slideAudio.ts`, `slideVideo.ts`, `webKeyboard.ts`, `measureSlideText.ts`, `richTextSelection.ts`, `wysiwygHtml.ts`. `templateFonts.ts` defines the 12 bundled template font families and maps legacy/system names to Inter; `templateFontAssets.ts` loads Inter (app UI) and those families with expo-font as multi-weight families so slide text uses the same fonts on web, iOS, and Android.
  - Live/sharing: `liveSessionFile.ts`, `liveSessionIo.ts`, `liveShare.ts`, `shareSong.ts`, `webShare.ts`.
  - Logic/i18n/UI: `pitch.ts`, `pitchExport.ts`, `pitchFilters.ts`, `pitchNormalization.ts`, `songFilters.ts`, `songMatcher.ts`, `singerMerge.ts`, `singerColors.ts`, `alerts.ts`, `alertDialogQueue.ts`, `theme.ts`, `count.ts`, `navigation.ts`, `progress.ts`, `sessionAccess.ts`, `tabScreenStyles.ts`, `webFocusRing.ts`.
- Slide and overlay text is rich HTML. On web it must pass through `sanitizeSlideHtml` (`presentationHtml.ts`), which keeps only formatting tags and a few style properties, before it reaches the page.
- `hooks/usePresentationAudio.ts` drives slide audio; `i18n/index.tsx` and `i18n/translations.ts` hold the locale provider and dictionaries.
- Localization: 8 locales (`en, es, hi, fr, it, ru, te, ta`) under `i18n/translations/<locale>/app.ts`; preference key `@saibhajanstudio_locale`. Tests require key and placeholder parity with `en`.
- Web service worker (`src/public/sw.js`): caches app shell for navigations and same-origin static assets; leaves API calls and range requests to the app cache/browser.
- Web install: `src/public/index.html` (HTML template for the single-page export) links `src/public/manifest.json` and `apple-touch-icon.png`.

## Caching

- `DataCache` (`cacheCore.ts`) is an in-memory + persistent read-through cache with stale-while-revalidate, request deduplication, invalidation guards, and conditional `If-None-Match`/304 support.
- `kvStorage.ts` uses IndexedDB (`saibhajanstudio-kv`/`kv`) on web, and AsyncStorage on native. If IndexedDB fails, it falls back to AsyncStorage.
- Keys and TTLs live in `CACHE_KEYS` / `CACHE_TTLS` (`cache.ts`): songs 5 min, song detail 5 min, templates 5 min, sessions 1 min, singers 2 min, pitches 2 min, centers 5 min, template media 2 min. User-scoped keys are prefixed `user:<userId>:`.

## API (`src/api`)

- Entry: `src/api/index.ts` dispatches by pathname with trailing slash removal. It applies CORS to every response, wraps handlers in error handling, and applies conditional cache headers to eligible GET responses.
- `http.ts`: JSON helpers, snake_case→camelCase conversion, center ID normalization, route param resolution, CORS, SHA-1 strong ETags, `If-None-Match` matching, and 304 responses.
- `turso.ts`: parameterized SQL over Turso Hrana v2 HTTP `/v2/pipeline` (`query`) and atomic batch transactions (`transaction`, BEGIN/COMMIT/ROLLBACK). No `@libsql/client` queries.
- Route table:
  - Songs (`routes/songs.ts`): `GET/POST /songs`, `GET/PUT/DELETE /songs/:id`, `POST /songs/merge`, `POST /songs/extract-pitches`
  - Pitches (`routes/pitches.ts`): `GET/POST /pitches`, `GET/PUT/DELETE /pitches/:id`, `GET /pitches/song/:songId`
  - Sessions (`routes/sessions.ts`): `GET/POST /sessions`, `GET/PUT/DELETE /sessions/:id`, `PUT /sessions/:id/items`
  - Templates (`routes/templates.ts`): `GET/POST /templates`, `GET/PUT/DELETE /templates/:id`, `POST /templates/:id/set-default`, `POST /templates/:id/duplicate`
  - Singers (`routes/singers.ts`): `GET/POST /singers`, `GET/PUT/DELETE /singers/:id`, `POST /singers/merge` — proxies Sai Commons `/v1/admin/users` (and `/merge`), maps `associated_centers` ↔ `centerIds`; viewer list/get calls (401/403 from admin users) fall back to Sai Commons `/v1/directory/users`; delete is blocked while pitches reference the singer
  - Account cleanup (`routes/account.ts`): `POST /account-cleanup`, called by Sai Commons over a service binding before it permanently deletes a user; authorized by `ACCOUNT_CLEANUP_SECRET`
  - Media (`routes/media.ts`): `POST /upload-media`, `GET /media` (list with prefix/cursor/limit), `GET/HEAD/DELETE /media/:key`, `GET/HEAD /pptx-media/:key`, `GET /offline/proxy-media?url=`
- API read caching (`resolveReadCacheControl`):
  - `/songs*`, `/templates*`: `public, max-age=0, must-revalidate` + ETag
  - `/pitches*`, `/sessions*`, `/singers*`: `private, no-cache` + ETag
  - `/media` list: `private, max-age=0, must-revalidate` + ETag
- CORS reflects the request `Origin` (with credentials) or `*` if absent, allows default headers plus requested headers, and exposes `ETag`, `Content-Range`, `Accept-Ranges`, `Content-Length`, `Content-Type`.
- Media (`routes/media.ts`): uploads are multipart with `file` and optional `folder`/`destinationPath`, max 50 MB, image/audio/video types or known extensions, cached immutably in R2. Media serving supports range requests, ETag/304, edge cache, and HEAD. `pptx-media/:key` serves the legacy `pptx-media/` prefix. `/offline/proxy-media` blocks private/loopback hosts and non-media types. Deleting a template removes R2 objects under `templates/<id>/` and layout references not used by other templates.
- Validation: songs require name, language, deity, lyrics; sessions require name; templates require name and layout; pitches require songId, singerId, and valid pitch notation (`C`, `C# major`, `Bb3`, `1 Madhyam`, etc.); session item updates require an `items` array.
- Auth: `auth.ts` verifies the caller with Sai Commons before every write, `/singers*`, and the `/media` list, applies the role and center rules (table in `src/api/README.md`), and records the verified user as `created_by`/`updated_by`. Other reads are public. `privacy.ts` removes `createdBy`/`updatedBy` from responses unless the value is the caller's own or the caller is an admin; the app sends its token on bhajan and presentation reads (`readHeaders` in `lib/apiAuth.ts`) and expires those cache entries when the account changes.

## Database (`database/schema.sql`)

Tables: `songs`, `song_singer_pitches`, `song_sessions`, `song_session_items`, `presentation_templates`. Users, centers, and OTP auth belong to Sai Commons; `singer_id` stores a Sai Commons user ID; `created_by` and `updated_by` store the signed-in user's email (ID if none). `song_sessions.center_ids` and `presentation_templates.center_ids` are JSON arrays (`[]` means all centers). `presentation_templates.template_json` holds layout JSON, exposed to clients as `layout`. SQLite triggers update `updated_at` on updates.

## Hosting & deployment

- Web build: `npm run build:web` runs `node scripts/app-env.mjs .prod.vars --platform web --require EXPO_PUBLIC_API_URL,EXPO_PUBLIC_SAICOMMONS_API_URL,EXPO_PUBLIC_SAICOMMONS_API_KEY npm --prefix src run export:web` (`expo export -p web --clear`), producing `src/dist`. `npm run deploy:web` deploys with `cf deploy` from `src/web` to `saibhajanstudio.s9veda.org/*`.
- API deploy: `bash scripts/deploy-api.sh` merges `env/.prod.vars` and optional `env/.prod.vars.api` into `--secrets-file` for `cf deploy` from `src/api` (requires `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`). Supported vars: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ALLOWED_ORIGINS`, `ACCOUNT_CLEANUP_SECRET`, `SAICOMMONS_API_URL`, `SAICOMMONS_API_KEY`, `MEDIA_PUBLIC_BASE_URL`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY`.
- Native: EAS production builds use `src/eas.json` and `src/eas-app-env.cjs`; `scripts/upload-native-config.mjs` stores `SAIBHAJANSTUDIO_IOS_APP_CONFIG` / `SAIBHAJANSTUDIO_ANDROID_APP_CONFIG` before `build-ios.sh` / `build-android.sh`. `deploy-ios.sh` / `deploy-android.sh` submit production builds. `scripts/build-ios-local.sh` runs the same iOS production build on the local Mac with `--local`; it loads `env/.prod.vars` (and `.prod.vars.ios`) because EAS secret variables are unavailable to local builds, and it does not use the EAS build quota. `scripts/build-android-local.sh` does the same for Android with the Android override.

## Follow-up checklist

- Add an API route: handler in `routes/`, register in `index.ts`, add cache-control classification if GET, update `src/api/README.md` and `docs/ARCHITECTURE.md`, add contract test in `tests/api.route-contracts.test.mjs`.
- Change schema: edit `database/schema.sql`; keep it as the final table definitions, with no runtime migrations; update docs/types.
- Add env var: whitelist in `scripts/app-env.mjs` if public; add to `upload-native-config.mjs` and `eas-app-env.cjs` if needed on EAS production builds; add to `deploy-api.sh` if the Worker needs it; update `env/.env.vars.example` and `env/README.md`.
- Change UI text: update all 8 locale files with matching placeholders; run `tests/i18n.localization.test.mjs`.
- Change drawer: fix in `saicommons`, repack, sync tarball + lockfile integrity, verify app typecheck.

## Database read caching

`src/api/cache.ts` keeps the results of read queries in Cloudflare's cache (`cachedQuery`), so repeat requests do not reach Turso. Any write through `turso.ts` drops the entries at once in the data centre that made it; other data centres, and changes made outside the API (scripts, the Turso shell), show up when the entry expires (60 seconds; presentation sessions 15 seconds). Use `cachedQuery` only for screens that read, never for a check ahead of a write. Cached keys are on `https://saibhajanstudio-api.s9veda.org/__db-cache/`; change it in `cache.ts` if the API's domain changes.

## Offline

On web, `src/public/sw.js` saves the whole build on the first visit; `scripts/precache-web.mjs` writes the file list into it as part of `export:web`. `web/lib/offlinePrefetch.ts` saves bhajans, presentations, templates and, when signed in, singers, pitches and centers at start-up and on reconnecting, and the last confirmed account stays signed in (`web/lib/offlineSession.ts`). The header says "online" in green when the API answers and "offline" in red when it does not (`web/hooks/useOnline.ts`). Changes need a connection; template media is saved only for presentations taken offline.
