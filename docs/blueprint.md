# Galgotias University Placement Management Platform
## Technical Blueprint for Development in Google Antigravity

Version 1.0, 18 Dec 2026. Covers deliverables A (architecture), B (database), C (API), E (phased plan) and F (testing plan). Deliverable D, the master prompt, is in the separate file `Antigravity_Master_Prompt.md`.

---

## 0. Read this first

### 0.1 Source of truth and precedence

When two inputs disagree, resolve them in this order.

1. The business rules in the brief (sections 4, 5, 6, 7 and 9 of the original request).
2. The clickable wireframe prototype in `docs/wireframe-prototype/` (open `index.html` through a local static server). It defines screens, copy, field names, states and the exact permission behaviour that was approved on 18 Dec 2026.
3. This blueprint, where it fills a gap.
4. Anything not covered by 1 to 3 is an assumption. Record it in `docs/assumptions.md`, do not invent silently.

### 0.2 What the wireframe prototype is, and is not

The prototype is a single-page mock with in-memory data. Its business logic lives in `js/core.js` (access rules, eligibility, state transitions), its seed data in `js/data.js`, and its screens in `js/slack.js`, `js/slack-modals.js`, `js/student.js` and `js/admin.js`. It is the behavioural reference. Port the rules, not the code.

These prototype features must NOT be built in production: the "Demo: view as" role switcher, the "Visibility check (prototype tool)" panel, "Guided demos", "Reset data", the student-side "Prototype control: simulate an update from the recruiter side" row, and the About tab's open-questions list. Their production equivalents are the Admin Console audit log, real staff stage updates, and automated tests.

### 0.3 Decisions and assumptions

Each item is a decision taken to resolve a gap or conflict. Items marked **Confirm** need the placement team's sign-off but must not block development.

| ID | Topic | Decision |
|---|---|---|
| A1 | Lead versus engagement | One entity, one table: `engagements`. One row is one company in one department. In the UI it is called a **Lead** from creation until conversion (matching the wireframe), and an **Engagement** when seen from the company record. The prototype's `LD-1001` codes map to `engagements.code`. |
| A2 | Company Master (conflict) | The brief mandates a central company record. The approved prototype removed the visible company master because it leaked which companies were being pursued. Resolution: keep a central `companies` table holding only non-sensitive identity data (name, website, industry, headquarters city). Company rows are **unpublished** until the first engagement for that company is approved, and are visible only to people who can see that engagement. After publication a company appears in the shared picker, but the company record never exposes engagement counts, departments engaged, owners, statuses or dates. **Confirm.** |
| A3 | Duplicate detection | A duplicate is the same company, department and academic year, excluding rejected engagements. The server must check across all teams, so it must reveal that an engagement exists. When the caller cannot see it, the response is only: "An active engagement already exists for this company and department. Ask your Team Lead." No owner, team, status or date. The check is exposed as a boolean RPC, never as a search. **Confirm** (alternative: Team Lead resolves duplicates after submission). |
| A4 | Academic year | The brief does not say how a company is re-engaged next year. Add `academic_year` (for example `2026-27`, from system settings) to engagements and include it in the duplicate rule. This is not in the wireframe. **Confirm.** |
| A5 | Eligibility | Hard checks: department, course (only if courses are listed), minimum CGPA, Class 10, Class 12, maximum active backlogs, maximum historical backlogs, graduation year. Informational only, never blocking: required skills and additional eligibility criteria. If no course is selected, every course of the selected departments is eligible. This matches the prototype. |
| A6 | Required documents | The brief lists "Required documents" on the opportunity. The wireframe has no such field and only a single resume upload. Add a small catalogue of document types (Resume, Class 10 marksheet, Class 12 marksheet, Semester marksheets, Photo ID, Cover letter, Portfolio). The Team Lead picks the required types on the opportunity form. Resume is always required. The apply step asks the student to attach any missing type. Two small UI additions, flagged for design sign-off. **Confirm.** |
| A7 | Slack surfaces | The wireframe draws Slack as a web page. In real Slack, use Block Kit: App Home for dashboards, lists and lead detail, modals for forms and decisions. Long forms become multi-step modals. See section 1.6. |
| A8 | Who creates leads | Only users holding the `createLead` permission. Default: coordinators. The Super Admin does not create leads by default. **Confirm.** |
| A9 | Lead approval authority | Default `approveLead`: Team Lead (own team) and Super Admin. The Manager can view leads awaiting approval but cannot decide them by default, as in the prototype. Permission is configurable in the Admin Console. **Confirm.** |
| A10 | Absent Team Lead | The Super Admin can act in any Team Lead capacity. No delegation feature is built. **Confirm.** |
| A11 | Conversion | A coordinator may request conversion only after an approved lead has a recorded company confirmation. The Team Lead may also initiate conversion on a confirmed lead with no request. Coordinators can never convert. |
| A12 | Opportunity review | Anyone holding `reviewOpportunity` (default Manager and Super Admin) can approve and publish or return an opportunity. This is the "designated leadership" in the brief. |
| A13 | Student data | Academic data is read-only to students and comes from the university record. For the prototype it is synthetic, flagged `is_synthetic = true`. No real student data. |
| A14 | Notifications | Staff get a Slack direct message plus an in-app record. Students get an in-portal notification. No email in the prototype. |
| A15 | Time and dates | Store `timestamptz` in UTC and plain `date` for calendar dates. Display in Asia/Kolkata using the format `dd MMM yyyy` (for example 18 Dec 2026) everywhere in the UI, Slack messages, exports and logs shown to people. |
| A16 | Moving people | A coordinator's engagements follow them: team membership for visibility is derived from the owner's current team. Deactivating a coordinator who owns open leads is blocked until the leads are transferred. A coordinator cannot be promoted to Team Lead while owning open leads. |
| A17 | Authentication | Supabase Auth for staff and students. Staff are provisioned by the Super Admin and linked to Slack by verified email. A pluggable `IdentityProvider` interface is defined for later university SSO, with a documented placeholder, no invented endpoints. |
| A18 | Application stages | Fixed list: Applied, Resume Screening, Online Assessment, Technical Interview, HR Interview, Selected. Rejection is possible at any stage and ends the application. Students cannot withdraw (as in the prototype). |
| A19 | Deadlines | Applications close when the server date passes the deadline. The client clock is never trusted. |
| A20 | Dynamic hierarchy | Seed two teams and five coordinators, but never hardcode the counts. Any number of teams, each with exactly one Team Lead and any number of coordinators. Manager and Super Admin see all teams. |
| A21 | Test identities and email | Seed identities use a non-routable test domain (`@placement-test.example`), never the real university domain, so that no invite or magic-link email can reach a real person. Slack mapping for the nine staff identities is done through a configuration file of Slack user IDs. |

### 0.4 Differences between the brief and the wireframe, for sign-off

1. Company Master screens: the wireframe has none. Add only a typeahead company picker inside Create Lead and a Company Master list in the Admin Console (A2).
2. Required documents on the opportunity form and document upload on apply (A6).
3. Academic year on engagements (A4).
4. Several prototype-only controls are removed (section 0.2).
5. Slack screens are re-expressed in Block Kit (A7).

---

## 1. Deliverable A: Architecture Blueprint

### 1.1 System context

Three client applications, one backend, one database.

```mermaid
flowchart LR
  subgraph Clients
    SL[Slack workspace<br/>Coordinators, Team Leads, Manager, Super Admin]
    SP[Student Portal<br/>Next.js on Vercel]
    AC[Admin Console<br/>Next.js on Vercel]
  end
  subgraph Backend[Render: persistent services]
    SA[Slack app<br/>Bolt for JavaScript]
    API[API service<br/>Node.js + TypeScript]
    WK[Worker<br/>outbox, reminders]
  end
  subgraph Supabase
    AU[Auth]
    PG[(PostgreSQL<br/>schema app, RLS, functions)]
    ST[Storage<br/>private buckets]
  end
  SL <-->|events, interactivity| SA
  SA -->|acting-user calls| API
  SP -->|JWT| API
  AC -->|JWT| API
  SP --> AU
  AC --> AU
  API --> PG
  API --> ST
  WK --> PG
  WK -->|chat.postMessage| SL
```

### 1.2 Technology stack

| Layer | Choice | Notes |
|---|---|---|
| Student Portal, Admin Console | Next.js (App Router), React, TypeScript, Vercel | Two separate apps. Neither holds the service-role key. |
| API | Node.js, TypeScript, Fastify (or NestJS if the agent prefers its module system), Zod validation | The only writer to the database for all clients. |
| Slack app | Slack Bolt for JavaScript, TypeScript | HTTP mode on Render for the deployed prototype, Socket Mode for local development. |
| Database | PostgreSQL on Supabase | Application tables in schema `app`, which is NOT in the Supabase exposed schemas list. |
| DB access | Kysely or Drizzle over `pg`, plus raw SQL for RLS and functions | SQL migrations are the source of truth. Types are generated from the database. |
| Auth | Supabase Auth | Email and password for the prototype, magic link optional. SSO adapter stubbed. |
| Storage | Supabase Storage, private buckets | Signed URLs minted by the API after an authorization check. |
| Validation | Zod schemas in `packages/contracts` shared by API, portal and console | One definition of every request and response. |
| Testing | Vitest, pgTAP, Playwright, Supertest | See section 6. |
| CI | GitHub Actions | Lint, typecheck, unit, pgTAP on an ephemeral Postgres, API tests, E2E. |

### 1.3 Repository layout (monorepo, pnpm and Turborepo)

