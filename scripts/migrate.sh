#!/usr/bin/env bash
# Applies pending migrations to the database in DATABASE_URL and records them. Safe to re-run: applied files are skipped.
# Hosted (Supabase): run once with --seed against the demo project only. The seed is synthetic and the script asks for SEED_CONFIRM=yes.
# Never drops anything. The local-only shim (roles and auth stub) is NOT applied here: Supabase already provides them.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL in the environment (never in a file that is committed)}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "create table if not exists public.gu_migrations (name text primary key, applied_at timestamptz not null default now())"
for f in "$ROOT"/packages/db/migrations/*.sql; do
  n="$(basename "$f")"
  if [ "$(psql "$DATABASE_URL" -Atc "select count(*) from public.gu_migrations where name = '$n'")" = "0" ]; then
    echo "apply $n"; psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f" -c "insert into public.gu_migrations(name) values ('$n')"
  else echo "skip  $n"; fi
done
if [ "${1:-}" = "--seed" ]; then
  [ "${SEED_CONFIRM:-}" = "yes" ] || { echo "Seed data is synthetic and for the demo project only. Re-run with SEED_CONFIRM=yes"; exit 1; }
  for f in "$ROOT"/packages/db/seed/*.sql; do echo "seed $(basename "$f")"; psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f"; done
fi
echo done
