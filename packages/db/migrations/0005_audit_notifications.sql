create table app.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references app.app_users(id),
  recipient_student_id uuid references app.students(id),
  kind text not null, body text not null,
  link_type text, link_id uuid,
  read_at timestamptz, created_at timestamptz not null default now(),
  constraint one_recipient check ((recipient_user_id is null) <> (recipient_student_id is null)));
create index ix_notif_user on app.notifications(recipient_user_id, created_at desc);
create index ix_notif_student on app.notifications(recipient_student_id, created_at desc);

create table app.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references app.notifications(id),
  channel text not null check (channel in ('slack_dm','in_app')),
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  attempts integer not null default 0, last_error text,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now());
create index ix_outbox_pending on app.notification_outbox(next_attempt_at) where status = 'pending';

create table app.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null, body text not null,
  published_at timestamptz not null default now(),
  audience text not null default 'students');

create table app.audit_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid, actor_role text, action text not null,
  target_type text, target_id uuid, target_label text, detail jsonb, request_id text);
create index ix_audit_at on app.audit_events(at desc);
create index ix_audit_actor on app.audit_events(actor_id);
create index ix_audit_target on app.audit_events(target_type, target_id);

create table app.processed_slack_events (event_id text primary key, received_at timestamptz not null default now());
create table app.idempotency_keys (
  key text not null, principal_id uuid not null, response jsonb not null, created_at timestamptz not null default now(),
  primary key (key, principal_id));
