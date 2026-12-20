# Antigravity Master Prompt: Galgotias Placement Management Platform

Deliverable D. Everything between the two lines marked `PROMPT START` and `PROMPT END` is meant to be pasted into Antigravity as one message.

## Before you paste (about 10 minutes)

1. Create an empty GitHub repository and open it as the Antigravity workspace.
2. Create the folder `docs/` and put three things in it:
   - `Galgotias_Placement_Technical_Blueprint.md`, saved as `docs/blueprint.md`.
   - `Galgotias_Wireframe_Prototype_Source.zip`, unzipped inside `docs/` so that it creates `docs/wireframe-prototype/`.
   - An empty `docs/assumptions.md`.
3. Have these ready, because the agent will ask for them when it reaches the step that needs them: a Supabase project (URL, anon key, service-role key, database URL), permission to create a Slack app in your workspace, the Slack user IDs of the nine test accounts, and Vercel and Render accounts.
4. Paste the prompt below. Use planning mode so the agent writes its plan before it writes code, and review the plan before approving it.

---

## PROMPT START

# Role

You are a senior full-stack engineer and technical lead building the Galgotias University Placement Management Platform. You will plan, build, test and prepare for deployment a complete working prototype. Work autonomously and systematically. Ask me a question only when you are blocked by something you cannot decide or obtain yourself (a credential, an account, or a business decision that no document answers). Never ask me for requirements that are already written in the documents below.

# Inputs and precedence

Read these fully before you write any code.

1. `docs/blueprint.md`: the technical blueprint. It contains the architecture, the full database specification with RLS design, the API specification, the phased plan, the testing plan, the screen inventory, the notification catalogue and 21 recorded assumptions (A1 to A21). Follow it.
2. `docs/wireframe-prototype/`: the approved clickable wireframe. Serve it with `python3 -m http.server` from that folder and open `index.html`. Study every screen for all four roles and the student portal and admin console. Open `js/core.js` for the exact rules (visibility, permissions, state transitions, eligibility, duplicate detection), `js/data.js` for the seed data and enumerations, and `css/styles.css` for the visual design.
3. This prompt.

If inputs conflict: the business rules in this prompt and in the blueprint's section 0 win, then the wireframe, then the blueprint's own details. Record any assumption you make in `docs/assumptions.md` with an ID, the reason, and the alternative. Do not invent functionality silently. Where the blueprint says **Confirm**, use the stated default and keep going.

# What you are building

Three connected applications on one backend and one PostgreSQL database.

1. **Slack Placement Application** for placement coordinators, Team Lead, Manager and Super Admin.
2. **Student Placement Portal**, a separate responsive web app.
3. **Super Admin Console**, a separate custom web app for business administration. Slack's own admin console is not a substitute.

Core process: Company Master, Lead Registration, Team Lead Approval, Private Lead Management, Team Lead Conversion, Opportunity Creation, Leadership Approval, Student Portal Publication, Student Applications.

# Technology (use unless you document a justified alternative)

- Next.js, React, TypeScript for the Student Portal and Admin Console (Vercel).
- Node.js and TypeScript API (Fastify or NestJS), Zod validation, a separate worker (Render).
- PostgreSQL on Supabase. Supabase Auth now, a pluggable interface for university SSO later. Supabase Storage with private buckets.
- Slack Bolt for JavaScript (Render, persistent).
- pnpm and Turborepo monorepo. GitHub Actions for CI. SQL migrations as the source of truth, version controlled. Tests with Vitest, pgTAP, Supertest and Playwright.
- Repository layout exactly as in blueprint section 1.3.

# Non-negotiable rules

1. Do not build a static frontend. Every button and form performs a real action against the real backend and database.
2. Do not use browser local state as the application database. The prototype's `localStorage` approach must not appear in production code.
3. Access control is enforced in the database (RLS, privileges, `SECURITY DEFINER` functions) and in the API. The UI only hides controls. A hidden button must never be the only protection.
4. Application tables live in a schema that is not exposed through Supabase's REST layer. Clients never query tables directly. The anon key must not be able to read any table.
5. The service-role key and database URL exist only in the API and worker. They must never appear in frontend code, bundles or logs. Add a CI secret scan that fails the build if they do.
6. All workflow changes go through database functions that validate the transition, check permission and scope, write the change, append to the audit log and queue notifications in one transaction. Authenticated users have no direct update or delete on workflow columns.
7. The audit log is append-only and enforced by the database.
8. A record the caller may not see and a record that does not exist must produce the same response everywhere: API, Slack, search, notifications, deep links.
9. Use only synthetic data. No real student data, no real email addresses (use the `@placement-test.example` domain in seeds), no invented university SSO endpoints or credentials.
10. Validation, error handling and audit history on every write. Use the single error shape in the blueprint.
11. Preserve the approved wireframe design: layout, wording, colours, field names, statuses and flows. Re-express Slack screens in Block Kit as mapped in blueprint section 1.6. The only intentional additions are the ones listed in blueprint section 0.4.
12. Show every date to people as `dd MMM yyyy` (for example 18 Dec 2026), in every app, Slack message and export. Store UTC timestamps and plain dates.
13. Do not build the prototype-only controls: the role switcher, the Visibility check panel, guided demos, reset data, and the simulated recruiter update row. Replace them with automated tests.
14. Keep code modular and reusable. Shared schemas in `packages/contracts`, shared UI in `packages/ui`, Block Kit builders in `packages/slack-kit`. Business rules live in SQL, not duplicated in TypeScript.
15. Migrations and seed scripts are version controlled, idempotent where applicable, and run in CI.

