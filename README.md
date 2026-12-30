# Sai Bhajan Studio

Expo app for Web, iOS, and Android to browse, save, manage, and present Sai bhajans. The app uses its own Cloudflare Worker API (`src/api`) backed by Turso and Cloudflare R2. Sai Commons provides accounts, centers, singers, and the shared profile drawer (`@saicommons/drawer`).

## Cloudflare CLI

Each Worker is configured in `src/api/cloudflare.config.ts` or `src/web/cloudflare.config.ts` and deployed with the `cf` CLI, which uses Wrangler underneath. After cloning, run `npm install` in the repo root, `src/api`, and `src/web` (plus any other install steps), then sign in once with `cd src/api && npx cf auth login`. `cf` does not share Wrangler's sign-in.

## Project Structure

- `src/web/` - Shared Expo Router app code for all platforms
  - `app/` - Screens and `_layout.tsx` files (Expo Router root is `web/app`)
  - `components/` - Shared UI, editors, dialogs, and template editor
  - `contexts/` - Auth, songs/favorites, and live session providers
  - `hooks/` - Presentation audio hook
  - `i18n/` - Locale provider and 8 translation dictionaries
  - `lib/` - API clients, cache, presentation, PPTX, media, sharing, and utility code
- `src/api/` - Cloudflare Worker API: routes, Turso client, R2 media, and types
- `src/public/sw.js` - Web service worker for the app shell and static assets
- `src/public/manifest.json`, `index.html` - Web app manifest and HTML template (install icons: `saibhajanstudio-192.png`, `saibhajanstudio-512.png`, `apple-touch-icon.png`)
- `src/vendor/` - Packed `@saicommons/drawer` tarball
- `src/ios/`, `src/android/` - Generated native projects (Expo CNG, gitignored; do not edit)
- `database/` - `schema.sql` for a fresh Turso/SQLite database
- `env/` - Local env files (gitignored; see `env/.env.vars.example`)
- `scripts/` - Launch, build, deploy, and maintenance scripts (see `scripts/README.md`)
- `tests/` - Node.js test suite (`node --test`, see `tests/README.md`)
- `docs/` - Requirements, architecture, design, and store listing

## Development Setup

1. Install dependencies:
   ```bash
   npm install
   npm --prefix src install
   ```
   If you run the API locally with its own dependencies, run `npm --prefix src/api install` too.

2. Create local env files from the example:
   ```bash
   cp env/.env.vars.example env/.dev.vars
   ```
   Add optional platform overrides (`env/.dev.vars.web`, `.ios`, `.android`, `.api`) or production files (`env/.prod.vars*`) when needed. See `env/README.md`.

3. Start the app or API:
   ```bash
   npm run api:dev   # local API on http://localhost:8787 (needs env/.dev.vars)
   npm start         # Expo dev server
   npm run ios       # iOS simulator
   npm run android   # Android emulator
   npm run web       # Web browser
   ```

## Available Scripts

### Root commands (`package.json`)

- `npm start` - Expo dev server with `env/.dev.vars`
- `npm run ios` / `npm run android` / `npm run web` - Launch a platform with `env/.dev.vars` + platform override
- `npm run api:dev` - `cf dev` for `src/api` using `env/.dev.vars` and optional `env/.dev.vars.api`
- `npm run api:build` - `cf build` for the API
- `npm run api:deploy` - `cf deploy` for the API (`src/api`)
- `npm run build:web` - Export the web build with `env/.prod.vars` (requires API URL and Sai Commons keys)
- `npm run deploy:web` - Build web and deploy with `cf deploy` from `src/web`
- `npm run lint` - ESLint for `src` (`expo lint`)
- `npm test` - Run `tests/*.test.mjs`
- `npm run typecheck` - Root `tsc --noEmit` (covers `src/**`, `tests/**`, `scripts/**`)
- `npm run typecheck:app` - `tsc --noEmit` inside `src` (excludes `api`, `dist`, `ios`, `android`)

### Scripts without root npm aliases

