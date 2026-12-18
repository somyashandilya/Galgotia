create function app.normalize_company(n text) returns text language sql immutable as $$
  select trim(regexp_replace(
    regexp_replace(regexp_replace(lower(coalesce(n,'')), '[.''’]', '', 'g'), '[^a-z0-9 ]', ' ', 'g'),
    '\m(pvt|private|ltd|limited|llp|llc|inc|corp|corporation|co|company)\M', ' ', 'g'))
$$;
create function app.squash(n text) returns text language sql immutable as $$
  select regexp_replace(app.normalize_company(n), '\s+', ' ', 'g')
$$;

create table app.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text not null unique,
  website text,
  industry app.industry,
  hq_city text,
  visibility app.company_visibility not null default 'unpublished',
  created_by uuid references app.app_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app.opportunities (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('OPP-' || nextval('app.seq_opportunity')),
  engagement_id uuid not null unique,   -- FK added after engagements exists
  company_id uuid not null references app.companies(id),
  department_id uuid not null references app.departments(id),
  title text not null,
  employment_type app.employment_type not null default 'full_time',
  jd text, location text, compensation_label text, compensation_lpa numeric(6,2),
  openings integer, deadline date,
  status app.opportunity_status not null default 'draft',
  created_by uuid references app.app_users(id),
  submitted_at timestamptz, reviewed_by uuid references app.app_users(id), reviewed_at timestamptz, published_at timestamptz,
  review_note text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint openings_positive check (status = 'draft' or openings > 0)
);

create table app.engagements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('LD-' || nextval('app.seq_engagement')),
  company_id uuid not null references app.companies(id),
  department_id uuid not null references app.departments(id),
  academic_year text not null,
  owner_id uuid not null references app.app_users(id),
  team_id uuid references app.teams(id),
  source app.lead_source,
  summary text,
  approval app.approval_state not null default 'draft',
  status app.engagement_status not null default 'identified',
  submitted_at timestamptz,
  decided_by uuid references app.app_users(id),
  decided_at timestamptz,
  decision_reason text,
  conversion app.conversion_state not null default 'none',
  conv_requested_at timestamptz, conv_roles text, conv_openings integer, conv_timeline text, conv_note text,
  converted_at timestamptz, converted_by uuid references app.app_users(id),
  opportunity_id uuid unique references app.opportunities(id),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conv_consistent check (conversion <> 'converted' or (opportunity_id is not null and status = 'converted')),
  constraint confirmed_needs_approval check (status <> 'participation_confirmed' or approval = 'approved')
);
alter table app.opportunities add constraint opp_engagement_fk foreign key (engagement_id) references app.engagements(id);
create unique index uq_engagement_active on app.engagements (company_id, department_id, academic_year) where approval <> 'rejected';
create index ix_eng_owner on app.engagements(owner_id);
create index ix_eng_team_approval on app.engagements(team_id, approval);
create index ix_eng_pending on app.engagements(approval) where approval = 'pending_approval';
create index ix_eng_conv on app.engagements(conversion) where conversion = 'requested';
create index ix_eng_company on app.engagements(company_id);

create table app.engagement_contacts (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references app.engagements(id),
  name text not null, title text, email text, phone text,
  is_primary boolean not null default false,
  created_by uuid references app.app_users(id),
  created_at timestamptz not null default now(),
  constraint contact_email_format check (email is null or (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
);
create index ix_contacts_eng on app.engagement_contacts(engagement_id);

create table app.engagement_activities (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references app.engagements(id),
  type app.activity_type not null,
  actor_id uuid references app.app_users(id),
  occurred_at timestamptz not null default now(),
  text text not null
);
create index ix_act_eng on app.engagement_activities(engagement_id, occurred_at desc);

create table app.engagement_notes (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references app.engagements(id),
  author_id uuid not null references app.app_users(id),
  body text not null,
  created_at timestamptz not null default now()
);
create table app.engagement_outcomes (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references app.engagements(id),
  recorded_by uuid references app.app_users(id),
  recorded_on date not null default current_date,
  text text not null
);
create table app.engagement_confirmations (
  engagement_id uuid primary key references app.engagements(id),
  confirmed_on date not null,
  contact_id uuid references app.engagement_contacts(id),
  mode text, details text not null,
  recorded_by uuid references app.app_users(id)
);
create table app.engagement_approvals (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references app.engagements(id),
  action app.approval_action not null,
  actor_id uuid not null references app.app_users(id),
  reason text,
  at timestamptz not null default now()
);
create index ix_appr_eng on app.engagement_approvals(engagement_id, at);