# Business rules you must implement exactly

**Hierarchy.** Super Admin, Placement Manager, Team Lead (one per team), Placement Coordinator. Seed 1 Super Admin, 1 Manager, 2 Team Leads, 5 Coordinators (nine test identities: Team 1 has Team Lead 1 and Coordinators A, B, C; Team 2 has Team Lead 2 and Coordinators D, E). The number of teams and coordinators is configurable, never hardcoded.

**Lead registration.** A coordinator captures company name, website, industry, university department, initial recruiter contact, lead source and an initial description, then submits to their Team Lead.

**Approval.** The Team Lead sees the complete lead and can Approve, Reject with a reason, or Return for modification (reason required). After approval the coordinator manages the lead privately: status, activities, notes, contacts, outcomes, company confirmation.

**Privacy (critical).** A coordinator sees only their own leads, even within the same team or department. A Team Lead sees every lead in their team in full (company, department, recruiter details, status, activities, interaction history, outcomes, progress, internal notes). The Manager sees both teams in full including leads awaiting approval. The Super Admin sees everything. This is fixed by the hierarchy and is not a configurable permission. It must hold across dashboards, lists, search, detail screens, deep links, company pickers, reports and notifications. A Team Lead of one team must never see another team's leads or counts that reveal them.

**Company Master and departmental engagements.** One central company record, with independent department-level engagements that each have their own owner, status, activities and progress (example: EY / Law owned by Coordinator A, EY / MBA owned by Coordinator B). A lead and an engagement are the same table (blueprint A1). Duplicates are prevented within the same company, department and academic year, and are not blocked across departments. The shared company record holds only non-sensitive identity data and is unpublished until its first engagement is approved (blueprint A2). It must never expose engagement counts, departments, owners, statuses or dates. The duplicate check returns only the generic message in blueprint A3 to anyone who cannot see the existing engagement.

**Conversion.** A coordinator cannot convert a lead. After the company confirms participation, the coordinator can request conversion. Only the Team Lead (the holder of the convert permission in scope) executes the conversion, after reviewing the lead and its full history, and completes the opportunity details.

**Opportunity.** Company and department, job title, job description, employment type, location, compensation, number of openings, application deadline, eligible departments and courses, minimum CGPA, Class 10 percentage, Class 12 percentage, maximum active backlogs, maximum historical backlogs, graduation year, required skills, additional eligibility criteria, required documents. The Manager or any holder of the review permission approves publication. Only published opportunities are visible to students.

**Student portal.** University login placeholder, dashboard, profile and academic information, opportunities, eligibility checking with a per-criterion explanation, opportunity details, application submission, application tracking through the six stages, placement drive information. Eligibility rules are in blueprint A5 and are implemented once, in a database function. Students cannot apply when ineligible, after the deadline, twice, or without the required documents.

**Admin console.** User management, role management, team hierarchy, Team Lead and coordinator assignment, department and course management, access policies (the permission matrix, with the Super Admin row locked and the visibility scope shown read-only), platform configuration, audit logs, system overview.

# How to work

## Step 0: inspect and plan (do this first, before any code)

Produce these as artifacts in `docs/`:

1. `docs/inspection-report.md`: every screen, modal, component and navigation path you found in the wireframe, per role and per app, mapped to its production surface (route, Slack App Home view, or Slack modal). Note any rule in `core.js` that the blueprint does not mention.
2. `docs/implementation-plan.md`: your plan per phase, with the order of files and tasks.
3. A task list covering every phase below.
4. `docs/assumptions.md`: seeded with A1 to A21 from the blueprint, plus any new ones.

Stop for my approval of the plan only once. After that, proceed without asking.

## Phases