```bash
node scripts/app-env.mjs .dev.vars --platform web npm --prefix src run web
bash scripts/launch-api.sh
bash scripts/deploy-api.sh --dry-run   # prints the cf deploy command; env/.prod.vars required
bash scripts/deploy-api.sh             # deploys with secrets from env/.prod.vars (+ .api override)
bash scripts/build-web.sh
bash scripts/deploy-web.sh
bash scripts/build-ios.sh              # uploads native config to EAS, then EAS build production
bash scripts/build-ios-local.sh        # local production IPA (does not use EAS build quota)
bash scripts/build-android.sh
bash scripts/build-android-local.sh  # local production Android build (does not use EAS build quota)
bash scripts/deploy-ios.sh             # eas submit production (use --path <ipa> for a local build)
bash scripts/deploy-android.sh
node scripts/upload-native-config.mjs ios|android
node scripts/convert-r2-wav-to-mp3.mjs [--dry-run] [--delete-originals] [--prefix ...]
```

`scripts/app-env.mjs` loads an env file (`env/.dev.vars` or `env/.prod.vars`), applies an optional `.<platform>` override, forwards only whitelisted public variables, and supports `--require VAR1,VAR2`.

## Shared Profile Drawer (`@saicommons/drawer`)

The drawer source lives in the sibling `saicommons` repo (`saicommons/packages/drawer/src`). Do not edit `node_modules` or the vendored tarball. To pull a new build:

```bash
# From saicommons
npm pack --workspace @saicommons/drawer --pack-destination /tmp

# From saibhajanstudio (keep file name while version is 0.1.3)
cp /tmp/saicommons-drawer-0.1.3.tgz src/vendor/saicommons-drawer-0.1.3.tgz
rm -rf src/node_modules/@saicommons/drawer
mkdir -p src/node_modules/@saicommons/drawer
tar -xzf src/vendor/saicommons-drawer-0.1.3.tgz -C src/node_modules/@saicommons/drawer --strip-components=1
```

Update the `@saicommons/drawer` `integrity` value in `src/package-lock.json` to the new tarball sha512 (`openssl dgst -sha512 -binary <tgz> | openssl base64 -A`, prefixed with `sha512-`). Then run `npm run typecheck:app`. Do not run `npx expo install` on a tarball path. See `saicommons/packages/drawer/README.md` for the canonical workflow.

## Hosting & URLs

- Web app: `https://saibhajanstudio.s9veda.org` (Worker `saibhajanstudio-web`, static assets from `src/dist` with SPA fallback)
- API: `https://saibhajanstudio-api.s9veda.org` (Worker `saibhajanstudio-api`, local default `http://localhost:8787`)
- Sai Commons API default: `https://saicommons-api.s9veda.org`
- R2 bucket: `saibhajanstudio-media`, binding `saibhajanstudio_media`
- Deep links: `https://saibhajanstudio.s9veda.org/song/*`, `/s/*`, `/import-live`; app scheme `saibhajanstudio`

Native release builds use EAS Build. `scripts/build-ios.sh` and `scripts/build-android.sh` upload `SAIBHAJANSTUDIO_IOS_APP_CONFIG` / `SAIBHAJANSTUDIO_ANDROID_APP_CONFIG` before building, and `src/eas-app-env.cjs` applies them during production builds. Native config plugin changes need a new native build.

To build iOS locally without using the EAS Free plan build quota, run `bash scripts/build-ios-local.sh`. It loads `env/.prod.vars` and the iOS override, then runs `eas build --platform ios --profile production --local`. Local builds use the local Xcode and CocoaPods install, need Expo login for signing credentials, and write the IPA to `src/` (or the path in `--output`). Upload the IPA with Apple's Transporter app, or run `bash scripts/deploy-ios.sh --path <ipa>`.

To build Android locally, run `bash scripts/build-android-local.sh`. It loads `env/.prod.vars` and the Android override, then runs `eas build --platform android --profile production --local`. Local Android builds need Android SDK, JDK, Gradle, and Expo login. The build output goes to `src/` (or the path in `--output`).

## Quality Checks

```sh
npm run typecheck
npm run typecheck:app
npm test
npm run lint
```

`npm run lint` passes with no errors or warnings; keep it that way. The i18n parity test in `tests/i18n.localization.test.mjs` checks that all 8 locales have the same keys and placeholders as English.

## Docs

- `AGENTS.md` - Working rules for agents and developers
- `docs/ARCHITECTURE.md` - App, API, database, caching, and hosting details
- `docs/REQUIREMENTS.md` - Functional scope and roles
- `docs/DESIGN.md` - UI and copy rules
- `docs/APP_STORE_LISTING.md` - Store copy, review notes, and release blockers
- `src/api/README.md`, `scripts/README.md`, `env/README.md`, `database/README.md`, `tests/README.md` - Area-specific reference