```
/
  apps/
    api/                 Fastify service, routes, auth middleware, request-scoped DB context
    slack-app/           Bolt app: App Home builders, modals, actions, event handlers
    student-portal/      Next.js
    admin-console/       Next.js
    worker/              Outbox dispatcher, deadline reminders
  packages/
    contracts/           Zod schemas, enums, error codes, shared TypeScript types
    domain/              Pure business logic with no I/O: eligibility labels, formatting, state tables
    db/                  SQL migrations, seed, pgTAP tests, generated types
    ui/                  Shared React components and design tokens from the wireframe
    slack-kit/           Block Kit builders shared by the Slack app
    config/              ESLint, tsconfig, prettier
  docs/
    blueprint.md         This file
    assumptions.md       Running assumption log
    wireframe-prototype/ Prototype source, read only
  supabase/              config.toml, migrations (symlinked or generated from packages/db)
  .github/workflows/
```

Rule: authoritative business rules (visibility, state transitions, eligibility, duplicate check) live in PostgreSQL functions and policies. `packages/domain` may only format and explain them, never re-decide them.

### 1.4 Trust boundaries and how identity reaches the database

The central design choice is that the database, not application code, decides who sees what, so that a bug in the API or Slack app cannot leak a private lead.

1. **Browser clients** (portal, console) sign in with Supabase Auth and send the access token to the API. They never query tables directly. The Supabase client is used for auth only. Because the `app` schema is not exposed, the anon key cannot reach tables even if it is leaked.
2. **API per-request database context.** For each request the API verifies the JWT, then opens a transaction and runs, in order: `SET LOCAL ROLE authenticated;` then `SELECT set_config('request.jwt.claims', <claims json>, true);`. From that point every query runs under RLS as the caller. Helper functions read the user from those claims.
3. **Slack acting identity.** Slack requests carry no Supabase token. The Slack app verifies the Slack signature, resolves `slack_user_id` to an `app_users` row, and calls the API with two headers: a service credential (HMAC-signed, short lived, scoped to the Slack app) and `X-Acting-User: <app_user_id>`. The API accepts `X-Acting-User` only from that credential, then builds the same claims as a normal session. RLS therefore treats a Slack action exactly like a portal action. An unmapped or inactive Slack user gets a clear "your Slack account is not linked" message and nothing else.
4. **Service role.** The service-role connection exists only inside `apps/api` and `apps/worker`, and only for: running migrations and seeds, the notification outbox, and writing audit rows through a function. User-driven reads and writes never use it.
5. **Students are a separate principal type.** A student token maps to `students`, never to `app_users`. Policies check the principal type, so a student can never be granted staff scope by a role edit.
6. **Role changes take effect immediately.** Roles are read from the database on every request. Do not rely on a role claim cached inside the JWT.

### 1.5 Core design rules

- All state transitions happen in `SECURITY DEFINER` functions with `SET search_path = ''`. They check permission and scope, validate the transition, write the row, append to `audit_events`, and insert into `notification_outbox`, all in one transaction.
- Authenticated users have no `UPDATE` or `DELETE` privilege on workflow columns. They can only call the functions.
- `audit_events` is append-only: no update or delete grants, plus a trigger that rejects both.
- Every mutating API call accepts an `Idempotency-Key` header. The Slack app sets it from the Slack payload ID, because Slack retries deliveries.
- Optimistic concurrency: workflow rows carry `version`. Updates pass the expected version and fail with 409 if stale.
- Pagination is cursor based. Lists never return unbounded results.
- Errors use one shape: `{ "error": { "code": "...", "message": "...", "fields": { ... }, "requestId": "..." } }`. A record the caller may not see and a record that does not exist produce the same 404 with the same body, to prevent existence probing.

### 1.6 Slack surface mapping

Slack Block Kit has no free-form layout, live validation, or large tables. Re-express each wireframe screen as follows. Items under "Verify" must be checked against current Slack documentation at build time, because platform limits change.

| Wireframe screen | Slack surface | Notes |
|---|---|---|
| Home dashboards per role | App Home tab, published with `views.publish` on `app_home_opened` and after any action | One layout builder per role. Metrics as section fields. |
| My Leads, All Team Leads, All Leads | App Home list view | Filters via select menus that dispatch `block_actions`. Page of 10 with Next and Previous buttons. |
| Lead Detail | App Home drill-in view with a Back button | Cards as sections. Activity timeline shows the latest 10 with "Show all" opening a modal. |
| Create and Edit Lead | Modal | Company typeahead (`external_select` backed by the API, published companies only, plus a "New company" path). Department select. On change, a dispatched action calls the duplicate RPC and updates the modal banner. Buttons: Submit for approval (modal submit) and Save as draft (action button). |
| Approve | Button with a confirmation dialog | |
| Reject, Return, opportunity Return | Modal with a required reason | |
| Record confirmation, Log activity, Add outcome, Add contact, Request conversion | Modal | Request conversion shows the readiness checklist as context blocks and disables submit through validation errors until ready. |
| Convert to opportunity and Edit opportunity | Three-step modal using `views.update`: 1 Role details, 2 Eligibility criteria, 3 Documents and review | Draft state is autosaved through the API after each step, so closing the modal loses nothing. Step 3 shows the completeness list and the eligible student count. Alternative offered by a button: "Open in web form" to a secure deep link into the Admin Console. |
| Opportunity Review | App Home list plus detail view | Approve and publish, Return with reason. |
| Dept-wise progress, team comparison | App Home sections | Use section fields. Use a table block only if the workspace supports it (Verify). |
| Search | Slash command `/placement search <text>` opening a results modal | Same visibility rules, because it calls the same API. |
| Messages | Direct messages from the app | One message per notification kind, with a "View record" button. |
| Users and Teams (Super Admin) | Link out to the Admin Console | Heavy configuration is not rebuilt in Slack. |

Slack constraints to verify: acknowledgement of interactions within 3 seconds (ack first, then work asynchronously); `trigger_id` expiry; maximum blocks per modal and per Home tab; maximum stacked modal views; option count limits on select menus; message and block text length limits; rate limits on `views.publish` and `chat.postMessage`; availability of dispatch actions on inputs.

### 1.7 Environments and deployment

| Environment | Purpose | Supabase | Hosting |
|---|---|---|---|
| local | Development | `supabase start` (Docker) | `pnpm dev`, Slack Socket Mode with a dev Slack app |
| preview | Pull request previews | Shared staging project, schema reset per run | Vercel previews, API on Render preview |
| prototype | The deployed demo | One Supabase project | Vercel (portal and console), Render web service (API and Slack app) and a Render background worker |

Configuration through environment variables only, validated at start-up by a Zod schema. Required: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (clients), `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL` (API and worker only), `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_APP_TOKEN` (local), `INTERNAL_SERVICE_HMAC_SECRET`, `APP_BASE_URL_PORTAL`, `APP_BASE_URL_CONSOLE`. A secret scanner in CI fails the build if a service-role string appears in any frontend bundle.

Observability: structured JSON logs with `requestId` and acting user ID (never log tokens, resumes or message bodies), health endpoints `/healthz` and `/readyz`, and an error reporter hook left as an interface.

### 1.8 Hierarchy and scope model

```
Super Admin ──> sees and may act on everything
  Placement Manager ──> sees every engagement in every team; reviews opportunities
    Team Lead (one per team) ──> sees every engagement owned by a coordinator in the team
      Placement Coordinator ──> sees only engagements they own
```

Visibility is fixed by this hierarchy and is not a configurable permission. What each role may do is configurable through `role_permissions` (section 2.6), and the Super Admin row is locked.


---

## 2. Deliverable B: Database Specification

### 2.1 Conventions

- Schema `app` holds every table, function and view. Schema `public` stays empty. Do not add `app` to the Supabase exposed schemas.
- Primary keys are `uuid` (`gen_random_uuid()`), except human codes shown in the UI, which are separate unique columns (`code`) generated from sequences: `LD-1001...` for engagements, `OPP-101...` for opportunities, `DRV-1...` for drives, `APP-1...` for applications.
- Every table has `created_at timestamptz default now()`. Mutable tables also have `updated_at` (trigger) and workflow tables have `version integer default 1`.
- Text that people compare (company names, emails) uses `citext` or a stored normalised column.
- Enumerations are PostgreSQL enums, so invalid states cannot be written.
- Foreign keys are `ON DELETE RESTRICT` unless stated. Nothing in the workflow is hard-deleted. Deactivate instead.
- Time zone for display is Asia/Kolkata. Storage is UTC.

### 2.2 Enumerations

| Enum | Values |
|---|---|
| `user_role` | `superadmin`, `manager`, `teamlead`, `coordinator` |
| `user_status` | `active`, `inactive` |
| `company_visibility` | `unpublished`, `published` |
| `approval_state` | `draft`, `pending_approval`, `returned`, `rejected`, `approved` |
| `engagement_status` | `identified`, `contacted`, `in_discussion`, `participation_confirmed`, `on_hold`, `closed`, `converted` |
| `conversion_state` | `none`, `requested`, `converted` |
| `activity_type` | `call`, `email`, `meeting`, `message`, `other`, `system` |
| `approval_action` | `submit`, `resubmit`, `approve`, `return`, `reject` |
| `opportunity_status` | `draft`, `pending_review`, `returned`, `published` |
| `review_action` | `submit`, `approve`, `return` |
| `employment_type` | `full_time`, `internship`, `internship_ppo` |
| `application_outcome` | `active`, `rejected` (selected is `current_stage = 5` with outcome `active`) |
| `drive_mode` | `onsite`, `online` |
| `lead_source` | `alumni_referral`, `cold_outreach`, `recruiter_inbound`, `previous_year_partner`, `career_fair`, `other` |
| `doc_type` | `resume`, `class10_marksheet`, `class12_marksheet`, `semester_marksheets`, `photo_id`, `cover_letter`, `portfolio` |
| `industry` | `professional_services`, `it_services`, `consulting_technology`, `banking_finance`, `manufacturing`, `legal_services`, `education`, `other` |

