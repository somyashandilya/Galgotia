# Development backlog

Single source of truth for work status. Updated in every PR. Last updated 21 Dec 2026.

## Pull requests awaiting the owner's approval
Proposed merge order (verified 21 Dec 2026 by merging all 12 branches in this order into `integration/stack`; two trivial conflicts in `package.json` scripts and dev dependencies, `pnpm-lock.yaml` regenerated; whole stack passes lint, typecheck, secret scan, 125 unit, database and API tests and 31 browser tests):

| Order | PR | Content | Base |
|---|---|---|---|
| 1 | #4 | Process docs (`CLAUDE.md`, this file) | main |
| 2 | #1 | Admin Console staff notifications screen | main |
| 3 | #2 | Admin lead actions and applicant stage control | main (includes #1 changes, merge #1 first) |
| 4 | #5 | Drive rounds backend (migration 0015, API, tests) | main |
| 5 | #6 | Drive rounds screens (Admin Console, Student Portal) | #2 branch, includes #5 |
| 6 | #3 | Slack lead owner actions, applicant progress, `/placement search` | main |
| 7 | #7 | Slack three-step opportunity editor with draft autosave | main |
| 8 | #8 | OpenAPI 3.1 document and tests | #5 branch |
| 9 | #9 | Audit completeness, user assignment notices (0016), notification catalogue test | #5 branch |
| 10 | #10 | Lifecycle end-to-end tests | #9 branch |
| 11 | #11 | Local Slack simulator, worker file sink, local development guide | main |
| 12 | #12 | Accessibility pass | main |
| 13 | #13 | `pnpm dev:all` one-command local startup | integration/stack |
| 14 | #14 | Slack drive rounds, attendance, results, final selection; Home lists published and returned opportunities; full lifecycle test through Slack | integration/stack |
| 15 | #15 | Wireframe gaps, dialog focus management, skip links, keyboard tests | #14 branch |
| 16 | #16 | Student administration (directory, record, activate or deactivate) and audited CSV exports | #15 branch |
| 17 | #17 | Schema audit: 13 missing foreign key indexes (migration 0018) and a schema hygiene test | #16 branch |
| 18 | #18 | Deployment guide and readiness list (documentation only) | #17 branch |
| 19 | #19 | Drive round CSV export (attendance and results), migration 0019 | #18 branch |
| 20 | #20 | Combined Slack, Admin Console and Student Portal browser test; load test; concurrency tests; access checklist; decisions; production smoke checks | #19 branch |

After #11 and #12 are merged, `package.json` needs a trivial conflict resolution (both add entries next to the entries from #8). PRs based on another PR branch are retargeted to `main` when their base merges. Later work is stacked on `integration/stack` and will be rebased onto `main` once the above are merged.

## Completed (verified by tests in the repository or by CI)
- Database schema, RLS, workflow functions, migrations 0001 to 0014, synthetic seed. Read-only security check `scripts/verify-db.sh`.
- API: auth, scoping, workflow endpoints, uploads and signed URLs, audit export, idempotency.
- Admin Console (all screens listed in the blueprint except the items below), Student Portal (all pages), Slack app (App Home, lead, approval, conversion, opportunity review), worker.
- Slack retry idempotency keys derived from the Slack payload.
- GitHub repository and CI (verified live on GitHub Actions).

