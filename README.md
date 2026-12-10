# Sai Bhajan Studio

Native iOS, Android, and Web app for browsing, saving, reading, and listening to Sai bhajans. The app consumes the public songs API from the sibling `saisongs` service.

## Project Structure

This monorepo contains the following:

- `src/` - Main application source code
  - `web/` - Web application (Expo web)
  - `app/` - Shared app configuration and routing
  - `components/` - React components
  - `contexts/` - React contexts
  - `lib/` - Utility functions and helpers
  - `api/` - API integration code
  - `ios/` - iOS native build output (Expo-managed)
  - `android/` - Android native build output (Expo-managed)
- `database/` - Database configuration and migrations
- `env/` - Environment variables for different environments
- `scripts/` - Build and deployment scripts
- `tests/` - Test files

## Development Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create environment file - copy `env/.dev.vars.example` to `env/.dev.vars` and configure:
   ```bash
   cp src/.env.example src/.env
   ```

3. Start the development server:
   ```bash
   npm start          # Expo development server
   npm run ios        # iOS simulator
   npm run android    # Android emulator
   npm run web        # Web browser
   ```

## Available Scripts

### Root Level Commands

- `npm start` - Start Expo development server
- `npm run ios` - Run on iOS simulator
- `npm run android` - Run on Android emulator
- `npm run web` - Run web version
- `npm run lint` - Run ESLint
- `npm run typecheck` - Run TypeScript type checking
- `npm run typecheck:app` - Run TypeScript in app folder
- `npm test` - Run tests

### Environment-based Development

Use the app-env script to run commands with specific environment variables:

```bash
node scripts/app-env.mjs .dev.vars npm start
node scripts/app-env.mjs .prod.vars --platform ios npm run ios
```

## Building for Production

### iOS

```bash
npm run ios:build
```

### Android

```bash
npm run android:build
```

### Web

```bash
npm run web:export
```

## Quality Checks

```sh
npx tsc --noEmit
npm run lint
npm test
```

## Notes

- For native release builds, use EAS Build. Changes to native config plugins require a new native build.
- The app is configured with Expo Router for navigation
- Background audio playback is enabled
- Deep linking is configured for `saibhajanstudio.s9veda.org`

## For Developers

Refer to [saimantrajapam](../saimantrajapam) for similar project patterns and structure.