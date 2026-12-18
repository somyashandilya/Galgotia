# Galgotias Placement Platform

Slack Placement app for staff, Student Placement Portal, Super Admin Console, shared Fastify API, PostgreSQL schema with RLS, background worker. Synthetic data only.

See `docs/progress.md` for what is verified and what is blocked, `docs/assumptions.md` for decisions, and `docs/blueprint.md` for the approved design.

| Path | Contents |
|------|----------|
| `packages/db` | Migrations, seed, database tests |
| `packages/contracts` | Request schemas shared by API and clients |
| `packages/ui` | Shared styles, API client, small components |
| `apps/api` | Fastify API |
| `apps/admin-console`, `apps/student-portal` | Vite + React apps |
| `apps/slack-app` | Slack Bolt app |
| `apps/worker` | Outbox and reminder worker |
| `e2e` | Playwright tests |
| `slack` | App manifests for Socket Mode and HTTP mode |
