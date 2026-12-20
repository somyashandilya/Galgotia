# Running everything locally (no hosted accounts)

Nothing here needs Supabase, Slack, Render or Vercel. Local stand-ins are separate tools and are never used by the production entry points.

1. Database: start PostgreSQL 16, then `DATABASE_URL=postgresql://postgres@127.0.0.1:5432/gu_dev scripts/db-reset.sh --seed` (local only; it refuses non-local hosts).
2. API: `DATABASE_URL=... JWT_SECRET=<32+ chars> AUTH_DEV_LOGIN=true SLACK_SERVICE_SECRET=<32+ chars> pnpm --filter @gu/api start`. `AUTH_DEV_LOGIN` stands in for Supabase Auth and is refused when `NODE_ENV=production`.
3. Student Portal and Admin Console: `VITE_API_URL=http://127.0.0.1:8787 VITE_AUTH_MODE=dev pnpm --filter @gu/student-portal exec vite` and the same for `@gu/admin-console`.
4. Worker: `DATABASE_URL=... pnpm dev:worker`. With no Slack bot token, `SLACK_SINK=file` writes each queued direct message to `.data/slack-sink.jsonl`. This shows what would be sent. It does not prove delivery to Slack.
5. Slack flows without Slack: `SLACK_SERVICE_SECRET=<same value as the API> pnpm slack:sim`. It runs the real Slack handlers against the real API and prints each screen as text. Commands: `home`, `click <action> [value]`, `fill block=value ...`, `close`, `cmd <text>`, `as <slackId>`.

Storage uses the local signed-URL driver (`STORAGE_DRIVER=local`).

## What these do not prove

The simulator and the file sink check our logic, not Slack's behaviour: message formatting limits, rate limits, signature verification, Socket Mode connectivity and real user identity are only verified in the Galgotias workspace once the Slack credentials are available.
