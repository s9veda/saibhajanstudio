# Scripts

Utility scripts for local development, builds, deployment, and maintenance. Root `package.json` scripts wrap several of these.

## App env and launch

- `app-env.mjs` - Runs a command with variables from an env file:
  ```bash
  node scripts/app-env.mjs .dev.vars|.prod.vars [--platform web|ios|android] [--require VAR1,VAR2] command [args...]
  ```
  It applies the optional `env/<file>.<platform>` override, sets `EXPO_NO_DOTENV=1`, forwards whitelisted `EXPO_PUBLIC_*` variables, maps `EXPO_PUBLIC_API_BASE_URL` to `EXPO_PUBLIC_API_URL` if needed, and exits when required variables are missing.
- `launch-web.sh` - Runs Expo web with `env/.dev.vars` and the web override (`npm run web`).
- `launch-ios.sh` - Runs Expo iOS with `env/.dev.vars` and the iOS override (`npm run ios`).
- `launch-android.sh` - Sets `ANDROID_HOME` from `~/Library/Android/sdk` when present, then runs Expo Android with `env/.dev.vars` and the Android override (`npm run android`).
- `launch-api.sh` - Starts `wrangler dev --config src/api/wrangler.jsonc` with `env/.dev.vars` and optional `env/.dev.vars.api`. Fails if `env/.dev.vars` is missing or unreadable (`npm run api:dev`).

## Web build and deploy

- `build-web.sh` - Requires `env/.prod.vars` with `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, and `EXPO_PUBLIC_SAICOMMONS_API_KEY`; runs `npm --prefix src run export:web -- "$@"`. Output is `src/dist` (`npm run build:web`).
- `deploy-web.sh` - Calls `npm run deploy:web`, which builds web then runs `wrangler deploy --config src/web/wrangler.jsonc` to Worker `saibhajanstudio-web` at `saibhajanstudio.s9veda.org/*`.

## API deploy

- `deploy-api.sh` - Deploys Worker `saibhajanstudio-api` with secrets from `env/.prod.vars` and optional `env/.prod.vars.api`. Requires non-empty `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Supported vars: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ALLOWED_ORIGINS`, `SAICOMMONS_API_URL`, `SAICOMMONS_API_KEY`, `SAICOMMONS_ADMIN_KEY`, `MEDIA_PUBLIC_BASE_URL`, `EXPO_PUBLIC_SAICOMMONS_API_URL`, `EXPO_PUBLIC_SAICOMMONS_API_KEY`. `--dry-run` and `--help` pass through to Wrangler without reading env files. Rejects `--secrets-file`. `npm run api:deploy` runs plain `wrangler deploy` without secret injection; `npm run api:build` runs `wrangler build`.

## Native build and submit (EAS)

- `upload-native-config.mjs` - Uploads EAS production project env `SAIBHAJANSTUDIO_IOS_APP_CONFIG` or `SAIBHAJANSTUDIO_ANDROID_APP_CONFIG` as a secret JSON config from the current public env vars. `src/eas-app-env.cjs` reads it during production EAS builds and calls `set-env` for each key.
- `build-ios.sh` - Uploads the iOS app config with `env/.prod.vars`, then runs `npx eas-cli@latest build --platform ios --profile production`. Rejects platform/profile/local overrides.
- `build-ios-local.sh` - Runs the production iOS build on this Mac with `eas build --platform ios --profile production --local` and `env/.prod.vars` plus the iOS override, so EAS secret variables are not needed. Does not use the EAS build quota. Requires Xcode, CocoaPods, fastlane, and Expo login for signing credentials. Passes extra arguments such as `--output <path>` to `eas build`; rejects platform/profile overrides.
- `build-android-local.sh` - Runs the production Android build on this machine with `eas build --platform android --profile production --local` and `env/.prod.vars` plus the Android override. Does not use the EAS build quota. Requires Android SDK, JDK, and Gradle. Passes extra arguments such as `--output <path>` to `eas build`; rejects platform/profile overrides.
- `build-android.sh` - Same for Android.
- `deploy-ios.sh` - Runs `npx eas-cli@latest submit --platform ios --profile production` from `src`.
- `deploy-android.sh` - Same for Android.

## Maintenance

- `convert-r2-wav-to-mp3.mjs` - Lists R2 objects through the production API, converts `.wav` files to 192 kbps MP3 with ffmpeg, uploads them with immutable cache headers, verifies via HEAD, rewrites `.wav` references in `presentation_templates.template_json`, and backs up changed templates to a temp backup directory (or `--backup-dir`). Requires `env/.prod.vars` with `TURSO_DATABASE_URL` (and optional token). Options: `--dry-run`, `--delete-originals`, `--prefix <prefix>`, `--backup-dir <dir>`. The API base URL is hardcoded to `https://saibhajanstudio-api.s9veda.org`; ffmpeg must be installed (prefers `/opt/homebrew/bin/ffmpeg`).
