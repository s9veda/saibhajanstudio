This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Project map (saibhajanstudio)

- `src/web/` is the shared Expo Router app for web, iOS, and Android. The router root is `web/app` (set in `src/app.json`), so screens live in `src/web/app/`.
- Keep non-route code outside `src/web/app/`: `components/`, `contexts/`, `hooks/`, `i18n/`, `lib/`.
- `src/api/` is a Cloudflare Worker API (routes in `routes/`, dispatch in `index.ts`, Turso client in `turso.ts`, HTTP/cache/CORS in `http.ts`, R2 media in `routes/media.ts`).
- `src/web/cloudflare.config.ts` serves the static web export from `src/dist` on `saibhajanstudio.s9veda.org/*` with SPA fallback.
- `database/schema.sql` creates missing tables and is safe to re-run. It describes the current tables; there are no migrations and no columns added at runtime.
- Root `package.json` wraps scripts in `scripts/` with `scripts/app-env.mjs`. `src/package.json` has app scripts; `src/api/package.json` has API scripts.
- Generated `src/ios` and `src/android` are gitignored. Do not edit them.

Follow-up checklists for changes are in `docs/ARCHITECTURE.md` and `docs/REQUIREMENTS.md`; keep those docs, this file, and area READMEs accurate with each change.

## Environment rules

