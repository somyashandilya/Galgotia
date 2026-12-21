# Running everything locally (no hosted accounts)

## Start, stop, use

```
pnpm install
pnpm dev:start          # start everything in the background (log: .data/dev-all.log), returns when it is ready
pnpm dev:stop           # stop everything
pnpm slack:sim          # the Slack simulator (text screens), in a second terminal
```

`pnpm dev:all` is the same startup in the foreground (Ctrl-C stops it). `pnpm dev:all --reset` drops and rebuilds the local database from the migrations and seed. `pnpm dev:all --check` only verifies prerequisites.

It creates the local database `gu_dev` when it does not exist (all 19 migration groups in order, then the synthetic seed), then starts the API, worker, Student Portal and Admin Console on the same database and API. It needs PostgreSQL 16 and `psql` on the PATH, Node 22 and pnpm. Default database: `postgresql://postgres@127.0.0.1:5432/gu_dev`; override with `DATABASE_URL` (for example `postgresql://$USER@127.0.0.1:5432/gu_dev` for a Homebrew PostgreSQL, whose superuser is your own account). Secrets are generated once into `.data/dev-secrets.json` (git-ignored) and never printed. The script refuses non-local databases and `NODE_ENV=production`.

| What | Address |
|---|---|
| Admin Console | http://127.0.0.1:5174 |
| Student Portal | http://127.0.0.1:5173 |
| API | http://127.0.0.1:8787 |
| Health check | http://127.0.0.1:8787/healthz |
| API description | http://127.0.0.1:8787/api/v1/openapi.json |
| Queued Slack messages (what the worker would send) | `.data/slack-sink.jsonl` |

### Test accounts (synthetic; development sign-in, no passwords)

On the sign-in screen of either app, pick the account from the list. All addresses end in `@placement-test.example`. The Admin Console takes only staff and the Student Portal only students; a token for one is refused by the other.

| Role | Sign-in name | Sees |
|---|---|---|
| Super Admin | `somya.sharma` | everything, user and permission administration, audit |
| Placement Manager | `manager.test` | all leads and opportunities, reports, team comparison; no user administration; publishes opportunities |
| Team Lead 1 | `team.lead.1` | Team 1 (coordinators A, B, C): approves leads, runs rounds |
| Team Lead 2 | `team.lead.2` | Team 2 (coordinators D, E) |
| Coordinators | `coordinator.a`, `.b`, `.c` (Team 1), `.d`, `.e` (Team 2) | only their own leads and opportunities |
| Students, eligible | `rahul.sharma`, `meera.joshi` (OPP-101, OPP-102), `priya.nair` (OPP-103) | can apply |
| Students, not eligible | `ananya.verma`, `rohan.kapoor`, `kabir.sethi`, `aditya.singh`, `pooja.yadav` | see why they are not eligible; cannot apply |
| Other students | `vikram.chauhan`, `sneha.reddy`, `arjun.malhotra`, `neha.gupta`, `siddharth.rao`, `ishita.bansal` | |

Seed content: 6 staff-owned leads in Team 1 and 5 in Team 2 across all statuses, opportunities OPP-101 to OPP-103 published and OPP-104 pending review, 14 students in Law, MBA and Technology.

### Slack simulator

`pnpm slack:sim` runs the real Slack handlers against the real API and database, so whatever you do there shows in the Admin Console and Student Portal and the reverse. It finds the API secret by itself when the stack was started with `pnpm dev:all` or `pnpm dev:start`. Members: `U0ADMIN` (Super Admin), `U0MANAGER`, `U0TEAMLD1`, `U0TEAMLD2`, `U0COORDA` to `U0COORDE`. Commands: `as U0TEAMLD1`, `home`, `click <action> [value]` (the action and value are shown in brackets on each screen), `fill key=value ...`, `close`, `cmd <text>`, `screen`, `quit`. Example: `home`, `as U0TEAMLD1`, `home`, then `click lead_approve <id from the screen>`.

The steps below are the same thing done by hand.

Nothing here needs Supabase, Slack, Render or Vercel. Local stand-ins are separate tools and are never used by the production entry points.

1. Database: start PostgreSQL 16, then `DATABASE_URL=postgresql://postgres@127.0.0.1:5432/gu_dev scripts/db-reset.sh --seed` (local only; it refuses non-local hosts).
2. API: `DATABASE_URL=... JWT_SECRET=<32+ chars> AUTH_DEV_LOGIN=true SLACK_SERVICE_SECRET=<32+ chars> pnpm --filter @gu/api start`. `AUTH_DEV_LOGIN` stands in for Supabase Auth and is refused when `NODE_ENV=production`.
3. Student Portal and Admin Console: `VITE_API_URL=http://127.0.0.1:8787 VITE_AUTH_MODE=dev pnpm --filter @gu/student-portal exec vite` and the same for `@gu/admin-console`.
4. Worker: `DATABASE_URL=... pnpm dev:worker`. With no Slack bot token, `SLACK_SINK=file` writes each queued direct message to `.data/slack-sink.jsonl`. This shows what would be sent. It does not prove delivery to Slack.
5. Slack flows without Slack: `SLACK_SERVICE_SECRET=<same value as the API> pnpm slack:sim`. It runs the real Slack handlers against the real API and prints each screen as text. Commands: `home`, `click <action> [value]`, `fill block=value ...`, `close`, `cmd <text>`, `as <slackId>`.

Storage uses the local signed-URL driver (`STORAGE_DRIVER=local`).

## What these do not prove

The simulator and the file sink check our logic, not Slack's behaviour: message formatting limits, rate limits, signature verification, Socket Mode connectivity and real user identity are only verified in the Galgotias workspace once the Slack credentials are available.

## Load test

`pnpm load` simulates people using the apps against a **local** API (it refuses any other address). Start the API on a scratch database with `AUTH_DEV_LOGIN=true`, then for example `LOAD_API=http://127.0.0.1:8790 node scripts/load-test.mjs --students 3000 --users 250 --seconds 45`. `--students` imports synthetic students first so each simulated student has their own sign-in; without it, students share sign-ins and hit the per-user rate limit (120 requests a minute), which is by design. It exits non-zero on any failed request or if the 95th percentile exceeds `--p95` (default 500 ms).
