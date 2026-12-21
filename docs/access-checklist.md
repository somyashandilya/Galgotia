# Access checklist for going live

Prepared 21 Dec 2026. This is the one list of everything that has to be provided or decided before Supabase, Slack, Render and Vercel can be set up and tested. Nothing here has been done. No secret value should ever be typed into a chat: each one goes into the place named in the "Where" column, directly in that service's own screen.

## The shortest route

The build environment cannot reach Supabase, Slack, Render or Vercel, but GitHub Actions runners can. So the plan is to keep the build environment limited to GitHub and run every live step as a GitHub Actions workflow that reads secrets from the repository. That means you do not need to open network access for the build environment at all, and the hosts in the last section are only needed if you prefer the build environment to call those services directly.

Workflows in the repository, all manual and all using a protected GitHub environment: `integration.yml` (environment `integration`: migrate, security check, synthetic seed, private bucket and synthetic users, Slack smoke test), `release.yml` (environment `production`: plan, migrate, deploy to Render and Vercel, wait for health, smoke checks) and `production-smoke.yml` (environment `production`: read-only health and security checks on the deployed URLs). They are written and linted but none has run against the real services yet, so each is BLOCKED until the items below exist.

## A. GitHub (needed first, unblocks the rest)

| Item | Detail |
|---|---|
| Approve the merges | Approve the 20 PRs in this session, or merge them yourself through GitHub in the order #4, #1, #2, #5, #6, #3, #7, #8, #9, #10, #11, #12, #13 to #19, then #20. After each merge, the next PR in a stack must be retargeted to `main` (GitHub offers this automatically when the base branch is deleted on merge). `docs/development-backlog.md` holds the same order. |
| Make the secrets visible to workflows | The `integration` workflow reported seeing only `github_token`. Please check these in Settings, Secrets and variables, Actions: (1) the secrets were added under **Actions**, not Dependabot or Codespaces; (2) they are saved as **Environment secrets in `integration`** or as Repository secrets, and the repository is `namit-jpg/galgotias-placement`; (3) the `integration` environment does not restrict deployment branches to a branch the workflow is not running from. If it is still hidden, a screenshot of the Secrets page (names only) is enough for me to diagnose. |
| Create the `production` environment | Settings, Environments, New environment, name `production`. Add yourself as **Required reviewer** so each release waits for your approval. Restrict deployment branches to `main`. Then add the secrets and variables listed in sections B, D and E under this environment (the exact names are repeated in the header of `.github/workflows/release.yml`). |

## B. Supabase (project `tczwnlyuvofuyrcgmdfr`)

| Secret or variable | Where | Used by |
|---|---|---|
| `DATABASE_URL` (connection string; use the **direct** or **session pooler** string (port 5432) from Supabase, Project settings, Database. It must contain the project ref, otherwise the workflows refuse to run. Do not use the transaction pooler (port 6543) for migrations) | GitHub environment `integration` (secret); Render API service and worker (secret) | migrations, API, worker |
| `SUPABASE_URL` | GitHub `integration` (secret); Render API (value) | storage, setup script |
| `SUPABASE_SERVICE_ROLE_KEY` | GitHub `integration` (secret); Render API (secret). Never on Vercel. | private bucket, signed URLs |
| `JWKS_URL` = `https://tczwnlyuvofuyrcgmdfr.supabase.co/auth/v1/.well-known/jwks.json` (asymmetric signing keys, preferred), or `JWT_SECRET` (the legacy HS256 secret, 32+ characters) if the project still uses it; one of the two is required in production | Render API | verifying sign-in tokens |
| `JWT_ISSUER` = `https://tczwnlyuvofuyrcgmdfr.supabase.co/auth/v1` (optional, recommended) | Render API (value) | rejects tokens from any other issuer |
| `SUPABASE_URL` and `SUPABASE_ANON_KEY` as `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Vercel, both projects (public values) | browser sign-in |
| `SUPABASE_PROJECT_REF` (variable) | GitHub `production` (required, no default) and `integration` (optional) | guard: the scripts stop if the project differs |
| `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secrets) | GitHub `production` as well as `integration` | `release.yml` migrations, security check, private bucket |

Your steps: create or confirm the database password; copy the values above into the places listed; confirm the project is the demo project (the seed is synthetic and only for it). Then I run the `integration` workflow: migrations (0001 to 0019), the read-only security check, the synthetic seed, the private `student-documents` bucket and synthetic Auth users.

## C. Slack (workspace `galgotias1.slack.com`, app "Galgotias Placement Assistant", App ID `A0CD65U0UGZ`)

| Secret or variable | Where | Used by |
|---|---|---|
| `SLACK_BOT_TOKEN` | GitHub `integration` (secret); Render Slack service and worker (secret) | sending and reading |
| `SLACK_SIGNING_SECRET` | Render Slack service (secret) | verifying requests from Slack |
| `SLACK_APP_TOKEN` (scope `connections:write`) | GitHub `integration` (secret), only for the Socket Mode smoke test | live test |
| `SLACK_SERVICE_SECRET` (new random value, 32+ characters, the same on both) | Render API and Render Slack service (secret) | API and Slack app trust each other |
| `SLACK_WORKSPACE_URL` = `https://galgotias1.slack.com/` | Render Slack service (value) | the app refuses to start in any other workspace |
| `API_URL` | Render Slack service (value) | where the Slack app reaches the API |

