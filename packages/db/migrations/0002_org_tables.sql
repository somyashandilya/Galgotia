create table app.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  note text,
  lead_user_id uuid unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app.app_users (
  id uuid primary key default gen_random_uuid(),   -- equals the Supabase auth.users id
  email text not null unique check (email = lower(email)),
  full_name text not null,
  role app.user_role not null,
  team_id uuid references app.teams(id),
  title text,
  status app.user_status not null default 'active',
  slack_user_id text unique,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leadership_has_no_team check (role not in ('manager','superadmin') or team_id is null)
);
alter table app.teams add constraint teams_lead_fk foreign key (lead_user_id) references app.app_users(id);

create table app.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  head_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table app.courses (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references app.departments(id),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (department_id, name)
);

create table app.permission_catalog (key text primary key, label text not null, description text);
create table app.role_permissions (
  role app.user_role not null,
  permission_key text not null references app.permission_catalog(key),
  allowed boolean not null,
  primary key (role, permission_key)
);
create table app.system_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());

insert into app.permission_catalog(key,label,description) values
 ('createLead','Create leads','Register a new company lead for a department'),
 ('approveLead','Approve leads','Approve, return or reject leads in scope'),
 ('requestConversion','Request conversion','Ask the Team Lead to convert a confirmed lead'),
 ('convertLead','Convert leads','Convert a lead into an opportunity and submit it'),
 ('reviewOpportunity','Review opportunities','Approve or return opportunities for publication'),
 ('viewManagement','View management reports','Read management dashboards and audit log'),
 ('manageUsers','Manage users and teams','Maintain users, teams and transfers'),
 ('configSystem','Configure system','Departments, courses, permissions and settings');

insert into app.role_permissions(role,permission_key,allowed)
select r.role, p.key,
  case
    when p.key='createLead' then r.role='coordinator'
    when p.key='approveLead' then r.role in ('superadmin','teamlead')
    when p.key='requestConversion' then r.role='coordinator'
    when p.key='convertLead' then r.role in ('superadmin','teamlead')
    when p.key='reviewOpportunity' then r.role in ('superadmin','manager')
    when p.key='viewManagement' then r.role in ('superadmin','manager')
    when p.key in ('manageUsers','configSystem') then r.role='superadmin'
  end
from (select unnest(enum_range(null::app.user_role)) as role) r cross join app.permission_catalog p;

insert into app.system_settings(key,value) values
 ('academic_year','"2026-27"'),
 ('notify_decisions','true'),('notify_approvals','true'),('notify_students','true'),
 ('deadline_reminder_days','3');
