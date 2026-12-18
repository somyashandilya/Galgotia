# Build progress

Last verified run: 18 Dec 2026, on a local PostgreSQL 16. "Verified" means a test in this repository exercises it and passes. Hosted pieces could not be exercised from the build sandbox and are marked BLOCKED.

## Verified locally

| Area | Evidence |
|------|----------|
| Database schema, migrations 0001 to 0013, seed (9 staff, 2 teams, 3 departments, 11 leads, 4 opportunities, 14 students) | `pnpm test:db` |
| Row visibility per role, private leads, team scope, no write grants, no PUBLIC or anon function access | `visibility.test.ts`, `grants.test.ts` |
| Lead, approval, conversion, opportunity, publication and application workflows, EY Law and EY MBA independence | `workflow.test.ts`, `admin.test.ts` |
| API: authentication, forged and expired tokens, principal separation, idempotency, rate limits, uploads, signed URLs | `pnpm test:api` |
| Slack handlers (home, modals, approvals, conversion, opportunity edit, duplicate refusal, unlinked users) against the real API with a recording stand-in for Slack | `apps/slack-app/tests` |
| Worker: outbox delivery, retry and backoff, claim locking, deadline reminders, worker functions not callable by users | `apps/worker/tests` |
| Both frontends in a real browser: EY journey from lead to student application, permission toggles, audit export, every screen for every role, wrong-principal tokens | `pnpm e2e` (18 tests) |
| Lint, type checking (8 projects), production builds, secret scan | `pnpm lint`, `pnpm typecheck`, `pnpm -r build`, `pnpm secret-scan` |

## Verified against a real external service

| Item | Evidence |
|------|----------|
| GitHub private repository `namit-jpg/galgotias-placement` | Created, `main` pushed, remote HEAD equals local HEAD, 8 commits, 114 files at push time |
| GitHub Actions `ci` workflow | Run completed with conclusion success (lint, typecheck, DB/API/Slack/worker tests, build, secret scan, Playwright E2E on a fresh Postgres 16 service) |

## Access diagnosis (18 Dec 2026)

Checked from the build session: no Supabase, Render or Vercel connector is installed; the Slack connector in the session belongs to a different workspace and must not be used for Galgotias; Claude in Chrome is not connected; `api.supabase.com`, `slack.com`, `api.render.com` and `api.vercel.com` are refused by the session network allowlist; no related credential variables are set. No route to these services exists from this session until one of those changes.

## Route that works without a browser or sandbox network access

The manual `integration` workflow runs on GitHub's network. It migrates, verifies, creates the private bucket and synthetic auth users, and checks the Slack tokens. First dispatch on 18 Dec 2026 ran and failed at the first step with the message that environment secrets are missing (expected, so the guard works). It has never run against Supabase or Slack, so both stay BLOCKED. `supabase-setup.mjs` was exercised only against a local mock of the Supabase endpoints.

## Integration workflow runs (18 Dec 2026)

Runs against the `integration` environment on GitHub: every run failed at the presence check. A names-only diagnostic shows the job sees `github_token` only: no secrets and no variables are visible in `namit-jpg/galgotias-placement` or its `integration` environment. Nothing reached Supabase or Slack, so neither is verified.

Render prep: the Blueprint now installs dev dependencies (`--prod=false`, because `tsx` is a root devDependency and `NODE_ENV=production` would have skipped it) and pins Node 22.

## BLOCKED (implemented, not verified, needs credentials or accounts)

| Item | What is missing |
|------|-----------------|
| Supabase Auth sign-in and JWKS verification | Supabase project, URL, anon key, JWKS URL |
| Supabase Storage driver | Service-role key and bucket |
| Hosted database, migrations and RLS on Supabase | Connection string |
| Slack app in galgotias1.slack.com (OAuth scopes, Block Kit rendering, Socket Mode and HTTP mode, DMs from the worker) | App created from `slack/manifest.*.yaml`, bot token, signing secret, app token, the nine staff Slack member emails matching the seeded or real staff emails |
| Render deployment (`render.yaml`) and Vercel deployment (`vercel.json` in each app) | Account access |

## Not built

- OpenAPI document (routes are validated by zod schemas in `packages/contracts`).
- A staff notifications screen in the Admin Console (notifications are delivered in Slack and stored in the database).
- University SSO (a placeholder entry is returned by `/api/v1/auth/providers`).
- Load testing and a formal accessibility audit. Controls are labelled and keyboard reachable, but this has not been audited.

## Running locally

1. `pnpm install`
2. Start PostgreSQL 16, copy `.env.example` to `.env`, set `DATABASE_URL`, then `pnpm db:reset`.
3. API: `pnpm --filter @gu/api start` with `AUTH_DEV_LOGIN=true` and a random `JWT_SECRET`.
4. Frontends: `pnpm --filter @gu/student-portal dev` (5173) and `pnpm --filter @gu/admin-console dev` (5174).
5. Tests: `pnpm test`, then `pnpm e2e`.