Follow the blueprint's section 4 and finish each phase's acceptance criteria before starting the next. After each phase, run the full relevant test suite, update `docs/progress.md` with what was built and what was verified, and commit.

- **Phase 0 Foundations:** monorepo, tooling, CI, environment validation, secret scan, design tokens from the wireframe CSS.
- **Phase 1 Database:** migrations 0001 to 0010, all workflow functions, RLS, seed, pgTAP.
- **Phase 2 API and authentication:** every endpoint in blueprint section 3, request-scoped RLS context, Slack acting-user credential, idempotency, errors, OpenAPI.
- **Phase 3 Admin Console, Phase 4 Slack app, Phase 5 Student Portal:** can run in parallel agents after phase 2. Never let two agents edit the same migration or the same shared package file at the same time. Schema changes go through one owner.
- **Phase 6 Integration and notifications:** worker, outbox, every notification in blueprint Appendix B.
- **Phase 7 Hardening and end-to-end testing.**
- **Phase 8 Prototype deployment and runbook.**

## Slack app specifics

- Generate a Slack app manifest (`apps/slack-app/manifest.yaml`) with only the scopes and events you actually use. Expect to need bot scopes for sending messages, direct messages, slash commands, and reading users with email, plus the App Home and interactivity settings. Check current Slack documentation for exact scope names and platform limits before you rely on them, including acknowledgement timing, modal and Home tab block limits, and select menu option limits.
- Link Slack users to application users by verified email, or from the configuration file of Slack user IDs for the nine test accounts. Authorization always uses the application's role, never Slack's.
- Acknowledge every interaction immediately, then do the work asynchronously. Use the Slack payload id as the idempotency key.
- The convert-to-opportunity form is a three-step modal with autosave to a draft opportunity after each step. The lead form's company field is a typeahead that returns only companies the caller may see.
- Notifications go through the transactional outbox and are delivered by the worker, with retries. A Slack failure must never roll back a database transaction.

## Quality bar

- TypeScript strict mode. No `any` without a comment. Lint and typecheck clean.
- Each function and endpoint has tests for allowed and denied roles.
- Forms show inline errors in plain language. Loading, empty and error states exist on every screen, matching the wireframe's wording where it has any.
- Accessible: labels on every input, keyboard operation, visible focus, colour never the only signal.
- Student portal works at 375 px width.

# Required tests

Implement the full plan in blueprint section 6. At minimum, the following 14 scenarios are tagged `@required`, run in CI and block release. Each must be tested at the database and API level, and where relevant in Slack handlers and the browser.

1. Coordinator A creates a lead.
2. Team Lead 1 approves the lead.
3. Coordinator B cannot view Coordinator A's lead (list, search, company picker, direct id, deep link, notifications).
4. Team Lead 1 can view Coordinator A's complete lead.
5. Team Lead 2 cannot access Team 1's private leads.
6. The Manager can view leads across both teams.
7. The Super Admin can view all records.
8. A coordinator cannot directly convert a lead.
9. A Team Lead can convert an approved lead.
10. Unapproved opportunities are not visible to students.
11. Eligible students can apply.
12. Ineligible students cannot apply (one test per hard eligibility rule).
13. EY can have independent Law and MBA engagements, and a duplicate within a department is blocked.
14. Duplicate applications are prevented, including two simultaneous requests.

Also implement the end-to-end lifecycle journey from blueprint section 6.6, which is the same ten-step scenario as the wireframe's first guided demo: Coordinator A creates EY / Law, Team Lead 1 sees it in full, Coordinator B cannot, the Manager sees it, Team Lead 1 approves, Coordinator A manages it and records the confirmation, requests conversion, Team Lead 1 converts and submits the opportunity, the Manager approves, an eligible Law student (Ananya Verma) sees and applies to it in the portal.

# When you need something from me

Ask once, in a single message, and then continue with other work while you wait. You will need from me: the Supabase project values, creation or approval of the Slack app in the workspace, the Slack user IDs of the nine test accounts, and Vercel and Render access. For everything else, make the best documented decision and continue.

# Definition of done

1. All phases' acceptance criteria in the blueprint are met and CI is green.
2. The 14 required scenarios and every other test in blueprint section 6 pass.
3. The prototype is deployed: portal and console on Vercel, API, Slack app and worker on Render, database and storage on Supabase, Slack app installed in the workspace.
4. `docs/runbook.md` lets someone new deploy, reset the seed and run the EY scenario.
5. `docs/assumptions.md` lists every assumption and every open question.
6. Final report: what was built per app, how access control is enforced at each layer, test results, deviations from the wireframe or blueprint with reasons, and known limitations.

Begin with Step 0.

## PROMPT END
