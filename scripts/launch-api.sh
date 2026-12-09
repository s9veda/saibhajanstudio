#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ ! -f env/.dev.vars || ! -r env/.dev.vars ]]; then
  echo "A readable env/.dev.vars is required." >&2
  exit 1
fi

env_files=(--env-file "$ROOT/env/.dev.vars")
if [[ -e env/.dev.vars.api ]]; then
  if [[ ! -f env/.dev.vars.api || ! -r env/.dev.vars.api ]]; then
    echo "env/.dev.vars.api must be a readable file." >&2
    exit 1
  fi
  env_files+=(--env-file "$ROOT/env/.dev.vars.api")
fi
exec npx wrangler dev --config src/api/wrangler.jsonc "${env_files[@]}" "$@"
