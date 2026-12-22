# Environment Variables

Locally created env files are gitignored. Only `.env.vars.example` is tracked.

## Files

- `.env.vars.example` - Template with the variable names used by the app and API. Copy it to start.
- `.dev.vars` - Development variables for the app and local API.
- `.dev.vars.web`, `.dev.vars.ios`, `.dev.vars.android` - Optional platform overrides loaded by `scripts/app-env.mjs`.
- `.dev.vars.api` - Optional API overrides loaded by `scripts/launch-api.sh` (`--env-file`).
- `.prod.vars` - Production variables for web builds, native config upload, API deploy, and maintenance scripts.
- `.prod.vars.web`, `.prod.vars.ios`, `.prod.vars.android` - Optional production platform overrides.
- `.prod.vars.api` - Optional API overrides merged by `scripts/deploy-api.sh` and `scripts/convert-r2-wav-to-mp3.mjs`.

## How files are loaded

- `scripts/app-env.mjs` takes `.dev.vars` or `.prod.vars`, applies the optional `--platform <web|ios|android>` override file, and passes only whitelisted public variables to the child command: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_MEDIA_BASE_URL`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY`, `EXPO_PUBLIC_ENABLE_REVIEW_LOGIN`, `EXPO_PUBLIC_ANDROID_SSO_SHA256`. It sets `EXPO_NO_DOTENV=1`. If `EXPO_PUBLIC_API_URL` is missing and `EXPO_PUBLIC_API_BASE_URL` is set, it maps the base URL to `EXPO_PUBLIC_API_URL`.
- `EXPO_PUBLIC_EXTERNAL_SOURCE_URL` is read directly by `src/web/app/admin-import-songs.tsx` and is not forwarded by `app-env.mjs`.
- `scripts/launch-api.sh` runs `wrangler dev --env-file env/.dev.vars` and optionally `env/.dev.vars.api`.
- `scripts/deploy-api.sh` reads `env/.prod.vars` and optional `env/.prod.vars.api`, requires non-empty `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, and passes the API variables as Wrangler secrets.
- EAS production builds do not read local env files. `scripts/upload-native-config.mjs` reads `env/.prod.vars` (via `app-env.mjs`) and uploads `SAIBHAJANSTUDIO_IOS_APP_CONFIG` / `SAIBHAJANSTUDIO_ANDROID_APP_CONFIG` before `build-ios.sh` / `build-android.sh`.

## Public app variables

- `EXPO_PUBLIC_API_URL` - Bhajan Studio API base URL (`http://localhost:8787` locally, `https://saibhajanstudio-api.s9veda.org` in production).
- `EXPO_PUBLIC_API_BASE_URL` - Legacy alias for the API base URL.
- `EXPO_PUBLIC_MEDIA_BASE_URL` - Optional public base URL for media returned by the API.
- `EXPO_PUBLIC_SAICOMMONS_API_URL` - Sai Commons API base URL (default `https://saicommons-api.s9veda.org`).
- `EXPO_PUBLIC_SAICOMMONS_API_KEY` - Public Sai Commons API key used by the app.
- `EXPO_PUBLIC_ENABLE_REVIEW_LOGIN` - Set to `true` to enable the review login option.
- `EXPO_PUBLIC_ANDROID_SSO_SHA256` - Optional Android SSO certificate fingerprint.
- `EXPO_PUBLIC_EXTERNAL_SOURCE_URL` - Optional external bhajan source base URL for admin import (default `https://externalsongs.sathyasai.org`).

## API Worker variables

- `TURSO_DATABASE_URL` - Turso database URL (`libsql://`, `wss://`, or `https://`).
- `TURSO_AUTH_TOKEN` - Turso auth token.
- `MEDIA_PUBLIC_BASE_URL` - Optional public media base URL used when building upload/list URLs.
- `SAICOMMONS_API_URL` - Sai Commons API base URL for the singer proxy.
- `SAICOMMONS_API_KEY` - Sai Commons API key.
- `SAICOMMONS_ADMIN_KEY` - Optional `x-admin-key` value for server-to-server Sai Commons calls.
- `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY` - Fallback names read by the singer proxy.
- `ALLOWED_ORIGINS` - Forwarded by `scripts/deploy-api.sh`; the current API CORS code reflects request origins and does not read this variable.