Your steps: in the Slack app settings for `A0CD65U0UGZ`, apply the manifest in `slack/manifest.http.yaml` after replacing the placeholder host with the Render Slack service URL (event, interactivity and slash command request URLs). Install it to the workspace, copy the bot token and signing secret into the places above. Provide the real work emails of the nine staff members (Super Admin, Manager, two Team Leads, five coordinators) so I can link them by email; the seed currently uses synthetic `@placement-test.example` addresses. The Slack connector available in this session belongs to a different workspace and is deliberately not used.

## D. Render (API, Slack service, worker)

| Item | Where |
|---|---|
| `RENDER_DEPLOY_HOOK_API`, `RENDER_DEPLOY_HOOK_SLACK`, `RENDER_DEPLOY_HOOK_WORKER` | GitHub `production` environment (secrets). In Render: each service, Settings, Deploy Hook, copy the URL. These let `release.yml` deploy an exact commit without a Render API key |
| `API_BASE_URL`, `SLACK_BASE_URL` | GitHub `production` environment (variables): the https service URLs, no trailing slash. `release.yml` waits until `/healthz` on each reports the commit it deployed |
| Blueprint | New, Blueprint, connect the GitHub repository, select `render.yaml`. It creates `gu-placement-api`, `gu-placement-slack` and `gu-placement-worker` |
| Secrets for the three services | Enter in Render's dashboard: the values marked `sync: false` in `render.yaml` (`DATABASE_URL`, `JWKS_URL`, `JWT_SECRET` if used, `SLACK_SERVICE_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGINS`, `PUBLIC_API_URL`, `API_URL`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`). Optional on the API: `RATE_LIMIT_PER_MINUTE` (default 120 requests per person per minute) |
| `CORS_ORIGINS` | the two Vercel URLs, comma separated |

Your steps: connect GitHub to Render, create the Blueprint, paste the secrets. The health check is `GET /healthz` on the API service URL. Note the plan: `render.yaml` uses the `starter` plan for all three.

## E. Vercel (Student Portal, Admin Console)

| Item | Where |
|---|---|
| `VERCEL_TOKEN` | GitHub `production` environment (secret). Create it under Vercel, Account settings, Tokens, scoped to the team |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_STUDENT`, `VERCEL_PROJECT_ID_ADMIN` | GitHub `production` environment (variables; not secret). Found in each Vercel project, Settings, General, and the team settings |
| `STUDENT_PORTAL_URL`, `ADMIN_CONSOLE_URL` | GitHub `production` environment (variables): the final https URLs |
| Two projects | Import the repository twice: root directory `apps/student-portal` and `apps/admin-console`, with **Include files outside of the root directory** switched on (the install command runs from the repository root). Each has a `vercel.json` already. Turn off automatic Git deployments if you want `release.yml` to be the only way to deploy |
| `VITE_API_URL` (the Render API URL), `VITE_AUTH_MODE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Vercel, each project, Production environment |

Your steps: import the two projects, set the four values. Then add the two resulting `*.vercel.app` URLs to `CORS_ORIGINS` on Render and redeploy the API.

## F. Order of your steps

1. Approve or perform the 20 merges (A). The release workflow refuses any commit that is not on `main`.
2. Create the `production` environment and put the Supabase values in it (A, B). Run **release** with scope `plan`: it checks the commit, the secrets (names only) and the project ref, and lists the migrations that would run. Nothing changes.
3. Create the Render Blueprint, enter its secrets (C, D), copy the three deploy hooks and the two service URLs into the `production` environment.
4. Apply the Slack manifest and install the app (C). Then I run the `integration` Slack smoke test.
5. Import the two Vercel projects (E), then set the Vercel and URL values in the `production` environment and add both URLs to `CORS_ORIGINS` on Render.
6. Run **release** with scope `full`. It applies migrations, runs the security check, ensures the private bucket, deploys, waits for each service to report the released commit, then runs the smoke checks. It never loads seed data, never creates test users and never imports students.
7. I report the results and, once the URLs are live, the synthetic test credentials. Production sign-in is decided in `docs/decisions.md`.

## G. Network hosts (only if the build environment itself must call the services)

Exact official hosts and nothing broader: `tczwnlyuvofuyrcgmdfr.supabase.co` and the database or pooler host shown in the project's connection settings; `slack.com`, `*.slack.com` and `galgotias1.slack.com`; `api.render.com` and `*.onrender.com`; `api.vercel.com` and `*.vercel.app`. The setting lives on claude.ai under Settings, Capabilities (or Organization settings on a Team or Enterprise plan).

## H. Rotate first

Any credential that was ever pasted into a chat is treated as compromised. Rotate it in its own service before entering the new value above.
