# Development backlog

Single source of truth for work status. Updated in every PR. Last updated 20 Dec 2026 (drive rounds added).

## Pull requests awaiting the owner's approval (merge in this order)
1. #1 Admin Console staff notifications screen. CI passing.
2. #2 Admin Console lead management actions and applicant stage control. Based on #1 (merge #1 first). CI passing.
3. #3 Slack lead owner actions, application progress, `/placement search`. Independent. CI passing.
4. #4 Process docs (this file and `CLAUDE.md`).
5. #5 Drive rounds backend (migration 0015, API, tests). Independent of #1 to #3.
6. #6 Drive rounds screens. Stacked on #2 and #5 (merge those first). CI passing.
9. #9 Audit completeness test, user assignment notices (migration 0016), notification catalogue test. Stacked on #5.
10. #10 Lifecycle end-to-end tests (return, rejection, privacy). Stacked on #9.
12. #12 Accessibility pass (axe checks, contrast fix). Independent.
11. #11 Local Slack simulator, worker file sink, `docs/local-development.md`. Independent.
8. #8 OpenAPI 3.1 document, tests and `pnpm openapi`. Stacked on #5 (merge #5 first).
7. #7 Slack three-step opportunity editor with draft autosave. Merges cleanly with #3 (checked locally with both applied). Slack behaviour is tested against a recording stand-in, not live Slack.

## Completed (verified by tests in the repository or by CI)
- Database schema, RLS, workflow functions, migrations 0001 to 0014, synthetic seed. Read-only security check `scripts/verify-db.sh`.
- API: auth, scoping, workflow endpoints, uploads and signed URLs, audit export, idempotency.
- Admin Console (all screens listed in the blueprint except the items below), Student Portal (all pages), Slack app (App Home, lead, approval, conversion, opportunity review), worker.
- Slack retry idempotency keys derived from the Slack payload.
- GitHub repository and CI (verified live on GitHub Actions).

## Pending, in priority order
1. Placement drives: DONE in PRs #5 (database, API, tests) and #6 (Admin Console and Student Portal screens), awaiting review. Not yet covered: Slack screens for rounds, drive round CSV export.
2. Slack three-step opportunity editor with draft autosave: DONE in PR #7 (awaiting review). Remaining: Slack screens for drive rounds.
3. OpenAPI documentation: DONE in PR #8 (awaiting review). Regenerate with `pnpm openapi` after any route change; a test fails if it is stale.
4. Student Portal remaining items: audit each page against the wireframe and brief; announcements, drives and notifications completeness.
5. Admin Console remaining items: visual hierarchy tree, unassigned coordinators, system configuration controls, lead transfer from the UI, compare each screen with the wireframe.
6. Notifications completeness: DONE in PR #9 (found and fixed the missing user assignment notice).
7. Audit completeness: DONE in PR #9.
8. Full lifecycle end-to-end tests: DONE in PR #10 for return, rejection, privacy and role boundaries. Remaining: re-point applicant steps to the UI once #2 merges; a Slack-driven lifecycle run once the local simulator exists (item 9).
9. Local Slack event simulator and worker file sink: DONE in PR #11. Slack-driven lifecycle E2E on top of the simulator is still to do.
10. Accessibility: automated axe WCAG 2.1 A/AA checks on every screen plus contrast and focus fixes are DONE in PR #12. Manual keyboard and screen reader testing is still pending. University SSO adapter interface (placeholder remains until official details exist) and load check are still to do.

## Blocked (needs credentials or access; none of these is verified live)
| Item | Needs |
|---|---|
| Supabase migrations, security check, private bucket, Auth users | `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` visible to the `integration` workflow (they are not: the job sees only `github_token`) or a connected browser |
| Slack live tests in galgotias1, Socket Mode, role tests | `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `SLACK_SIGNING_SECRET`, real staff emails |
| Render (API, Slack, worker) | `RENDER_API_KEY` and network access to `api.render.com` |
| Vercel (Student Portal, Admin Console) | `VERCEL_TOKEN` and network access to `api.vercel.com` |
| Production end-to-end tests and health checks | All of the above |

## Test record
20 Dec 2026, local PostgreSQL 16 with PRs 1 to 3 combined: lint, typecheck, build and secret scan pass, 87 unit and integration tests pass, 21 browser tests pass. CI passes on each PR branch.
