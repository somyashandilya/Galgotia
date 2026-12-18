create table app.opportunity_criteria (
  opportunity_id uuid primary key references app.opportunities(id),
  min_cgpa numeric(3,1) check (min_cgpa between 0 and 10),
  class10_min numeric(4,1) check (class10_min between 0 and 100),
  class12_min numeric(4,1) check (class12_min between 0 and 100),
  max_active_backlogs smallint check (max_active_backlogs >= 0),
  max_historical_backlogs smallint check (max_historical_backlogs >= 0),
  graduation_year smallint,
  required_skills text[] not null default '{}',
  additional_criteria text
);
create table app.opportunity_departments (
  opportunity_id uuid references app.opportunities(id), department_id uuid references app.departments(id),
  primary key (opportunity_id, department_id));
create table app.opportunity_courses (
  opportunity_id uuid references app.opportunities(id), course_id uuid references app.courses(id),
  primary key (opportunity_id, course_id));
create table app.opportunity_required_documents (
  opportunity_id uuid references app.opportunities(id), doc_type app.doc_type,
  primary key (opportunity_id, doc_type));
create table app.opportunity_reviews (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references app.opportunities(id),
  action app.review_action not null, actor_id uuid not null references app.app_users(id),
  note text, at timestamptz not null default now());

create table app.drives (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('DRV-' || nextval('app.seq_drive')),
  opportunity_id uuid not null unique references app.opportunities(id),
  drive_date date, mode app.drive_mode, venue text, link text, instructions text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table app.drive_schedule_items (
  drive_id uuid references app.drives(id), sort smallint, time_label text, label text,
  primary key (drive_id, sort));

create table app.students (
  id uuid primary key default gen_random_uuid(),
  university_id text not null unique,
  full_name text not null,
  email text not null unique check (email = lower(email)),
  phone text,
  department_id uuid not null references app.departments(id),
  course_id uuid not null references app.courses(id),
  graduation_year smallint not null,
  cgpa numeric(3,1) not null check (cgpa between 0 and 10),
  class10_pct numeric(4,1) not null check (class10_pct between 0 and 100),
  class12_pct numeric(4,1) not null check (class12_pct between 0 and 100),
  active_backlogs smallint not null default 0 check (active_backlogs >= 0),
  historical_backlogs smallint not null default 0 check (historical_backlogs >= 0),
  career_interest text,
  is_synthetic boolean not null default true,
  status app.user_status not null default 'active',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table app.student_skills (
  student_id uuid references app.students(id), skill text, primary key (student_id, skill));
create table app.student_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references app.students(id),
  doc_type app.doc_type not null,
  storage_path text not null, file_name text not null,
  mime_type text not null check (mime_type = 'application/pdf'),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  is_current boolean not null default true,
  uploaded_at timestamptz not null default now());
create unique index uq_student_doc_current on app.student_documents(student_id, doc_type) where is_current;

create table app.applications (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('APP-' || nextval('app.seq_application')),
  student_id uuid not null references app.students(id),
  opportunity_id uuid not null references app.opportunities(id),
  applied_at timestamptz not null default now(),
  current_stage smallint not null default 0 check (current_stage between 0 and 5),
  outcome app.application_outcome not null default 'active',
  eligibility_snapshot jsonb not null,
  document_ids uuid[] not null default '{}',
  version integer not null default 1,
  unique (student_id, opportunity_id));
create index ix_app_opp on app.applications(opportunity_id);
create table app.application_stage_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references app.applications(id),
  stage smallint not null, at timestamptz not null default now(),
  changed_by uuid references app.app_users(id), outcome app.application_outcome not null default 'active');
