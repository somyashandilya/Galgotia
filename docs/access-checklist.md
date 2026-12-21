# Access checklist for going live

Prepared 21 Dec 2026. This is the one list of everything that has to be provided or decided before Supabase, Slack, Render and Vercel can be set up and tested. Nothing here has been done. No secret value should ever be typed into a chat: each one goes into the place named in the "Where" column, directly in that service's own screen.

## The shortest route

The build environment cannot reach Supabase, Slack, Render or Vercel, but GitHub Actions runners can. So the plan is to keep the build environment limited to GitHub and run every live step as a GitHub Actions workflow that reads secrets from the repository. That means you do not need to open network access for the build environment at all, and the hosts in the last section are only needed if you prefer the build environment to call those services directly.

Workflows already in the repository: `integration.yml` (migrate, security check, seed, private bucket, Slack smoke test) and `production-smoke.yml` (health and security checks against the deployed URLs, added in this change). Both are manual and use environment protection.

## A. GitHub (needed first, unblocks the rest)

| Item | Detail |
|---|---|
| Approve the merges | Approve the 19 PRs in this session, or merge them yourself in the order #4, #1, #2, #5, #6, #3, #7, #8, #9, #10, #11, #12, #13 to #19. |
| Make the secrets visible to workflows | The `integration` workflow reported seeing only `github_token`. Please check these in Settings, Secrets and variables, Actions: (1) the secrets were added under **Actions**, not Dependabot or Codespaces; (2) they are saved as **Environment secrets in `integration`** or as Repository secrets, and the repository is `namit-jpg/galgotias-placement`; (3) the `integration` environment does not restrict deployment branches to a branch the workflow is not running from. If it is still hidden, a screenshot of the Secrets page (names only) is enough for me to diagnose. |
| Optional | A second environment named `production` for the deploy and smoke workflows, with you as required reviewer. |

## B. Supabase (project `tczwnlyuvofuyrcgmdfr`)

| Secret or variable | Where | Used by |
|---|---|---|
| `DATABASE_URL` (connection string for the application role; use the pooled or direct string shown in Supabase, Project settings, Database) | GitHub environment `integration` (secret); Render API service and worker (secret) | migrations, API, worker |
| `SUPABASE_URL` | GitHub `integration` (secret); Render API (value) | storage, setup script |
| `SUPABASE_SERVICE_ROLE_KEY` | GitHub `integration` (secret); Render API (secret). Never on Vercel. | private bucket, signed URLs |
| `JWKS_URL` (the project's JWKS address, or `JWT_SECRET` if you prefer the legacy secret) | Render API | verifying sign-in tokens |
| `SUPABASE_URL` and `SUPABASE_ANON_KEY` as `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Vercel, both projects (public values) | browser sign-in |
| `SUPABASE_PROJECT_REF` (variable, optional) | GitHub variable | guard: the scripts stop if the project differs from `tczwnlyuvofuyrcgmdfr` |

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
| `RENDER_API_KEY` | GitHub `production` environment (secret), only if a workflow should trigger deploys; not needed if you create the Blueprint yourself |
| Blueprint | New, Blueprint, connect the GitHub repository, select `render.yaml`. It creates `gu-placement-api`, `gu-placement-slack` and `gu-placement-worker` |
| Secrets for the three services | Enter in Render's dashboard: the values marked `sync: false` in `render.yaml` (`DATABASE_URL`, `JWKS_URL`, `JWT_SECRET` if used, `SLACK_SERVICE_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGINS`, `PUBLIC_API_URL`, `API_URL`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`) |
| `CORS_ORIGINS` | the two Vercel URLs, comma separated |

Your steps: connect GitHub to Render, create the Blueprint, paste the secrets. The health check is `GET /healthz` on the API service URL. Note the plan: `render.yaml` uses the `starter` plan for all three.

## E. Vercel (Student Portal, Admin Console)

| Item | Where |
|---|---|
| `VERCEL_TOKEN` | GitHub `production` environment (secret), only if a workflow should deploy; not needed if you import the projects yourself |
| Two projects | Import the repository twice: root directory `apps/student-portal` and `apps/admin-console`. Each has a `vercel.json` already |
| `VITE_API_URL` (the Render API URL), `VITE_AUTH_MODE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Vercel, each project, Production environment |

Your steps: import the two projects, set the four values. Then add the two resulting `*.vercel.app` URLs to `CORS_ORIGINS` on Render and redeploy the API.

## F. Order of your steps

1. Approve or perform the 19 merges (A).
2. Put the Supabase values in GitHub (B) and tell me when done. I then run migrations, the security check, seed, bucket and users.
3. Create the Render Blueprint and enter its secrets (C, D). I then check `/healthz`.
4. Apply the Slack manifest and install the app (C). I then run the Slack smoke test and the role checks with the nine staff emails.
5. Import the two Vercel projects (E), add their URLs to `CORS_ORIGINS`.
6. I run `production-smoke.yml` against the three URLs and report results and test credentials.

## G. Network hosts (only if the build environment itself must call the services)

Exact official hosts and nothing broader: `tczwnlyuvofuyrcgmdfr.supabase.co` and the database or pooler host shown in the project's connection settings; `slack.com`, `*.slack.com` and `galgotias1.slack.com`; `api.render.com` and `*.onrender.com`; `api.vercel.com` and `*.vercel.app`. The setting lives on claude.ai under Settings, Capabilities (or Organization settings on a Team or Enterprise plan).

## H. Rotate first

Any credential that was ever pasted into a chat is treated as compromised. Rotate it in its own service before entering the new value above.
