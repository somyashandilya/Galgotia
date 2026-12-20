# Galgotias University Placement Management Platform

Three applications on one API and one PostgreSQL database: a Slack app for placement staff, a Student Placement Portal and a Super Admin Console. Requirements and decisions live in `docs/blueprint.md` and `docs/assumptions.md`; the approved behaviour and look are in `docs/wireframe-prototype/`. Work status lives in `docs/development-backlog.md`. Read those before changing anything. Do not ask the owner to repeat requirements.

## Architecture (do not change without a documented reason)
- pnpm workspace. TypeScript throughout. `packages/db` (SQL migrations, seed, DB tests), `packages/contracts` (zod schemas), `packages/ui` (shared React pieces), `apps/api` (Fastify 5), `apps/admin-console` and `apps/student-portal` (Vite + React; Next.js in the blueprint was replaced, see assumption A1), `apps/slack-app` (Bolt), `apps/worker` (notification outbox), `e2e` (Playwright).
- Application tables are in the `app` schema. Every table has RLS. All writes go through SECURITY DEFINER `app.fn_*` functions that check role, scope and permission, write, audit and queue notifications. No table write grants for signed-in roles. New functions are not executable by PUBLIC (global default privilege revoke in 0001; migration 0014 narrows older ones). `packages/db/tests/grants.test.ts` enforces an allowlist.
- The API opens a transaction per request as the `authenticated` role with JWT claims; role and team are re-read from tables on every call. Hidden and missing records return identical NOT_FOUND bodies.
- Auth: bearer JWT (HS256 secret locally, JWKS for Supabase), Slack service credential (HMAC) for the Slack app, dev login only when `AUTH_DEV_LOGIN=true` and never in production. Storage: local driver for development, Supabase driver for production. Mocks and local drivers must stay behind configuration and never be the production path.
- Hierarchy and privacy rules are mandatory: a coordinator sees only their own leads; a Team Lead sees their team's leads; the Manager and Super Admin see all; a shared company record never exposes private engagement data; duplicates are decided on company + department + academic year excluding rejected.

## Commands
`pnpm lint`, `pnpm typecheck`, `pnpm vitest run` (needs `DATABASE_URL_TEST`), `pnpm -r --if-present build`, `pnpm secret-scan`, `pnpm e2e` (needs `E2E_DATABASE_URL`; uses Chrome). Local Postgres 16: see `README.md`. Hosted databases: `scripts/migrate.sh` (idempotent, never drops) and `scripts/verify-db.sh` (read-only).

## Rules
- Synthetic data only. Never commit secrets or put service-role keys or database URLs in frontend code. Never print secrets.
- Never mark a feature done because a screen exists. Done means implemented, enforced in the database and API where it concerns permissions, covered by a test that passes, and recorded in the backlog.
- Never claim a Supabase, Slack, Render or Vercel integration or deployment works without a test against the real service. Until then it is BLOCKED in the backlog.
- Do not rebuild what exists. Inspect first. Do not change working code without a defect or a requirement.
- Small, reviewable changes: one feature branch and one PR per task, signed commits, never force-push `main`, never merge without the owner's approval. A PR that depends on another says so and is based on it.
- Run lint, typecheck, unit and integration tests, browser tests and the secret scan before opening a PR. Wait for CI.
- Dates use the dd MMM yyyy format in anything the owner reads.

## Autonomous process
1. Open `docs/development-backlog.md`, take the top unblocked task.
2. Inspect what exists, implement it completely (migration if needed, API, UIs, Slack if relevant), add tests, run everything.
3. Update the backlog in the same PR (move the item, note the evidence), open a PR, report exact changes.
4. Move to the next independent task without waiting for a new prompt. Stop and ask only for: a business decision that cannot be inferred from the blueprint, approval to merge or another consequential action, or credentials and access that are genuinely required. Collect such needs into one request.