UI labels come from the wireframe (for example `participation_confirmed` shows "Participation Confirmed", `closed` shows "Closed (Not proceeding)", `returned` shows "Returned for modification" on leads and "Returned for changes" on opportunities).

### 2.3 Tables

Columns marked **PK**, **FK**, **UQ** and **NN** mean primary key, foreign key, unique and not null.

#### Identity and organisation

**`app_users`**: one row per staff member.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | Equals `auth.users.id` |
| email | citext UQ NN | |
| full_name | text NN | |
| role | user_role NN | |
| team_id | uuid FK teams | Null for manager and superadmin. Allowed null for a temporarily unassigned coordinator or Team Lead |
| title | text | Display title |
| status | user_status NN default active | |
| slack_user_id | text UQ | Filled on first Slack contact by verified email match, or from config |
| deactivated_at | timestamptz | |

Checks: `role in ('manager','superadmin')` implies `team_id is null`. Trigger: when `team_id` or `status` changes, resync `engagements.team_id` for that owner (A16).

**`teams`**: `id` uuid PK, `name` text UQ NN, `note` text, `lead_user_id` uuid UQ FK `app_users`, `active` boolean default true. Trigger: the lead must have role `teamlead` and `team_id = teams.id`.

**`departments`**: `id`, `code` text UQ NN, `name` text UQ NN, `head_name` text, `active` boolean.

**`courses`**: `id`, `department_id` FK NN, `name` text NN, `active`. UQ (`department_id`, `name`).

**`permission_catalog`**: `key` text PK, `label`, `description`. Seeded with: `createLead`, `approveLead`, `requestConversion`, `convertLead`, `reviewOpportunity`, `viewManagement`, `manageUsers`, `configSystem`.

**`role_permissions`**: PK (`role`, `permission_key`) FK catalog, `allowed` boolean NN. The `superadmin` rows are locked by a trigger that rejects any update setting `allowed = false`. Defaults:

| Permission | superadmin | manager | teamlead | coordinator |
|---|---|---|---|---|
| createLead | no | no | no | yes |
| approveLead | yes | no | yes | no |
| requestConversion | no | no | no | yes |
| convertLead | yes | no | yes | no |
| reviewOpportunity | yes | yes | no | no |
| viewManagement | yes | yes | no | no |
| manageUsers | yes | no | no | no |
| configSystem | yes | no | no | no |

Note: the Super Admin holds `approveLead`, `convertLead` and `reviewOpportunity` (A10) but not `createLead` or `requestConversion` (A8). The locking trigger therefore protects only the rows set to `yes`.

**`system_settings`**: `key` text PK, `value` jsonb. Keys: `academic_year`, `notify_decisions`, `notify_approvals`, `notify_students`, `deadline_reminder_days`.

#### Companies and engagements

**`companies`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | text NN | |
| name_normalized | text UQ NN | Lowercase, trimmed, punctuation and legal suffixes removed (Pvt, Ltd, LLP, and so on) |
| website | text | |
| industry | industry | |
| hq_city | text | |
| visibility | company_visibility NN default unpublished | Becomes `published` when its first engagement is approved |
| created_by | uuid FK app_users | |

**`engagements`**: the private record (A1).

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| code | text UQ NN | `LD-1001` style |
| company_id | uuid FK NN | |
| department_id | uuid FK NN | |
| academic_year | text NN | From settings at creation |
| owner_id | uuid FK app_users NN | Coordinator |
| team_id | uuid FK teams | Denormalised from owner by trigger, used by RLS |
| source | lead_source | |
| summary | text | Initial description |
| approval | approval_state NN default draft | |
| status | engagement_status NN default identified | `converted` set only by conversion |
| submitted_at | timestamptz | |
| decided_by | uuid FK | |
| decided_at | timestamptz | |
| decision_reason | text | Required for return and reject |
| conversion | conversion_state NN default none | |
| conv_requested_at | timestamptz | |
| conv_roles | text | |
| conv_openings | integer | |
| conv_timeline | text | |
| conv_note | text | |
| converted_at | timestamptz | |
| converted_by | uuid FK | |
| opportunity_id | uuid UQ FK opportunities | Set on conversion |
| version | integer NN default 1 | |

Constraints and indexes:

- Duplicate rule (A3, A4): `CREATE UNIQUE INDEX uq_engagement_active ON app.engagements (company_id, department_id, academic_year) WHERE approval <> 'rejected';`
- `CHECK (conversion <> 'converted' OR (opportunity_id IS NOT NULL AND status = 'converted'))`
- `CHECK (status <> 'participation_confirmed' OR approval = 'approved')`
- Indexes: (`owner_id`), (`team_id`, `approval`), (`approval`) where `approval = 'pending_approval'`, (`conversion`) where `conversion = 'requested'`, (`company_id`).

**`engagement_contacts`**: `id`, `engagement_id` FK NN, `name` NN, `title`, `email`, `phone`, `is_primary` boolean (first contact is primary), `created_by`. Email format check. Index on `engagement_id`.

**`engagement_activities`**: `id`, `engagement_id` FK NN, `type` activity_type NN, `actor_id` FK (null for `system`), `occurred_at` timestamptz NN, `text` NN. Index (`engagement_id`, `occurred_at` desc). System rows are written only by functions.

