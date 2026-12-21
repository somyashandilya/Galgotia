# Running everything locally (no hosted accounts)

## One command

```
pnpm install
pnpm dev:all            # creates and seeds the local database gu_dev when it does not exist, then starts everything
pnpm dev:all --reset    # drop and rebuild the local database from migrations and seed
pnpm dev:all --check    # only verify prerequisites
```

It needs a local PostgreSQL 16 (default `postgresql://postgres@127.0.0.1:5432/gu_dev`, override with `DATABASE_URL`) and `psql` on the PATH. It starts the API on 8787, the Student Portal on 5173, the Admin Console on 5174 and the worker, prints the sign-in names to use and stops everything on Ctrl-C. Secrets are generated once into `.data/dev-secrets.json` (git-ignored) and never printed. The script refuses non-local databases and `NODE_ENV=production`.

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
