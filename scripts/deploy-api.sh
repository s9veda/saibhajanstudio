#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

for arg in "$@"; do
  case "$arg" in
    --secrets-file|--secrets-file=*)
      echo "deploy-api.sh uses env/.prod.vars; do not pass --secrets-file." >&2
      exit 1
      ;;
  esac
done

for arg in "$@"; do
  case "$arg" in
    --dry-run|-h|--help)
      exec npx wrangler deploy --config src/api/wrangler.jsonc "$@"
      ;;
  esac
done

if [[ ! -f env/.prod.vars || ! -r env/.prod.vars ]]; then
  echo "A readable env/.prod.vars is required." >&2
  exit 1
fi

secrets="$(node -e '
  const { readFileSync } = require("node:fs");
  const { parseEnv } = require("node:util");
  const values = parseEnv(readFileSync("env/.prod.vars", "utf8"));
  try {
    Object.assign(values, parseEnv(readFileSync("env/.prod.vars.api", "utf8")));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error(`Cannot read env/.prod.vars.api: ${error.message}`);
      process.exit(1);
    }
  }
  for (const name of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN"]) {
    if (!values[name]?.trim()) {
      console.error(`env/.prod.vars and its API overrides must define a nonempty ${name}.`);
      process.exit(1);
    }
  }
  const api = Object.fromEntries(
    [
      "TURSO_DATABASE_URL",
      "TURSO_AUTH_TOKEN",
      "ALLOWED_ORIGINS",
      "ACCOUNT_CLEANUP_SECRET",
      "SAICOMMONS_API_URL",
      "SAICOMMONS_API_KEY",
      "MEDIA_PUBLIC_BASE_URL",
      "EXPO_PUBLIC_SAICOMMONS_API_URL",
      "EXPO_PUBLIC_SAICOMMONS_API_KEY",
    ]
      .filter((name) => values[name] !== undefined)
      .map((name) => [name, values[name]])
  );
  process.stdout.write(JSON.stringify(api));
')"
printf '%s' "$secrets" | npx wrangler deploy --config src/api/wrangler.jsonc --secrets-file /dev/stdin "$@"
