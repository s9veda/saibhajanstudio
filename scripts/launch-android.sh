#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/scripts/app-env.mjs" .dev.vars --platform android npm --prefix "$ROOT/src" run android -- "$@"