- Copy `env/.env.vars.example` to `env/.dev.vars` for local development. Never commit real env files (only `env/.env.vars.example` is tracked).
- `scripts/app-env.mjs` loads `env/.dev.vars` or `env/.prod.vars`, then an optional `.<platform>` override (`.web`, `.ios`, `.android`). It forwards only whitelisted public variables.
- Public app variables: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_MEDIA_BASE_URL`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY`, `EXPO_PUBLIC_ENABLE_REVIEW_LOGIN`, `EXPO_PUBLIC_ANDROID_SSO_SHA256`, and `EXPO_PUBLIC_EXTERNAL_SOURCE_URL` (admin song import).
- API Worker secrets/vars: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `MEDIA_PUBLIC_BASE_URL`, `SAICOMMONS_API_URL`, `SAICOMMONS_API_KEY`, `ACCOUNT_CLEANUP_SECRET`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY`. `scripts/deploy-api.sh` also forwards `ALLOWED_ORIGINS`.
- Local API: `npm run api:dev` starts `cf dev` on `http://localhost:8787` with `env/.dev.vars` and optional `env/.dev.vars.api`.
- Deploy API: `bash scripts/deploy-api.sh` requires `env/.prod.vars` (+ optional `env/.prod.vars.api`) with non-empty `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, and uploads the listed vars as secrets. `npm run api:deploy` deploys without secret injection.
- EAS production builds read `SAIBHAJANSTUDIO_IOS_APP_CONFIG` / `SAIBHAJANSTUDIO_ANDROID_APP_CONFIG` through `src/eas-app-env.cjs`. `scripts/upload-native-config.mjs` sets these from `env/.prod.vars` during `build-ios.sh` / `build-android.sh`. Dev/preview profiles set `EXPO_NO_DOTENV=1`; EAS builds do not read local env files.

## Shared drawer (`@saicommons/drawer`)

- Canonical source: sibling repo `saicommons/packages/drawer/src`. Fix drawer defects there, not in `node_modules` or `src/vendor`.
- Host dependency: `src/package.json` uses `file:vendor/saicommons-drawer-0.1.3.tgz`; `src/package-lock.json` records the tarball integrity.
- Sync steps: pack from `saicommons` (`npm pack --workspace @saicommons/drawer --pack-destination /tmp`), overwrite `src/vendor/saicommons-drawer-0.1.3.tgz` while the version stays 0.1.3, delete and re-extract `src/node_modules/@saicommons/drawer`, then update the `integrity` value in `src/package-lock.json` to the new tarball sha512. Update the filename and `src/package.json` path only if the package version changes.
- Never run `npx expo install` on the tarball path; it can write an `undefined` dependency.
- The drawer drives account sign-in, language selection, centers, user management, and admin sections. Keep `ProfileDrawer.tsx` wiring (`authConfig`, `sections`, `onManagementChanged`, `onMergeUsers`) in sync.
- See `saicommons/packages/drawer/README.md` and `saicommons/docs/ARCHITECTURE.md`.

## API conventions (`src/api`)

- Route table and param matching are in `src/api/index.ts`. Add a handler in `src/api/routes/`, register the path/method in `routes`, add param handling when needed, and add a contract test in `tests/api.route-contracts.test.mjs`.
- The API strips trailing slashes. Responses are JSON with camelCase keys (`convertSnakeToCamel` in `http.ts`). Request bodies use the same camelCase names.
- Turso queries use `query(sql, params, env)` and `transaction(statements, env)` over Hrana v2 HTTP in `turso.ts`. Do not add `@libsql/client` query calls.
- Database caching: read handlers use `cachedQuery` (`cache.ts`, Cloudflare cache, 60s; sessions 15s); every write through `turso.ts` drops the entries in that data centre. Never use it for a check ahead of a write.
- Read caching: `resolveReadCacheControl` in `index.ts` sets public `must-revalidate` for `songs`/`templates`, private `no-cache` for `pitches`/`sessions`/`singers`, and strong SHA-1 ETags/304 via `applyConditionalCacheHeaders` in `http.ts`. Keep the ETag/cache-contract tests passing when changing GET responses.
- CORS reflects the request `Origin` (with credentials), allows the default and requested headers, and exposes range/ETag headers. `ALLOWED_ORIGINS` is forwarded by `deploy-api.sh` but not currently enforced in `http.ts`.
- Media: uploads accept image/audio/video up to 50 MB into R2 under `folder/<timestamp>-<id>-<name>`; `/media` lists, `/media/:key` serves with Range/HEAD/ETag/edge cache/delete, `/pptx-media/:key` serves template media under `pptx-media/`, `/offline/proxy-media?url=` proxies allowed external media with SSRF guards. Deleting a template removes unreferenced template media.
- Singers (`/singers*`) are a proxy over Sai Commons `/v1/admin/users` (list, get, create, update, delete, merge). It requires a signed-in caller and forwards their `Authorization` and API key; the Worker holds no Sai Commons admin access. `GET /singers` and `GET /singers/:id` fall back to Sai Commons `/v1/directory/users` for viewers (approved users in the caller's centers, no email). Delete is blocked while pitches exist; merge moves pitches/session singer IDs atomically after Sai Commons merges users. `POST /account-cleanup` removes a user's data; Sai Commons calls it over a service binding before permanently deleting an account. Ordinary deletion only marks the user deleted.
- Writes, `/singers*`, and the `/media` list are authorized in `auth.ts` against Sai Commons `GET /v1/session`; reads are public. A new write route needs a rule there (unlisted writes are refused) and a case in `tests/api.authorization.test.mjs`. Keep its rules matching the app's role checks, and send `apiAuthHeaders()` (`web/lib/apiAuth.ts`) from client calls.
- `createdBy`/`updatedBy` are emails: `privacy.ts` returns all to admins and only the caller's own to others. A client read that needs to know ownership sends `readHeaders()`, and its cache keys must be expired on account change (`setActiveCacheScope` in `lib/cache.ts`).
- Song routes take `raga`, `refGents`, and `refLadies` (stored as `raaga`, `reference_gents_pitch`, `reference_ladies_pitch`); required fields on create are name, language, deity, lyrics. Pitch format validation lives in `routes/pitches.ts` (`isValidPitch`).
- Schema changes: update `database/schema.sql` to the final table definitions. Do not add compatibility code or runtime migrations.
- R2 binding is `saibhajanstudio_media` (`src/api/cloudflare.config.ts`, bucket `saibhajanstudio-media`). R2 CORS rules are in `src/api/r2-cors.json`.

## App conventions (`src/web`)

- Screens: `(tabs)/` has Songs (`index`), Pitches, Live, Presentations, Templates; plus `song/[id]`, `presentation/[id]` (handles `live` and `/s/:id`), `saved`, `import-live`, and admin screens `admin-import-songs`, `admin-dedupe-songs`, `admin-import-pitches`. The Pitches tab is hidden when signed out; Templates requires editor/admin. Singers are managed as Sai Commons users in the shared profile drawer.
- Navigation layout: a header icon switches between bottom tabs (default) and a left nav (`lib/navLayout.ts`, stored per device). The left nav is pinned from 900px wide and is a drawer below that. Keep its items and role rules in `components/SideNav.tsx` matching `(tabs)/_layout.tsx`.
- `+native-intent.ts` maps shared `https://saibhajanstudio.s9veda.org/s/<sessionId>` links to `/presentation/<sessionId>`.
- Contexts: `AuthContext` (Sai Commons session + SSO sync + cache scope), `SongsContext` (catalog + saved favorites key `sai-bhajans:saved-song-ids`), `LiveSessionContext` (current live queue persisted at `sai-bhajans:live-session`).
- Data cache: `lib/cache.ts` (`appCache`, `CACHE_KEYS`, `CACHE_TTLS`, user-scoped keys), `lib/cacheCore.ts` (SWR, dedupe, ETag/304, invalidation safety), `lib/kvStorage.ts` (IndexedDB on web; AsyncStorage on native). Invalidate affected keys after mutations (`songs.ts`, `presentation.ts`, etc.).
- API base URL resolves `EXPO_PUBLIC_API_URL`, otherwise localhost in dev/local web and `https://saibhajanstudio-api.s9veda.org` in production. Sai Commons base/key are configured in `lib/saicommons.ts` and passed to `@saicommons/drawer`.
- Previews (presentation, bhajan view, template preview) open through `lib/openPreview.ts`, so Cmd/Ctrl+click opens them in a new tab on web, and leaving them there (`closePreview`) closes the tab. New preview buttons should pass their press event to it.
- Sharing: use `lib/shareSong.ts` / `lib/webShare.ts` (Web Share API with clipboard fallback) and `lib/liveShare.ts` for live session links (`/import-live?q=...`). Base share URL is `https://saibhajanstudio.s9veda.org`.
- Presentation/template code is split across `lib/presentation.ts`, `presentationHtml.ts`, `templateLayout.ts`, `templateEditorOps.ts`, `templateFiles.ts`, `pptxCodec.ts`, `pptxIo.ts`, `offlinePresentations.ts`, `offlineMediaStore.ts`, `slideAudio.ts`, `slideVideo.ts`, and controls in `components/` + `components/templateEditor/`. Keep the interactive canvas, preview, and PPTX export/import behavior aligned when changing layout JSON.
- Localization: 8 locales (`en, es, hi, fr, it, ru, te, ta`) in `i18n/translations/<locale>/app.ts`. Locale preference is stored under `@saibhajanstudio_locale`; `Document` lang/title update on web. Add keys to all 8 locales with matching `{placeholders}` or `tests/i18n.localization.test.mjs` fails. `@saicommons/drawer` has its own locale support wired through `DrawerLanguageProvider`.
- Dialogs: center standard dialogs and nested dialogs on all platforms, except positioned pop-up menus. Keep nested dialogs smaller than their parent. Escape must close only the topmost dialog/popup (see `webKeyboard.ts`, `ColorPicker` guard, `BottomSheetModal`, `PitchEditorModal`). Alerts and confirmations go through `lib/alerts.ts` (`AlertDialogHost`).
- UI text uses "bhajans", not "songs", in user-facing copy. Header title is "Sai Bhajan Studio", beside the app icon; on main screens narrower than 1000px the screen's heading (`PageHeading` in `lib/pageHeading.tsx`) takes its place. Do not change generated `src/ios`/`src/android`; change `app.json` or config plugins.
- Admin tools are registered in `ProfileDrawer.tsx` for admins only: JSON bhajan import with diff preview/dedupe, song merge/dedupe, CSV singers-and-pitches import. Use `lib/pitchNormalization.ts` and `lib/songMatcher.ts` for matching/normalization changes.

