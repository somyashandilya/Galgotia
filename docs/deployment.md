# Deployment guide and readiness

Status on 21 Dec 2026: nothing below has been run against a hosted service. Every step marked BLOCKED needs access that is not available to the build environment. This file lists what to do and what each step needs; it does not claim that any hosted service works.

See `docs/access-checklist.md` for the exact secrets, where each is set and the steps that need you, and `docs/decisions.md` for the two open business decisions (university sign-in and student data). `pnpm load` runs the local load test and `scripts/prod-smoke.mjs` the read-only post-deployment checks.

## What runs where

| Part | Host | Config in the repository | State |
|---|---|---|---|
| PostgreSQL, Auth, private document bucket | Supabase project `tczwnlyuvofuyrcgmdfr` | `packages/db/migrations`, `scripts/migrate.sh`, `scripts/verify-db.sh`, `scripts/supabase-setup.mjs` | BLOCKED |
| API (Fastify) | Render web service `gu-placement-api` | `render.yaml` | BLOCKED |
| Slack app (HTTP mode) | Render web service `gu-placement-slack` | `render.yaml`, `slack/manifest.http.yaml` | BLOCKED |
| Notification worker | Render background worker `gu-placement-worker` | `render.yaml` | BLOCKED |
| Student Portal, Admin Console | Vercel (two projects) | `apps/*/vercel.json` | BLOCKED |
| Slack workspace | `https://galgotias1.slack.com`, app "Galgotias Placement Assistant" (`A0CD65U0UGZ`) | manifests in `slack/` | BLOCKED |

The database is never exposed publicly. Only the API and the worker hold the database connection string. The browser apps hold public values only.

## Release by GitHub Actions

`.github/workflows/release.yml` is the production path once the accounts exist (written and linted, not yet run against the real services). Manual, environment `production`, owner as required reviewer. Input `scope`:

- `plan` (default): checks that the commit is on `main` and its `verify` CI job passed, checks that every secret and variable the scope needs is present (names only), checks the Supabase project ref against `SUPABASE_PROJECT_REF`, and lists pending migrations. Changes nothing.
- `database`: the plan, then `scripts/migrate.sh` (idempotent, never drops, never seeds, `GU_ENV=production` makes `--seed` refuse), `scripts/verify-db.sh` (read-only) and `scripts/supabase-setup.mjs --bucket-only` (private bucket only, no users).
- `services`: Render deploy hooks for the API, Slack app and worker pinned to the released commit; `scripts/wait-for-deploy.mjs` waits until `/healthz` on the API and Slack app reports that commit; two `vercel build --prod` and `vercel deploy --prebuilt --prod` steps; then `scripts/prod-smoke.mjs`.
- `full`: `database`, then `services`.

The worker has no health endpoint, so the run confirms only that its deploy started. Rollback: redeploy the previous commit with `services`; migrations are forward-only, so a migration that must be undone is a new migration. The exact secrets and variables are in `docs/access-checklist.md`.

## Order of work (manual route)


1. **Database.** With `DATABASE_URL` set in your shell (not in a file), run `scripts/migrate.sh`. It applies the numbered migrations once each, records them, and never drops anything. Then run `scripts/verify-db.sh`, which is read-only and fails if any application table lacks row-level security, if a signed-in role has a direct write grant, if anon or PUBLIC has table grants or can execute application functions, if a SECURITY DEFINER function has no fixed search_path, or if the worker functions are executable by signed-in users. Seed data is synthetic and for the demo project only: `SEED_CONFIRM=yes scripts/migrate.sh --seed`.
2. **Storage and sign-in users.** `scripts/supabase-setup.mjs` creates the private `student-documents` bucket and synthetic Auth users. It needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL`, and `EXPECTED_PROJECT_REF=tczwnlyuvofuyrcgmdfr` stops it from touching any other project. It never changes an existing user or bucket.
3. **API on Render.** Create the Blueprint from `render.yaml`. Enter the secrets in the Render dashboard (they are `sync: false`, so no value is stored in Git). Confirm `GET /healthz` returns `{"ok":true,"commit":"<sha>"}`. The API refuses to start in production with `AUTH_DEV_LOGIN=true` or `STORAGE_DRIVER=local`.
4. **Slack app.** Install from `slack/manifest.http.yaml` into `galgotias1.slack.com` only, set the request URL to the Render service, and add the bot token and signing secret in Render. The app refuses to start in any other workspace (`SLACK_WORKSPACE_URL`). Link the nine real staff emails to Slack members before the first live test.
5. **Worker on Render.** It sends queued notifications from the outbox. Set `SLACK_BOT_TOKEN` on it. The local file sink (`SLACK_SINK=file`) is refused when `NODE_ENV=production`.
6. **Frontends on Vercel.** Two projects, root directories `apps/student-portal` and `apps/admin-console`. Set `VITE_API_URL`, `VITE_AUTH_MODE=supabase`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The anon key is public by design; the service-role key must never be set on Vercel. Add both Vercel origins to `CORS_ORIGINS` on the API.
7. **Production checks.** Run the browser tests against the hosted URLs (see below), then the manual Slack role test with real staff accounts.

## Environment variables

See `.env.example` for the full list with comments. Secrets that exist only in the host's dashboard: `DATABASE_URL`, `JWT_SECRET` or `JWKS_URL`, `SLACK_SERVICE_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`. `SLACK_SERVICE_SECRET` must be identical on the API and the Slack app. Generate new values for production; any credential that was ever pasted into a chat is treated as compromised and must be rotated first.

## Network access the build environment would need

Only these official endpoints, and only for the steps above: the Supabase project host and its pooler (`tczwnlyuvofuyrcgmdfr.supabase.co`, the pooler host shown in the project's connection settings), `api.render.com` and `*.onrender.com`, `api.vercel.com` and `*.vercel.app`, `slack.com` and `galgotias1.slack.com`. Nothing broader.

## What is verified today, and what is not

Verified locally on PostgreSQL 16 and in GitHub Actions `verify`: migrations, row-level security and grants, all database functions, the API, the Slack handlers against a local simulator, both web apps in a real browser, accessibility checks, the secret scan.

Not verified: any hosted Supabase, Slack, Render or Vercel behaviour. In particular untested against the real services: JWKS sign-in, the private bucket and signed URLs, Slack Socket and HTTP delivery, request signing, rate limits, the worker sending real messages, CORS between the Vercel origins and the API, and production performance.

## Known gaps before go-live

- University sign-in (SSO) is not built. Students and staff sign in through Supabase Auth with accounts matched by email. If the university requires its identity provider, an adapter is needed; this is a business decision.
- Student records are expected from the university. Import is disabled in production by design, so a data feed or a one-off import under supervision must be agreed.
- Manual screen reader testing has not been done. Automated axe checks and keyboard tests pass.
- The load test (`pnpm load`) has only been run locally against a seed-sized database on one machine. A run against the hosted services with realistic data volume has not been done.
- Branch protection settings on `main` could not be read from this environment.
