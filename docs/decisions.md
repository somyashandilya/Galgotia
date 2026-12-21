# Two business decisions needed before go-live

Prepared 21 Dec 2026. Each decision has a recommendation, what it means in practice, and what is built today. Both can be answered in one line each.

## 1. University authentication

**What exists today.** Students and staff sign in with Supabase Auth (email and password). The API matches the signed-in email to a staff account or a student record and refuses anyone not on file. A deactivated person is refused on every request. Sign-in through the university's own system is not built, because the system the university uses is not known.

| Option | What it means | Effort and dependency |
|---|---|---|
| **A. Email and password in Supabase Auth** (today) | Works immediately. Accounts exist only for people on file. Passwords and resets are managed by Supabase. | None. Weakest: separate password for students, no tie to the university's account lifecycle, no university-enforced second factor. |
| **B. Sign in with the university's Microsoft 365 or Google Workspace account (OIDC/OAuth), restricted to the university email domain** | Students use the account they already have. Unknown emails are refused. Leaving the university can switch the account off at the source. | Small build (a "Continue with ..." button on both web apps plus the Supabase provider setting). Needs the university's IT to register the application and approve consent. |
| **C. SAML single sign-on with the university's identity provider** | Same outcome as B for IT teams that standardise on SAML. | Larger setup, depends on the identity provider and on the Supabase plan that offers SAML (to be confirmed with Supabase). Needs IT to exchange metadata. |

**Recommendation.** Use A for your acceptance testing with the synthetic accounts, and move to B for real use once you know whether the university runs Microsoft 365 or Google Workspace. Choose C only if the university insists on SAML. Staff can use the same sign-in; Slack linking by work email continues to work alongside it.

**Implications of B or C.**
- Matching stays by the university email in the student table, so the student data feed (decision 2) must carry each student's university email.
- Nobody is created automatically on first sign-in; a person not in the table sees "not a placement account", as now.
- University IT must approve the app registration. Allow time for that.
- Password reset and multi-factor become the university's responsibility.

**Answer needed from you:** which identity system does Galgotias University use, and is the university IT team able to approve an application registration?

## 2. Student data ingestion

**What exists today.** A Super Admin import (up to 500 rows per call: ID, name, email, department, course, graduation year, CGPA, class 10 and 12 marks, backlogs) exists and is used for synthetic data. It is **disabled in production on purpose**, because real student data should come from the university and not be typed in. It skips students that already exist, so it cannot update a changed CGPA or backlog count. The Admin Console has a read-only student directory, status control and CSV export.

| Option | What it means | Effort and dependency |
|---|---|---|
| **A. Supervised bulk upload** by the Super Admin from a university spreadsheet, with a dry run that shows what will be added or changed before anything is saved | Simple and controllable, suits a placement cell that receives lists each semester. Every upload is audited. | Small to medium build: enable in production behind an explicit setting, add update-existing behaviour, add the dry run and an upload screen. No dependency on university IT. |
| **B. Scheduled file drop** (the university's system exports a CSV to an agreed location and the worker loads it nightly) | Data stays current without manual work. | Needs a format agreed with the university and a place to drop files. Medium build. |
| **C. Direct integration with the university's student system (API or database)** | Always current and no files. | Highest effort. Needs university IT, access rules and ongoing support. |
| **D. Students enter their own academic details** | Not recommended: eligibility depends on marks and backlogs, which must come from an authoritative source. | |

**Recommendation.** Start with A, because it needs nothing from anyone else and covers launch. Define the CSV format now so that B can be added later without changing the data. Consider C only if the university offers it.

**Implications.**
- The updated import must update existing students (CGPA, backlogs, status) and must show eligibility changes before saving, since a changed CGPA can make a student ineligible for open opportunities.
- Graduated students need a way to be marked inactive in bulk.
- This is personal data of students. Please confirm with the university who the data controller is, the permitted purpose, who may see it and how long it is kept, and whether student consent is needed. The platform already limits who sees what and audits exports, but retention and consent are the university's decision.
- Real data must never enter the demo project. Use a separate Supabase project for production data.

**Answers needed from you:** (a) is option A acceptable for launch; (b) who at the university provides the file and in what columns (the seven columns above plus university email and phone); (c) will production use a separate Supabase project from the demo one.