## Checks and tests

- `npm test` - All Node tests (`tests/*.test.mjs`), covering API route contracts, cache contracts, Turso client, web API integration, i18n, cache/kv storage, live session files, pitch filters, presentation lyrics/navigation/PPTX/templates, singer merge, song filters, alerts, sharing.
- `npm run typecheck` - Root typecheck (includes tests and scripts).
- `npm run typecheck:app` - App typecheck from `src` (excludes API).
- `npm run lint` - Expo lint in `src`; passes with no errors or warnings, keep it that way. For a ref that mirrors the latest props/state, use `web/hooks/useLatestRef.ts` instead of assigning `ref.current` during render.
- `node --test tests/<file>.test.mjs` - Run one test file.
- Contract tests import real route handlers with a fake `query`/`env`; update them when route contracts, validation, or cache headers change.
- Tests must not need live Turso, R2, Sai Commons, or network access.

## Deployment

- Web: `npm run build:web` (requires `env/.prod.vars` with `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY`) then `npm run deploy:web`. Build output is `src/dist`; `src/web/cloudflare.config.ts` serves it as SPA assets.
- API: `bash scripts/deploy-api.sh` (injects secrets from `env/.prod.vars` + `.api`) or `npm run api:deploy`. Worker `saibhajanstudio-api` binds R2 bucket `saibhajanstudio-media`.
- Native: `bash scripts/build-ios.sh` / `bash scripts/build-android.sh` upload EAS production config and build; `bash scripts/deploy-ios.sh` / `bash scripts/deploy-android.sh` submit. Build profiles are in `src/eas.json`; project owner `s9veda`.
- Local iOS build (no EAS build quota): `bash scripts/build-ios-local.sh`. It loads `env/.prod.vars` + `.prod.vars.ios` and runs `eas build --platform ios --profile production --local`. EAS secret env vars are not injected into local builds, so the script supplies public vars from the env files; `src/eas-app-env.cjs` reads them because `EAS_BUILD_RUNNER=local-build-plugin`. Upload the IPA manually with Transporter, or run `bash scripts/deploy-ios.sh --path <ipa>`.
- Local Android build: `bash scripts/build-android-local.sh`. It loads `env/.prod.vars` + `.prod.vars.android` and runs `eas build --platform android --profile production --local`. Requires Android SDK, JDK, and Gradle.
- Maintenance: `node scripts/convert-r2-wav-to-mp3.mjs` converts `.wav` objects in R2 to MP3, updates template JSON references in the production Turso DB, and backs up templates to a temp folder (use `--dry-run` first).

## Docs upkeep

- When routes, env vars, scripts, schema, locales, EAS config, or drawer workflow change, update the matching doc: `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md`, `docs/DESIGN.md`, `docs/APP_STORE_LISTING.md`, `src/api/README.md`, `scripts/README.md`, `env/README.md`, `database/README.md`, or `tests/README.md`.
- Keep this file concise and factual. Do not document commands or files that do not exist.