## Pending, in priority order
1. Placement drives: DONE in PRs #5 (database, API, tests) and #6 (Admin Console and Student Portal screens), awaiting review. Slack screens for rounds: DONE in PR #14. Applicant, lead, student and department report CSV exports are DONE in PR #16; the drive round export is DONE in PR #19.
2. Slack three-step opportunity editor with draft autosave: DONE in PR #7 (awaiting review). Slack drive round screens are in PR #14.
3. OpenAPI documentation: DONE in PR #8 (awaiting review). Regenerate with `pnpm openapi` after any route change; a test fails if it is stale.
4. Student Portal against the wireframe: DONE in PR #15 (screen-by-screen comparison; added the profile completion checklist and Clear filters; everything else in the wireframe was already present, including eligibility breakdown, documents, applications timeline, drives and rounds). Differences that are deliberate: the wireframe's Demo role switcher and Advance stage buttons are prototype-only.
5. Admin Console against the wireframe: DONE in PR #15 (added Overview leads by department and team, the reporting hierarchy tree, Unassigned coordinators with assignment). Wireframe screens User Directory plus Role Assignment, Team Configuration plus Hierarchy, Permissions and System configuration are covered by Users, Teams and hierarchy, Roles and permissions and Settings. Still open: lead transfer from the UI exists under Users; no further wireframe gaps known.
6. Notifications completeness: DONE in PR #9 (found and fixed the missing user assignment notice).
7. Audit completeness: DONE in PR #9.
8. Full lifecycle end-to-end tests: DONE in PR #10 for return, rejection, privacy and role boundaries. Remaining: re-point applicant steps to the UI once #2 merges; the Slack-driven lifecycle run is DONE in PR #14.
9. Local Slack event simulator and worker file sink: DONE in PR #11. One-command local startup `pnpm dev:all`: DONE (see `docs/local-development.md`; unit-tested guards, start and stop verified by hand on 21 Dec 2026). Slack-driven lifecycle test on the simulator: DONE in PR #14.
10. Accessibility: automated axe WCAG 2.1 A/AA checks on every screen plus contrast and focus fixes are DONE in PR #12. Keyboard behaviour is covered by real key-press browser tests in PR #15 (skip link, Tab and Enter navigation, dialog focus trap, Escape, focus return, keyboard-only apply); this found and fixed dialogs that did not take or return focus. Screen reader testing by a person is still pending. University SSO adapter interface (placeholder remains until official details exist) and load check are still to do.

11. Student administration and exports: DONE in PR #16 (migration 0017). Super Admin and Manager read the student directory (search, department, graduation year, status) and a student record without storage paths; only the Super Admin deactivates or reactivates an account (audited; applications are kept; a deactivated student cannot sign in). Server-side CSV exports for leads (caller's own scope), applicants, students and the department report are audited as `export.*` and guard against spreadsheet formulas. Student import stays disabled in production by design (records come from the university). Import now reports real counts.

12. Schema audit (item A): DONE in PR #17. Every table already had a primary key and row-level security. 13 foreign keys used in joins, filters, RLS predicates or cascades had no index; migration 0018 adds them (additive, `if not exists`). `packages/db/tests/indexes.test.ts` keeps this from regressing. Audit-actor columns are deliberately not indexed.

13. Deployment guide and readiness list: DONE in `docs/deployment.md` (steps, required secrets by name, exact hosts, verified and unverified areas, known gaps). Nothing in it has been run against a hosted service.

14. Combined lifecycle test: DONE in PR #20 (`e2e/combined.spec.ts`). One run, one API and database: a lead created in Slack is approved in the Admin Console and seen as approved in Slack; a student applies in the Student Portal and the applicants appear in Slack and the Admin Console; rounds, attendance, results and final selection run in Slack appear in the Student Portal (rounds, Selected, notifications) and the Admin Console. Slack is the local simulator, so delivery by Slack itself is not covered.
15. Load test: DONE in PR #20 (`pnpm load`, `scripts/load-test.mjs`). Local PostgreSQL, 3,014 students, 250 simulated students plus 5 staff at a human pace for 45 s: 11,377 requests, 246 per second, 0 failures, worst 95th percentile 57 ms. Limits: lead and opportunity tables are seed-sized, only reads are load tested, and the API and database shared one machine. Concurrent writes are covered by tests (ten parallel applications create one; four parallel approvals record one decision). The API's own per-user rate limit (120 a minute) held.
16. Access checklist and business decisions: prepared in `docs/access-checklist.md` and `docs/decisions.md`. Production smoke checks: `scripts/prod-smoke.mjs` and the manual `production-smoke.yml` workflow, tested locally against a development API for the API-side checks only. The page and header checks against Vercel have not been run.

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
