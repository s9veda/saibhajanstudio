#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/scripts/app-env.mjs" \
  .prod.vars \
  --platform web \
  --require EXPO_PUBLIC_API_URL,EXPO_PUBLIC_SAICOMMONS_API_URL,EXPO_PUBLIC_SAICOMMONS_API_KEY \
  npm --prefix "$ROOT/src" run export:web -- "$@"
