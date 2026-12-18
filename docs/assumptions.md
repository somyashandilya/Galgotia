# Assumptions and deviations

Decisions made while building, recorded so they can be reviewed. None of them change an approved rule.

| # | Area | Decision |
|---|------|----------|
| A1 | Frontends | Vite + React single-page apps instead of Next.js. Both apps are static client code talking to the shared API, so server rendering added nothing. Hosted on Vercel as static builds. |
| A2 | Database | Every table has RLS enabled but not forced. Workflow functions are SECURITY DEFINER and owned by the migration owner, so they bypass RLS by design and enforce role, team scope and permission themselves. Signed-in roles have SELECT through RLS only and no write grants at all. |
| A3 | Seed | No draft or returned lead or opportunity is seeded. Those states are created by the tests and the end-to-end journey. EY is intentionally not seeded. |
| A4 | Auth | Local development uses `POST /api/v1/dev/login` (synthetic accounts only). It is refused when `NODE_ENV=production`. Hosted auth is Supabase Auth with JWT verification through `JWKS_URL`. The role is always read from the database, never from the token. |
| A5 | Email | Stored as lowercase text with a check constraint instead of citext. |
| A6 | Documents | PDF only (magic-byte check), 5 MB maximum, private bucket, 60 second signed URLs. |
| A7 | Notifications | A staff notification is queued for Slack only if the person is linked to Slack at the moment it is created. Earlier ones stay in-app. Students receive in-app notifications only. |
| A8 | Slack identity | The Slack app calls the API with an HMAC service credential. Before a Slack member is linked it acts as the nil gateway identity, which may call `resolve-user` and nothing else. After that every call acts as the resolved staff user, so database rules apply exactly as in the Admin Console. Linking is by Slack email matching an active staff email, and a Slack id already linked to someone else is refused. |
| A9 | Slack opportunity form | The Slack edit form covers the core fields and eligibility numbers. Course-level selection and required documents are adjusted in the Admin Console. All courses of the chosen departments are eligible by default. |
| A10 | Student import | `fn_import_students` exists for synthetic test data and is blocked in production. Real student records need a data-sharing arrangement with the university first. |
| A11 | Deadline reminders | One in-app reminder per eligible student who has not applied, `deadline_reminder_days` days before the deadline (default 3). |
| A12 | Admin Console scope | Leads are created in Slack. The Admin Console reads them and offers approval, return, rejection, conversion request and conversion, plus opportunity editing and review. |
| A13 | Browser tests | Playwright runs against system Chrome locally (`channel: chrome`) and Chromium in CI. |