**`engagement_notes`**: `id`, `engagement_id`, `author_id`, `body` NN, `created_at`. Authors: owner, Team Lead of the team, Super Admin (matches the prototype's `canNoteLead`).

**`engagement_outcomes`**: `id`, `engagement_id`, `recorded_by`, `recorded_on` date, `text` NN.

**`engagement_confirmations`**: `engagement_id` PK FK, `confirmed_on` date NN, `contact_id` FK `engagement_contacts`, `mode` text (Email, Call, Meeting, Message), `details` text NN, `recorded_by`. One row per engagement.

**`engagement_approvals`**: approval trail. `id`, `engagement_id`, `action` approval_action NN, `actor_id` NN, `reason`, `at`.

#### Opportunities

**`opportunities`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| code | text UQ NN | `OPP-101` style |
| engagement_id | uuid UQ FK NN | One opportunity per engagement |
| company_id, department_id | uuid FK NN | Copied from the engagement, immutable |
| title | text NN | |
| employment_type | employment_type NN | |
| jd | text | Job description |
| location | text | |
| compensation_label | text | For example `9.0 LPA` |
| compensation_lpa | numeric(6,2) | Optional, for sorting |
| openings | integer | CHECK > 0 when not draft |
| deadline | date | CHECK not in the past at submit time |
| status | opportunity_status NN default draft | |
| created_by | uuid FK | The Team Lead who converted |
| submitted_at, reviewed_by, reviewed_at, published_at | | |
| review_note | text | Required for return |
| version | integer | |

Completeness rule enforced in `fn_submit_opportunity`: title, JD, employment type, compensation, openings, location, deadline, at least one eligible department, min CGPA, Class 10, Class 12, max active backlogs, max historical backlogs, graduation year, and at least one required skill must be present. This mirrors the prototype's `oppMissing`. Additional criteria and course selection stay optional.

**`opportunity_criteria`**: `opportunity_id` PK FK, `min_cgpa` numeric(3,1), `class10_min` numeric(4,1), `class12_min` numeric(4,1), `max_active_backlogs` smallint, `max_historical_backlogs` smallint, `graduation_year` smallint, `required_skills` text[], `additional_criteria` text. Range checks: CGPA 0 to 10, percentages 0 to 100, backlogs 0 or more.

**`opportunity_departments`**: PK (`opportunity_id`, `department_id`). **`opportunity_courses`**: PK (`opportunity_id`, `course_id`), with a trigger checking the course belongs to a selected department. **`opportunity_required_documents`**: PK (`opportunity_id`, `doc_type`); `resume` is inserted automatically.

**`opportunity_reviews`**: `id`, `opportunity_id`, `action` review_action, `actor_id`, `note`, `at`.

**`drives`**: `id`, `code`, `opportunity_id` UQ FK, `drive_date` date, `mode` drive_mode, `venue`, `link`, `instructions`. **`drive_schedule_items`**: `drive_id` FK, `sort` smallint, `time_label` text, `label` text. A placeholder drive is created at publication ("Date to be announced") as in the prototype, then edited by the Team Lead or owner.

#### Students and applications

**`students`**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | Equals the student's `auth.users.id` |
| university_id | text UQ NN | For example `GU23LAW101` |
| full_name, email (citext UQ), phone | | |
| department_id | uuid FK NN | |
| course_id | uuid FK NN | |
| graduation_year | smallint NN | |
| cgpa | numeric(3,1) NN | |
| class10_pct, class12_pct | numeric(4,1) NN | |
| active_backlogs, historical_backlogs | smallint NN default 0 | |
| career_interest | text | |
| is_synthetic | boolean NN default true | |
| status | user_status | |

Academic columns are writable only by admin import functions, never by the student.

**`student_skills`**: PK (`student_id`, `skill`). **`student_documents`**: `id`, `student_id`, `doc_type`, `storage_path`, `file_name`, `mime_type` (PDF only), `size_bytes` (5 MB cap), `is_current`, `uploaded_at`. One current document per (`student_id`, `doc_type`) through a partial unique index.

**`applications`**: `id`, `code`, `student_id` FK NN, `opportunity_id` FK NN, `applied_at`, `current_stage` smallint NN default 0 CHECK 0 to 5, `outcome` application_outcome NN default active, `eligibility_snapshot` jsonb NN, `document_ids` uuid[], `version`. **UQ (`student_id`, `opportunity_id`)** prevents duplicate applications (required test 14). Index on `opportunity_id`.

**`application_stage_history`**: `id`, `application_id`, `stage` smallint, `at`, `changed_by` (null for the applying action), `outcome`.

#### Communication, audit and plumbing

**`notifications`**: `id`, `recipient_user_id` FK null, `recipient_student_id` FK null (exactly one set, by CHECK), `kind` text, `body` text, `link_type` text, `link_id` uuid, `read_at`, `created_at`.

**`notification_outbox`**: transactional outbox. `id`, `notification_id` FK, `channel` (`slack_dm`, `in_app`), `status` (`pending`, `sent`, `failed`), `attempts`, `last_error`, `next_attempt_at`. The worker drains it.

**`announcements`**: `id`, `title`, `body`, `published_at`, `audience` (`students`).

**`audit_events`**: `id` bigserial PK, `at` timestamptz, `actor_id` uuid, `actor_role` text, `action` text NN, `target_type` text, `target_id` uuid, `target_label` text, `detail` jsonb, `request_id` text. No update or delete (trigger and no grants). Index (`at` desc), (`actor_id`), (`target_type`, `target_id`).

**`processed_slack_events`**: `event_id` text PK, `received_at`. Used to drop Slack redeliveries.

### 2.4 Entity relationships

```mermaid
erDiagram
  teams ||--o{ app_users : has
  app_users ||--o{ engagements : owns
  companies ||--o{ engagements : "one per department and year"
  departments ||--o{ engagements : for
  engagements ||--o{ engagement_contacts : has
  engagements ||--o{ engagement_activities : logs
  engagements ||--o{ engagement_notes : has
  engagements ||--o{ engagement_outcomes : records
  engagements ||--o| engagement_confirmations : confirms
  engagements ||--o{ engagement_approvals : trail
  engagements ||--o| opportunities : "converts to"
  opportunities ||--|| opportunity_criteria : has
  opportunities ||--o{ opportunity_departments : targets
  opportunities ||--o{ opportunity_courses : targets
  opportunities ||--o{ opportunity_required_documents : requires
  opportunities ||--o{ opportunity_reviews : reviewed
  opportunities ||--o| drives : schedules
  opportunities ||--o{ applications : receives
  students ||--o{ applications : submits
  students ||--o{ student_documents : uploads
  applications ||--o{ application_stage_history : tracks
```

### 2.5 State machines enforced in SQL

**Engagement approval**

```
draft ──submit──> pending_approval ──approve──> approved
                       │ ├──return──> returned ──resubmit──> pending_approval
                       │ └──reject──> rejected   (terminal)
```

- `submit` and `resubmit`: owner only, requires a Team Lead on the owner's team, requires company, department, industry, headquarters city, summary, and at least one contact with a name and valid email. Runs the duplicate check.
- `approve`, `return`, `reject`: caller needs `approveLead` and scope over the engagement's team. Return and reject require a reason. On first approval the company is set to `published`.
- Editing allowed only in `draft` and `returned`, by the owner.

**Engagement status after approval** (owner only, while `conversion = 'none'`): `identified`, `contacted`, `in_discussion`, `on_hold`, `closed`. `participation_confirmed` is reachable only through `fn_record_confirmation`. `converted` only through conversion. Status is locked while a conversion is requested.

**Conversion**

```
none ──request (owner, needs approval, confirmation, contact)──> requested ──convert (Team Lead)──> converted
none ──convert (Team Lead, status participation_confirmed)──────────────────────────────────────────> converted
```

Conversion creates the opportunity (draft or pending review), links it, sets `status = 'converted'`, writes a system activity and an outcome, and notifies the owner.

**Opportunity**

```
draft ──submit (complete)──> pending_review ──approve──> published
  ^                               │
  └────────── returned <──return──┘
```

- Edit: `convertLead` holder with scope, only in `draft` or `returned`.
- Review: `reviewOpportunity` holder, only in `pending_review`. Return requires a note. Publication creates the placeholder drive.
- Students see only `published` rows, through functions that expose a whitelisted set of columns (no engagement or owner data).

**Application**: `current_stage` advances 0 to 5 one step at a time while `outcome = 'active'`. Reject sets `outcome = 'rejected'`. Both are allowed for the engagement owner, the Team Lead of the team, and the Super Admin.

### 2.6 Row Level Security design

Helper functions, all `STABLE SECURITY DEFINER` with `SET search_path = ''`, reading the caller from `request.jwt.claims`:

```sql
app.current_user_id()      -- uuid of the acting staff user, null for students
app.current_student_id()   -- uuid of the acting student, null for staff
app.current_role()         -- user_role of the staff caller
app.current_team_id()      -- team of the staff caller
app.has_permission(text)   -- reads role_permissions for the caller's role
app.is_leadership()        -- role in ('manager','superadmin')
```

Policy matrix. "own" means `owner_id = app.current_user_id()`. "team" means `team_id = app.current_team_id()`.

| Table | Coordinator | Team Lead | Manager | Super Admin | Student |
|---|---|---|---|---|---|
| `engagements` SELECT | own | team | all | all | none |
| `engagements` INSERT | own, via function | none | none | none | none |
| `engagements` UPDATE, DELETE | none directly | none | none | none | none |
| child tables of engagements | via visible engagement | via visible engagement | all | all | none |
| `companies` SELECT | published, or visible through an engagement they can see | same | all | all | none (via API function only, name only) |
| `opportunities` SELECT | linked to own engagement | linked to team engagement | all | all | none directly |
| `opportunity_*` children | follow opportunity | follow | all | all | none directly |
| `applications` SELECT | for opportunities they can see | same | all | all | own |
| `students` SELECT | applicants of visible opportunities | same | all | all | own row |
| `student_documents` | applicants of visible opportunities (metadata) | same | all | all | own |
| `app_users` SELECT | own row and Team Lead of own team (names only) | own team, plus managers | all | all | none |
| `teams`, `departments`, `courses` SELECT | all (non-sensitive) | all | all | all | departments and courses only |
| `role_permissions` | none | none | read | read and write | none |
| `audit_events` | none | none | read (viewManagement) | read | none |
| `notifications` | own | own | own | own | own |

Child-table policies use `EXISTS (SELECT 1 FROM app.engagements e WHERE e.id = engagement_id)`. Because the subquery runs as the caller, it inherits the engagement policy and cannot drift from it.

Core policy sketch:

```sql
alter table app.engagements enable row level security;
alter table app.engagements force row level security;

create policy eng_select on app.engagements for select to authenticated using (
  app.current_student_id() is null and (
    app.is_leadership()
    or (app.current_role() = 'teamlead'    and team_id = app.current_team_id())
    or (app.current_role() = 'coordinator' and owner_id = app.current_user_id())
  )
);
-- No insert/update/delete policies: writes go only through SECURITY DEFINER functions.
```

Revoke default table privileges: `REVOKE ALL ON ALL TABLES IN SCHEMA app FROM anon, authenticated;` then grant `SELECT` on the specific tables above and `EXECUTE` on the specific functions. `anon` gets nothing.

### 2.7 Functions (the only write path)

Each function authenticates the caller from claims, checks permission and scope, validates the transition, writes the change, appends to `audit_events`, and queues notifications. They return the updated row or a structured error code.

| Function | Who | Purpose |
|---|---|---|
| `fn_check_duplicate(company_name, department_id, exclude_id)` | staff with `createLead` | Returns `{ exists: boolean, mine: boolean }`. Never returns another user's row. |
| `fn_create_engagement(payload)` | `createLead` | Finds or creates the unpublished company, creates the draft engagement and first contact, optional first note. Rejects duplicates. |
| `fn_update_engagement(id, payload, expected_version)` | owner | Draft and returned only. |
| `fn_submit_engagement(id)` | owner | Validates completeness, sets pending approval, notifies the Team Lead. |
| `fn_decide_engagement(id, action, reason)` | `approveLead` in scope | Approve, return, reject. |
| `fn_set_engagement_status(id, status)` | owner, approved, not requested | Excludes `participation_confirmed` and `converted`. |
| `fn_record_confirmation(id, payload)` | owner | Sets status to participation confirmed. |
| `fn_add_activity`, `fn_add_note`, `fn_add_outcome`, `fn_add_contact` | owner (note also Team Lead and Super Admin) | |
| `fn_request_conversion(id, payload)` | `requestConversion`, owner | Needs approval, confirmation and a contact. |
| `fn_convert_engagement(id, opportunity_payload, submit)` | `convertLead` in scope | Creates the opportunity. |
| `fn_save_opportunity(id, payload, expected_version)` | `convertLead` in scope | Draft and returned only. |
| `fn_submit_opportunity(id)` | `convertLead` in scope | Completeness check. Notifies all `reviewOpportunity` holders. |
| `fn_review_opportunity(id, action, note)` | `reviewOpportunity` | Publish or return. |
| `fn_check_eligibility(student_id, opportunity_id)` | student (self) or staff in scope | Returns the list of checks (label, pass, student value, informational flag) and an overall boolean. The only implementation of the rules in A5. |
| `fn_list_student_opportunities(student_id, filters)` | student (self) | Published opportunities with whitelisted columns plus eligibility. |
| `fn_apply(opportunity_id, document_ids)` | student | See below. |
| `fn_advance_application(id)`, `fn_reject_application(id)` | owner, Team Lead, Super Admin | |
| `fn_transfer_engagements(from_user, to_user)` | `manageUsers` | Moves open engagements, writes system activities. |
| `fn_set_team_lead`, `fn_move_user`, `fn_set_user_status`, `fn_save_user` | `manageUsers` | Enforce A16. |
| `fn_save_department`, `fn_save_course`, `fn_set_permission`, `fn_save_setting` | `configSystem` | `fn_set_permission` refuses to remove a locked Super Admin permission. |

`fn_apply` checks, in order: caller is an active student; opportunity is `published`; server date is not past the deadline; the student passes every hard eligibility check; all required document types exist as current uploads; no existing application. It inserts the application with an eligibility snapshot, writes the first history row, and notifies the owner and the Team Lead. A failure returns a specific code (`NOT_PUBLISHED`, `DEADLINE_PASSED`, `NOT_ELIGIBLE` with the failing checks, `MISSING_DOCUMENTS` with the types, `ALREADY_APPLIED`).

### 2.8 Storage

| Bucket | Content | Access |
|---|---|---|
| `student-documents` | PDFs, path `{student_id}/{doc_type}/{uuid}.pdf` | Private. No public URLs. The API checks authorization, then returns a signed URL valid for 60 seconds. Students may upload only to their own prefix. Staff reads are limited to applicants of opportunities they can see. |

Upload rules: PDF only (checked by MIME and magic bytes), maximum 5 MB, filename sanitised, antivirus hook left as an interface.

### 2.9 Seed data requirements

Seeds live in `packages/db/seed/`, are idempotent, and run only in non-production environments. Reuse the prototype's seed as the starting point (`docs/wireframe-prototype/js/data.js`), with the changes in A21.

1. **Staff (9):** Super Admin, Placement Manager Test, Team Lead 1 and 2, Coordinator A to E. Team 1: Team Lead 1 with Coordinators A, B, C. Team 2: Team Lead 2 with Coordinators D, E. Each has a Supabase Auth user with a known development password supplied through an environment variable, never committed.
2. **Departments and courses:** Law (B.A. LL.B. (Hons), BBA LL.B. (Hons), LL.M. Corporate Law), MBA (Finance, Marketing, Business Analytics, HR), Technology (B.Tech CSE, CSE (AI and ML), IT, ECE).
3. **Companies and engagements:** Eleven engagements across both teams in every state: draft, pending approval, returned (with reason and a blank contact email), rejected (with reason), approved at each status, conversion requested, and converted. Include Deloitte in both MBA (Team 1) and Law (Team 2), owned by different coordinators, to show independent engagements. Do not seed EY: the end-to-end tests and the live demo create EY / Law and EY / MBA themselves (required tests 1 and 13). Each engagement has contacts, activities, notes and, where relevant, a confirmation.
4. **Opportunities:** At least three published, one pending review, one draft, one returned, with full criteria and required documents.
5. **Students:** At least 14 synthetic students, across all departments and courses, deliberately varied so that each hard eligibility rule has a student who fails only that rule: low CGPA, low Class 10, low Class 12, active backlog, historical backlogs, wrong graduation year, wrong department, wrong course. Some students have no resume.
6. **Applications and drives:** Applications at different stages including one rejected, and drives with schedules (onsite and online).
7. **Announcements and notifications** for each role.
8. **Permissions** at the defaults in section 2.3.

Names, phone numbers and email addresses are fictional. Student emails use the test domain from A21.

### 2.10 Migration plan

Numbered, forward-only SQL files in `packages/db/migrations/`:

1. `0001_extensions_schema_enums`: `citext`, `pgcrypto`, schema `app`, enums.
2. `0002_org_tables`: users, teams, departments, courses, permissions, settings.
3. `0003_companies_engagements`: tables, constraints, indexes, triggers.
4. `0004_opportunities_students_applications`.
5. `0005_audit_notifications`.
6. `0006_helper_functions`: identity helpers.
7. `0007_rls_policies`: enable and force RLS, policies, privilege revokes and grants.
8. `0008_workflow_functions`: all `fn_*` functions.
9. `0009_storage_policies`.
10. `0010_triggers_sync`: team sync, audit immutability, locked permission trigger.

pgTAP tests in `packages/db/tests/` accompany migrations 0007 and 0008 (section 6.2).


---

## 3. Deliverable C: API Specification

### 3.1 Conventions

- Base path `/api/v1`. JSON bodies. Request and response schemas are the Zod definitions in `packages/contracts` and are published as an OpenAPI document at `/api/v1/openapi.json`.
- **Authentication.** Portal and console: `Authorization: Bearer <Supabase access token>`. Slack app: `Authorization: Service <hmac credential>` plus `X-Acting-User: <app_user_id>`, accepted only from the Slack app credential (section 1.4). Every request is resolved into either a staff principal or a student principal. Endpoints under `/student` accept students only. All others accept staff only, except `/auth/providers`.
- **Authorization.** Each endpoint states the permission (or role) it needs. The database enforces visibility, so list endpoints return only what the caller may see.
- **Existence rule.** If the caller cannot see a record, return `404 NOT_FOUND` with the same body as for a record that does not exist. Return `403 FORBIDDEN` only when the caller can see the record but lacks the permission to perform the action.
- **Idempotency.** Mutating endpoints accept `Idempotency-Key`. Repeating a key within 24 hours returns the first result.
- **Concurrency.** Edits send `version`. A stale version returns `409 VERSION_CONFLICT`.
- **Pagination.** `?limit=` (default 25, maximum 100) and `?cursor=`. Responses return `{ items, nextCursor }`.
- **Dates.** Calendar dates are `YYYY-MM-DD`. Timestamps are ISO 8601 UTC. Presentation formatting (`dd MMM yyyy`) is done by clients using `packages/domain`.
- **Rate limits.** 120 requests per minute per principal, 20 per minute for the duplicate check and the company typeahead, to slow existence probing.

Error codes: `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `VALIDATION_FAILED` 422 (with `fields`), `VERSION_CONFLICT` 409, `DUPLICATE_ENGAGEMENT` 409, `INVALID_TRANSITION` 409, `NOT_READY_FOR_CONVERSION` 409 (with the missing items), `INCOMPLETE_OPPORTUNITY` 422 (with the missing fields), `NOT_PUBLISHED` 409, `DEADLINE_PASSED` 409, `NOT_ELIGIBLE` 409 (with the failing checks), `MISSING_DOCUMENTS` 409 (with the document types), `ALREADY_APPLIED` 409, `RATE_LIMITED` 429.

### 3.2 Authentication and identity

| Method and path | Who | Purpose |
|---|---|---|
| GET `/me` | staff | Profile, role, team, resolved permission map, unread notification count. |
| GET `/student/me` | student | Student profile and academic record. |
| GET `/auth/providers` | public | Lists configured sign-in methods. Returns password and a disabled `university_sso` entry with a documented placeholder. No invented SSO endpoint. |
| POST `/internal/slack/resolve-user` | Slack credential | Body `{ slackUserId, email }`. Links `slack_user_id` to the matching active `app_users` row by verified email, or returns `NOT_LINKED`. |
| POST `/auth/logout` | any | Revokes the refresh token. |

Sign-in itself is handled by Supabase Auth in the browser. The API never handles passwords.

### 3.3 Company APIs

| Method and path | Who | Notes |
|---|---|---|
| GET `/companies?query=` | staff with `createLead` | Typeahead. Returns `id`, `name`, `website`, `industry`, `hqCity` for published companies and for unpublished companies the caller can already see through an engagement. Never returns engagement data, counts or departments. |
| GET `/companies/{id}` | staff | Same fields only. |
| POST `/companies/duplicate-check` | staff with `createLead` | Body `{ companyName, departmentId, excludeEngagementId? }`. Returns `{ exists, mine, engagementId? }`. `engagementId` is returned only when `mine` is true. |
| GET `/admin/companies` | `manageUsers` or `viewManagement` | Includes unpublished companies and their engagement counts. For the Admin Console company master list. |
| PATCH `/admin/companies/{id}` | `configSystem` | Correct name, website, industry, headquarters. Audited. |

### 3.4 Lead and approval APIs (on `/engagements`)

| Method and path | Who | Notes |
|---|---|---|
| POST `/engagements` | `createLead` | Body: `company` (existing `id`, or `name` plus website, industry, hq), `departmentId`, `source`, `summary`, `contact` (name, title, email, phone), optional `note`, `status`. Query `?submit=true` submits immediately. Creates the draft and the unpublished company if new. `409 DUPLICATE_ENGAGEMENT` on a duplicate. |
| GET `/engagements` | staff | Scoped list. Filters: `q` (company, code, department, recruiter), `departmentId`, `ownerId`, `approval`, `status`, `teamId`, `conversion`. |
| GET `/engagements/{id}` | staff in scope | Full detail: company, contacts, status, confirmation, outcomes, activities (first 25), notes, approval trail, conversion block, linked opportunity id. |
| PATCH `/engagements/{id}` | owner | Draft or returned only. Requires `version`. |
| POST `/engagements/{id}/submit` | owner | Draft or returned to pending approval. `422` with the missing items. |
| POST `/engagements/{id}/approve` | `approveLead` in scope | Pending only. |
| POST `/engagements/{id}/return` | `approveLead` in scope | Body `{ reason }` required. |
| POST `/engagements/{id}/reject` | `approveLead` in scope | Body `{ reason }` required. |
| GET `/engagements/queues/pending-approval` | `approveLead`, or leadership read | Pending list in the caller's scope, oldest first. |
| GET `/engagements/queues/conversions` | `convertLead` | Requested conversions, plus confirmed leads with no request, plus recently converted. |

### 3.5 Engagement management APIs

| Method and path | Who | Notes |
|---|---|---|
| GET `/companies/{id}/engagements` | staff | The caller's visible engagements for that company. For a coordinator this is their own only. It never lists engagements the caller cannot already see. |
| POST `/engagements/{id}/status` | owner | Body `{ status }`. Allowed values are `identified`, `contacted`, `in_discussion`, `on_hold`, `closed`. Approved and unlocked only. |
| POST `/engagements/{id}/confirmation` | owner | Body `{ confirmedOn, contactId, mode, details }`. Sets status to participation confirmed. |
| GET, POST `/engagements/{id}/activities` | read: in scope, write: owner | Body `{ type, text }`. |
| GET, POST `/engagements/{id}/notes` | read: in scope, write: owner, Team Lead, Super Admin | |
| GET, POST `/engagements/{id}/outcomes` | read: in scope, write: owner | |
| GET, POST `/engagements/{id}/contacts` | read: in scope, write: owner | |
| POST `/engagements/{id}/conversion-request` | `requestConversion`, owner | Body `{ roles, openings, timeline?, note? }`. `409 NOT_READY_FOR_CONVERSION` returns the checklist. |
| POST `/engagements/{id}/convert` | `convertLead` in scope | Body: opportunity payload (section 3.6), `submit` boolean. Creates the opportunity. Returns it. |
| GET `/search?q=` | staff | Searches visible engagements (company, code, department, recruiter, notes, activities) and visible opportunities. |
| GET `/reports/summary` | staff | Role-shaped dashboard counts. |
| GET `/reports/department-progress` | `viewManagement`, or Team Lead for own team | Rows per department: leads, awaiting approval, active, confirmed, converted, in review, published, applications, selected. |
| GET `/reports/team-comparison` | `viewManagement` | Rows per team. |

### 3.6 Opportunity APIs

Opportunity payload: `title`, `employmentType`, `jd`, `location`, `compensationLabel`, `openings`, `deadline`, `departmentIds[]`, `courseIds[]`, `minCgpa`, `class10Min`, `class12Min`, `maxActiveBacklogs`, `maxHistoricalBacklogs`, `graduationYear`, `requiredSkills[]`, `additionalCriteria`, `requiredDocuments[]`.

| Method and path | Who | Notes |
|---|---|---|
| GET `/opportunities` | staff | Scoped list. Filter by `status`. |
| GET `/opportunities/{id}` | staff in scope | Detail with criteria, source engagement summary (only if the caller can see the engagement), review trail, drive. |
| PATCH `/opportunities/{id}` | `convertLead` in scope | Draft or returned. Requires `version`. |
| POST `/opportunities/{id}/submit` | `convertLead` in scope | `422 INCOMPLETE_OPPORTUNITY` lists missing fields. |
| POST `/opportunities/{id}/review` | `reviewOpportunity` | Body `{ action: "approve" | "return", note? }`. Return needs a note. Approve publishes and creates the placeholder drive. |
| POST `/opportunities/eligibility-preview` | `convertLead` | Body: criteria. Returns the count of matching students and, for staff in scope, their names. Used by the completeness panel. |
| GET `/opportunities/{id}/applicants` | staff in scope | Applicants with stage and outcome. |
| PUT `/opportunities/{id}/drive` | owner, Team Lead, Super Admin | Drive date, mode, venue or link, schedule items, instructions. |

### 3.7 Student APIs

| Method and path | Who | Notes |
|---|---|---|
| GET `/student/dashboard` | student | Profile completion, counts, eligible opportunities, recent applications, upcoming drives, announcements. |
| PATCH `/student/me` | student | Phone and career interest only. |
| PUT `/student/me/skills` | student | Replaces the skill list. |
| GET `/student/opportunities` | student | Published only. Filters `q`, `departmentId`, `filter` (`all`, `eligible`, `ineligible`, `applied`). Each item carries `eligible`, `applied`, `closed`. |
| GET `/student/opportunities/{id}` | student | Whitelisted columns plus `checks[]` (label, pass, the student's own value, `informational`). `404` if the opportunity is not published. |
| GET `/student/drives` | student | Drives for opportunities the student is eligible for or applied to. |
| GET `/student/announcements` | student | |
| GET `/student/notifications`, POST `/student/notifications/{id}/read` | student | |
| GET `/student/documents` | student | Metadata only. |
| POST `/student/documents` | student | Multipart. Field `docType`, file PDF up to 5 MB. Replaces the current document of that type. |
| GET `/student/documents/{id}/url` | student | Signed URL, 60 seconds. |
| DELETE `/student/documents/{id}` | student | Blocked if referenced by an active application. |

### 3.8 Application APIs

| Method and path | Who | Notes |
|---|---|---|
| POST `/student/opportunities/{id}/apply` | student | Body `{ documentIds? }`. Runs `fn_apply`. Codes: `NOT_PUBLISHED`, `DEADLINE_PASSED`, `NOT_ELIGIBLE`, `MISSING_DOCUMENTS`, `ALREADY_APPLIED`. |
| GET `/student/applications`, GET `/student/applications/{id}` | student | With stage history. |
| POST `/applications/{id}/advance` | owner, Team Lead, Super Admin | One stage forward. Notifies the student. |
| POST `/applications/{id}/reject` | owner, Team Lead, Super Admin | Marks not selected. Notifies the student. |
| GET `/applications/{id}/documents/{docId}/url` | staff in scope | Signed URL for an applicant's document. |

### 3.9 Notifications (staff)

| Method and path | Who | Notes |
|---|---|---|
| GET `/notifications` | staff | Own only. |
| POST `/notifications/{id}/read`, POST `/notifications/read-all` | staff | |

### 3.10 Admin APIs

All under `/admin`, Admin Console and Slack only.

| Method and path | Who | Notes |
|---|---|---|
| GET `/admin/overview` | `manageUsers` | Counts of users, teams, departments, engagements, published opportunities, students, applications, and recent audit events. |
| GET, POST `/admin/users` | `manageUsers` | List with filters (query, role, status), create (also creates the Supabase Auth invite). Returns owned engagement counts. |
| PATCH `/admin/users/{id}` | `manageUsers` | Name, email, role, team, status. Applies A16 rules. |
| POST `/admin/users/{id}/deactivate`, `/activate` | `manageUsers` | Blocks if open engagements remain or the user leads a team. |
| POST `/admin/users/{id}/transfer-engagements` | `manageUsers` | Body `{ toUserId }`. |
| GET, POST `/admin/teams` | `manageUsers` | |
| PATCH `/admin/teams/{id}` | `manageUsers` | |
| PUT `/admin/teams/{id}/lead` | `manageUsers` | |
| POST `/admin/teams/{id}/coordinators` | `manageUsers` | Body `{ userId }`. Moves the coordinator and their engagements. |
| GET, POST `/admin/departments`, PATCH `/admin/departments/{id}` | `configSystem` | Includes `courses[]`. Deactivation keeps existing engagements and stops new ones. At least one department must stay active. |
| GET `/admin/permissions`, PUT `/admin/permissions` | read: `manageUsers`, write: `configSystem` | Matrix of role by permission. The Super Admin row is locked. Visibility rules are returned read-only. |
| GET, PUT `/admin/settings` | `configSystem` | Academic year, notification toggles, reminder days. |
| GET `/admin/audit` | `manageUsers` or `viewManagement` | Filters `q`, `actor`, `action`, `targetType`, `from`, `to`. Cursor pagination. |
| GET `/admin/audit/export` | `manageUsers` | CSV. Exports are themselves audited. |
| POST `/admin/students/import` | `configSystem`, non-production only | CSV of synthetic students, validated against departments and courses, flagged `is_synthetic`. |
| POST `/admin/announcements` | `configSystem` | |

### 3.11 Slack-specific endpoints

The Slack app uses the same endpoints above with the acting-user headers. Two extras:

| Method and path | Who | Notes |
|---|---|---|
| POST `/internal/slack/notify` | worker only | Sends a queued notification as a Slack direct message and records the result on the outbox row. |
| GET `/internal/slack/options/companies?query=` | Slack credential with acting user | Backs the company `external_select` and returns Slack option objects. Same rules as `/companies`. |

---

## 4. Deliverable E: Phased Development Plan

Phases are sequential where a dependency is shown. Phases 3, 4 and 5 can run in parallel once phase 2 is done. Each phase ends with a short written summary in `docs/progress.md` and a green CI run.

### Phase 0: Foundations
**Depends on:** nothing.
**Deliver:** monorepo skeleton, tooling, CI pipeline, environment validation, secret scanning, `docs/` populated (this blueprint, the prototype source, an empty assumptions log), `supabase` local project, shared `contracts` package with enums and error codes, design tokens extracted from `docs/wireframe-prototype/css/styles.css`.
**Accept:** `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test` all pass on an empty skeleton in CI. `supabase start` works from a clean checkout. A deliberate service-role string in a frontend file fails CI.

### Phase 1: Database, RLS and seed
**Depends on:** phase 0.
**Deliver:** migrations 0001 to 0010, all `fn_*` functions, generated types, idempotent seed with nine staff identities and synthetic students, pgTAP suite.
**Accept:** migrations apply to an empty database and re-apply cleanly in CI. pgTAP proves: visibility for every role against every seeded engagement (section 6.2), no table is readable by `anon`, authenticated users cannot update workflow columns, the audit table rejects update and delete, duplicate engagements are rejected for same company, department and year but allowed across departments, a duplicate application is rejected. Required tests 3 to 9, 13 and 14 pass at database level.

### Phase 2: API and authentication
**Depends on:** phase 1.
**Deliver:** Fastify service with JWT verification, the request-scoped RLS context, the Slack acting-user credential, all endpoints in section 3 for companies, engagements, opportunities, applications, notifications and admin, OpenAPI document, idempotency, error mapping, rate limits, structured logs.
**Accept:** every endpoint has an integration test per role. Cross-scope reads return the identical 404 body. A request with a service-role token from a browser origin is rejected. A deactivated user's token stops working immediately. A role change takes effect on the next request.

### Phase 3: Admin Console
**Depends on:** phase 2.
**Deliver:** Next.js app with sign-in, overview, user directory (including transfer engagements), role assignment, team configuration, hierarchy view with visibility rules, department and course configuration, permission matrix with the locked Super Admin row and read-only visibility scope table, system configuration, audit history with filters and export, company master list. Access denied view for non-Super Admins.
**Accept:** every action calls a real API and survives reload. Removing `approveLead` from Team Lead in the matrix makes the approval endpoint return 403 for a Team Lead. Moving a coordinator changes which Team Lead can see their leads. Screens match the wireframe layout and wording.

### Phase 4: Slack application
**Depends on:** phase 2.
**Deliver:** Bolt app with signature verification, user linking, App Home for all four roles, all modals in section 1.6, the three-step convert modal with autosave, `/placement search`, DM notifications through the outbox worker, event de-duplication.
**Accept:** the ten-step EY scenario from the prototype guided demo runs end to end in a real Slack workspace using the nine test accounts. Coordinator B never sees Coordinator A's lead in Home, search, company picker or any message. Slack retries do not create duplicate records. A user with no linked account sees a clear message.

### Phase 5: Student Portal
**Depends on:** phase 2.
**Deliver:** responsive Next.js app with sign-in (password plus the SSO placeholder), dashboard, profile and academic record, document upload, opportunities list with filters, opportunity detail with the full eligibility check list, apply flow, My Applications with stage tracker, drives, announcements, notifications.
**Accept:** unpublished opportunities cannot be fetched by id. An ineligible student has no working apply control and the API rejects a forced call. A duplicate apply attempt, including two parallel requests, yields exactly one application. Mobile layouts pass at 375 px width.

### Phase 6: Cross-application integration and notifications
**Depends on:** phases 3, 4 and 5.
**Deliver:** worker with outbox draining, retry and backoff, deadline reminders, every notification in Appendix B wired to its trigger, Slack and portal links resolving to the right records, department progress and team comparison reports.
**Accept:** the full flow from lead creation in Slack to a student applying in the portal, with every notification delivered once. A failed Slack delivery is retried and does not block the database transaction.

### Phase 7: Hardening and end-to-end testing
**Depends on:** phase 6.
**Deliver:** the full test suite in section 6, security review checklist, performance check at 5,000 engagements and 20,000 students, accessibility pass, documentation.
**Accept:** all 14 required scenarios and every test in section 6 pass in CI. No high severity finding open. Lists respond under 300 ms at the seeded volume.

### Phase 8: Prototype deployment
**Depends on:** phase 7.
**Deliver:** Supabase project with migrations and seed applied, Vercel deployments of portal and console, Render services for API, Slack app and worker, Slack app configured in the real workspace, runbook (`docs/runbook.md`) covering deployment, secrets rotation, seed reset and known limitations, and a demo script matching the wireframe's guided demos.
**Accept:** a person who has never seen the system can follow the runbook and complete the EY scenario. All deployed endpoints use HTTPS. No service-role key is present in any Vercel project.

---

## 5. Open questions for the placement team

These do not block development. Each has a default recorded in section 0.3.

1. Is the generic duplicate message acceptable given it reveals that an engagement exists (A3)?
2. Should the Manager be able to approve leads as well as view them (A9)?
3. Who covers for an absent Team Lead (A10)?
4. After an engagement is closed or converted, may the same company and department be engaged again in the same academic year (A4)?
5. Which document types are required for which opportunities, beyond Resume (A6)?
6. Where will the authoritative student academic record come from, and in what format, when the prototype moves to real data (A13)?
7. Should Team Leads be able to create leads personally or reassign a lead within the team?

---

## 6. Deliverable F: Testing Plan

### 6.1 Test layers

| Layer | Tooling | Scope |
|---|---|---|
| L1 Database | pgTAP | RLS, privileges, constraints, every `fn_*` function, state machines |
| L2 API integration | Vitest and Supertest against a real local Postgres | Each endpoint per role, error shapes, idempotency, concurrency |
| L3 Slack handlers | Vitest with a fake Slack client and the Bolt test receiver | Home and modal payloads per role, ack timing, retry handling, notification content |
| L4 End to end | Playwright | Portal and console flows, with API-driven setup |
| L5 Slack workspace smoke | Manual script plus a guided checklist | The ten-step scenario in the real workspace |
| L6 Security | Scripted probes, secret scan, dependency audit | Section 6.5 |
| L7 Non-functional | k6 or autocannon, axe | Performance and accessibility |

### 6.2 Role and visibility matrix (L1 and L2)

Computed from the seed, never hardcoded numbers. For every identity and every engagement, assert whether it can: list it, open it by id, find it through search, find it through the company picker, receive it in a notification, and act on it. Expected rule:

| Identity | Sees an engagement when |
|---|---|
| Coordinator X | `owner = X` |
| Team Lead of team T | owner's team is T |
| Placement Manager | always |
| Super Admin | always |
| Student | never |

As a cross-check against the reference prototype seed of 11 engagements, the visible counts are: Super Admin 11, Manager 11, Team Lead 1 six, Team Lead 2 five, Coordinators A, B, C and E two each, Coordinator D three.

### 6.3 Required scenarios

| # | Scenario | Layers | Expected result |
|---|---|---|---|
| 1 | Coordinator A creates a lead (EY, Law) | L1, L2, L3, L4 | Draft created, then submitted. Pending approval. Team Lead 1 notified. Audit row written. |
| 2 | Team Lead 1 approves the lead | L1, L2, L3 | Approved. Coordinator A notified. Company becomes published. Approval trail row. |
| 3 | Coordinator B cannot view Coordinator A's lead | L1, L2, L3 | Absent from list, search and company picker engagement data. Direct fetch by id returns the same 404 as a non-existent id. Slack deep link shows the same not-found message. |
| 4 | Team Lead 1 can view the complete lead | L1, L2, L3 | Contacts, activities, notes, outcomes, confirmation and approval trail all returned. |
| 5 | Team Lead 2 cannot access Team 1 private leads | L1, L2, L3 | Empty list for Team 1 records, 404 by id, no search hits, no counts in reports that reveal Team 1 leads. |
| 6 | Manager can view leads across both teams | L1, L2, L3 | All engagements from both teams including pending ones. |
| 7 | Super Admin can view all records | L1, L2 | All engagements, opportunities, users, audit entries. |
| 8 | Coordinator cannot directly convert a lead | L1, L2, L3 | Convert returns 403 (record visible, permission missing). Direct SQL attempt through the API role fails. The Slack UI shows no convert control. Request conversion works only after confirmation. |
| 9 | Team Lead can convert an approved lead | L1, L2, L3 | With a confirmed or requested lead, an opportunity is created and linked, the engagement status is converted, the owner is notified. An unapproved lead returns `INVALID_TRANSITION`. |
| 10 | Unapproved opportunities are not visible to students | L1, L2, L4 | Draft, pending review and returned opportunities are absent from lists, and fetch by id returns 404, for every student. |
| 11 | Eligible students can apply | L1, L2, L4 | Application created at stage Applied with an eligibility snapshot. Owner and Team Lead notified. |
| 12 | Ineligible students cannot apply | L1, L2, L4 | No working apply control in the UI. A forced API call returns `NOT_ELIGIBLE` with the failing checks. No row written. Run once per hard rule (low CGPA, Class 10, Class 12, active backlogs, historical backlogs, graduation year, department, course). |
| 13 | EY can have independent Law and MBA engagements | L1, L2, L3 | Coordinator A creates EY / Law and Coordinator B (same team) creates EY / MBA. Both succeed with separate owners, statuses, activities and opportunities. Repeat with Coordinator D (other team) creating EY / MBA. A second EY / Law in the same academic year is blocked as a duplicate. No coordinator sees another's engagement. |
| 14 | Duplicate applications are prevented | L1, L2, L4 | Second apply returns `ALREADY_APPLIED`. Two simultaneous requests produce exactly one row. |

### 6.4 Additional workflow scenarios

| # | Scenario | Expected result |
|---|---|---|
| 15 | Return then resubmit | Team Lead returns with a reason. Owner edits and resubmits. Approval trail shows submit, return, resubmit. A return without a reason is rejected. |
| 16 | Reject | Rejected engagement is terminal and does not block a new engagement for the same company and department. |
| 17 | Submit with missing recruiter email | `VALIDATION_FAILED` naming the field. |
| 18 | Opportunity completeness | Submitting with any required field missing returns `INCOMPLETE_OPPORTUNITY` listing every missing field. A past deadline is rejected. |
| 19 | Opportunity review | A user without `reviewOpportunity` cannot publish. Return requires a note. After publish the placeholder drive exists. |
| 20 | Permission toggle | Removing `approveLead` from Team Lead stops approvals immediately, without a restart or new token. Restoring it re-enables them. The Super Admin row cannot be unchecked. |
| 21 | Move coordinator | After moving Coordinator A to Team 2, Team Lead 2 sees A's leads and Team Lead 1 does not. |
| 22 | Deactivation guard | Deactivating a coordinator with open leads is blocked until the leads are transferred. |
| 23 | Team Lead change | Replacing a Team Lead updates team visibility and the approval routing for pending leads. |
| 24 | Status locks | Status cannot be changed while conversion is requested. Participation confirmed cannot be set without a confirmation record. |
| 25 | Deadline enforcement | An application after the server date passes the deadline returns `DEADLINE_PASSED`, even if the client clock is changed. |
| 26 | Missing documents | Applying without a required document returns `MISSING_DOCUMENTS` listing the types. |
| 27 | Stage progression | Advance moves one stage at a time to Selected. Reject ends the application. The student is notified each time. |
| 28 | Optimistic concurrency | Two simultaneous edits of the same engagement: one succeeds, one gets `VERSION_CONFLICT`. |
| 29 | Slack retry | Redelivering the same Slack payload does not create a second record or a second notification. |
| 30 | Unlinked Slack user | Gets the not-linked message and no data. |

### 6.5 Security tests (L6)

1. The anon key cannot read any table. PostgREST requests to the project URL for `app` tables return nothing.
2. A student token cannot call staff endpoints and a staff token cannot call student endpoints.
3. A student cannot read another student's application, document or profile, by id or by URL guessing.
4. Invoking any `fn_*` function with an engagement id the caller cannot see returns `NOT_FOUND`, never a distinguishable error.
5. A coordinator cannot set `owner_id`, `approval`, `status`, `conversion` or `team_id` through any endpoint or direct SQL as the API role.
6. A deactivated user's token and a deleted Supabase Auth user are rejected.
7. A forged `X-Acting-User` header without the Slack credential is rejected. A Slack credential with an expired timestamp is rejected.
8. A Slack request with a bad signature is rejected.
9. Service-role key and database URL do not appear in any frontend bundle, build log or source map. The CI secret scan covers this.
10. File upload: non-PDF, oversize, double extension and path traversal names are rejected. Signed URLs expire. A student cannot request another student's document URL.
11. Audit log: every mutation in the test suite produced a row with actor, action, target. Update and delete on `audit_events` fail.
12. Error bodies and logs never contain tokens, resume content or other users' lead data. Existence cannot be probed by timing differences beyond a documented tolerance on the 404 path.
13. Input fuzz on every Zod schema, including oversized strings, unicode and HTML. Output is escaped in the portal, console and Slack messages (no mrkdwn injection from company names or notes).
14. Dependency audit has no critical findings. CORS allows only the two Vercel origins. Rate limits trigger.
15. Duplicate check cannot be used to enumerate: the response never includes owner, team, status or dates for engagements the caller cannot see, and the rate limit applies.

### 6.6 End-to-end journeys (L4 and L5)

1. **Full lifecycle:** the ten steps from the prototype guided demo. Coordinator A creates EY / Law in Slack, Team Lead 1 sees it and approves, Coordinator B cannot see it, the Manager sees it, A records confirmation and requests conversion, Team Lead 1 converts and submits the opportunity, the Manager approves, Ananya Verma (Law, eligible) sees and applies in the portal, the Team Lead advances the application, the student sees the new stage.
2. **Return path:** Wipro lead returned, edited, resubmitted, approved.
3. **Admin journey:** create a user, move a coordinator, transfer leads, toggle a permission, confirm the effect in Slack and the API, inspect the audit log.
4. **Student journey:** sign in, view a profile, upload a resume, browse, open an ineligible opportunity and read why, apply to an eligible one, track the stage.

### 6.7 Non-functional

- Performance: list endpoints under 300 ms at 5,000 engagements and 20,000 students on the prototype instance. RLS-heavy queries are checked with `EXPLAIN` and the needed indexes added.
- Accessibility: automated axe checks on portal and console pages, keyboard operation of every form, visible focus, labels on every input. Colour is never the only signal.
- Responsiveness: portal at 375, 768 and 1366 px widths. Console usable from 1024 px.
- Localisation: every date shown to a person uses `dd MMM yyyy`.

### 6.8 CI gates

A pull request cannot merge unless: lint, typecheck, L1, L2, L3, secret scan and dependency audit pass. L4 runs on every pull request against a preview environment. The 14 required scenarios are tagged `@required` and their failure blocks release.

---

## Appendix A: Wireframe screen inventory and production mapping

Source files are in `docs/wireframe-prototype/js/`.

### A.1 Slack application

| Role | Screens in the prototype | Production |
|---|---|---|
| Coordinator | Home, My Leads, Create Lead, Edit Lead, Lead Detail, Request Conversion (modal), My Opportunities, Opportunity detail, Search, Messages, About | App Home views, modals, `/placement search`, DMs. About becomes the App Home help text. |
| Team Lead | Team Dashboard, All Team Leads, Pending Approval Queue, Lead Detail with Approve, Return, Reject, Conversion Queue, Convert to Opportunity, Edit Opportunity, Team Opportunities, Opportunity detail with applicants and stage controls | Same surfaces. Convert is the three-step modal. |
| Manager | Overall Dashboard, Team 1 and Team 2 tabs, All Leads, Pending Approvals (read), Converted Opportunities, Opportunity Review, Department-wise Progress | App Home views. |
| Super Admin | All Manager screens, Users and Teams, link to Admin Console | Manager views plus a link to the console. |
| Modals | Decide (return, reject), Record confirmation, Log activity, Add outcome, Add contact, Request conversion, Return opportunity, Change Team Lead, Move coordinator | Slack modals. Change Team Lead and Move coordinator live in the console only. |
| Not built | Visibility check, role switcher, guided demos, reset | Replaced by automated tests. |

### A.2 Student Portal

Sign in (ID or email, password, SSO placeholder), Dashboard (profile completion ring, tiles, eligible opportunities, applications, drives, announcements), Opportunities (search, department filter, eligible, not eligible, applied filters), Opportunity detail (role details, About the role, skills, eligibility check list with an informational marker for skills and additional criteria, drive, Apply panel), Apply confirmation modal, My Applications (stage tracker), Placement Drives, Profile (university record read-only including Class 10, Class 12, active and historical backlogs; phone, career interest, skills, resume).

### A.3 Admin Console

Overview, User Directory (filters, add, edit, activate, deactivate, Transfer leads), Role Assignment, Team Configuration (change Team Lead, add coordinator, move coordinator, create team), Hierarchy Configuration (tree, unassigned coordinators, visibility rules), Department Configuration (courses, one per line), Permission Management (matrix, fixed visibility scope table), System Configuration, Audit History (search and type filter, export).

---

## Appendix B: Notification catalogue

| Event | Recipient | Channel | Message pattern |
|---|---|---|---|
| Lead submitted or resubmitted | Team Lead of the owner's team | Slack DM, in-app | Lead approval needed: {Company} / {Department}, submitted by {Owner}. |
| Lead approved | Owner | Slack DM, in-app | {Company} / {Department} was approved by {Team Lead}. You can now manage it in My Leads. |
| Lead returned | Owner | Slack DM, in-app | ... was returned for modification by {Team Lead}. Reason: {reason}. |
| Lead rejected | Owner | Slack DM, in-app | ... was rejected by {Team Lead}. Reason: {reason}. |
| Conversion requested | Team Lead | Slack DM, in-app | Conversion requested: {Company} / {Department}, by {Owner}. The company has confirmed participation. |
| Lead converted | Owner | Slack DM, in-app | ... was converted to opportunity {code} by {Team Lead}. |
| Opportunity submitted | Every `reviewOpportunity` holder except the submitter | Slack DM, in-app | Opportunity review needed: {Company}, {Title}, submitted by {Team Lead}. |
| Opportunity returned | Team Lead who converted | Slack DM, in-app | ... was returned by {Reviewer}. Reason: {note}. |
| Opportunity published | Owner and converting Team Lead | Slack DM, in-app | ... was approved and published by {Reviewer}. |
| Student applied | Owner and Team Lead | Slack DM, in-app | {Student} applied to {Title} at {Company}. |
| Stage changed or not selected | Student | In-portal | Your application for {Title} moved to {Stage}. |
| Deadline reminder | Students eligible and not applied | In-portal | {Title} closes on {dd MMM yyyy}. |
| Assigned, moved or made Team Lead | The user | Slack DM, in-app | Welcome and role or team change messages. |
| Leads transferred | New owner | Slack DM, in-app | {n} lead(s) were transferred to you from {Name}. |

Slack messages never include data the recipient is not authorised to see. A Team Lead DM can name the lead because the recipient has scope over it.

## Appendix C: Audit action catalogue

Lead created, Lead submitted, Lead approved, Lead returned, Lead rejected, Lead status changed, Confirmation recorded, Conversion requested, Lead converted, Opportunity saved, Opportunity submitted, Opportunity published, Opportunity returned, Application submitted, Application advanced, Application rejected, User added, User updated, User deactivated, Team Lead changed, Coordinator moved, Leads transferred, Department added, Department updated, Permission changed, Configuration changed, Document uploaded, Audit exported. Each row stores actor, role at the time, target type and id, a readable target label and a `detail` JSON of old and new values for edits.

## Appendix D: Key validation rules

**Lead form:** company name required. Department required. For submission also industry, headquarters city, summary, at least one recruiter with a name, and a valid recruiter email. Website stored without the scheme.

**Opportunity form:** see the completeness rule in section 2.3. CGPA 0 to 10, percentages 0 to 100, backlog limits whole numbers 0 or more, deadline not in the past, openings 1 or more, graduation year within a sensible range (current academic year to plus 4).

**Student upload:** PDF, 5 MB, one current document per type.

**Conversion request:** roles text required, openings 1 or more, timeline and note optional.

**Reasons:** return and reject reasons, and opportunity return notes, are required and trimmed.
