#!/usr/bin/env bash
# Local only. Recreates the database from scratch: shim, migrations, optional seed.
set -euo pipefail
ROOT0="$(cd "$(dirname "$0")/.." && pwd)"; [ -z "${DATABASE_URL:-}" ] && [ -f "$ROOT0/.env" ] && export $(grep -E "^DATABASE_URL=" "$ROOT0/.env" | xargs)
: "${DATABASE_URL:?set DATABASE_URL (see .env.example)}"
case "$DATABASE_URL" in *supabase.co*|*pooler.supabase*) echo "Refusing to reset a hosted database"; exit 1;; esac
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${DATABASE_URL##*/}"; BASE="${DATABASE_URL%/*}"
psql "$BASE/postgres" -v ON_ERROR_STOP=1 -q -c "drop database if exists \"$DB\" with (force)" -c "create database \"$DB\""
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/local-shim.sql"
for f in "$ROOT"/packages/db/migrations/*.sql; do echo "migrate $(basename "$f")"; psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
[ "${1:-}" = "--seed" ] && for f in "$ROOT"/packages/db/seed/*.sql; do echo "seed $(basename "$f")"; psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
echo done
