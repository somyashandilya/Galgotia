-- Error helper: functions raise a stable code in the message, optional JSON detail.
create function app.err(code text, detail jsonb default null) returns void
language plpgsql as $$
begin
  raise exception '%', code using errcode = 'P0001', detail = coalesce(detail::text, '');
end $$;

create function app.claims() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

-- The caller is always re-read from the tables. Claims only say WHO is asking, never what they may do.
create function app.current_user_id() returns uuid language sql stable security definer set search_path = '' as $$
  select u.id from app.app_users u
  where u.status = 'active'
    and coalesce(app.claims() ->> 'principal', '') = 'staff'
    and u.id::text = app.claims() ->> 'sub'
$$;
create function app.current_student_id() returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from app.students s
  where s.status = 'active'
    and coalesce(app.claims() ->> 'principal', '') = 'student'
    and s.id::text = app.claims() ->> 'sub'
$$;
create function app.current_role() returns app.user_role language sql stable security definer set search_path = '' as $$
  select u.role from app.app_users u where u.id = app.current_user_id()
$$;
create function app.current_team_id() returns uuid language sql stable security definer set search_path = '' as $$
  select u.team_id from app.app_users u where u.id = app.current_user_id()
$$;
create function app.has_permission(perm text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select rp.allowed from app.role_permissions rp
                   where rp.role = app.current_role() and rp.permission_key = perm), false)
$$;
create function app.is_leadership() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app.current_role() in ('manager', 'superadmin'), false)
$$;
-- Fixed visibility rule (not configurable): coordinator own, team lead team, leadership all.
create function app.in_scope(p_owner uuid, p_team uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select case app.current_role()
    when 'superadmin' then true
    when 'manager' then true
    when 'teamlead' then p_team is not null and p_team = app.current_team_id()
    when 'coordinator' then p_owner = app.current_user_id()
    else false end
$$;

create function app.setting(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select value from app.system_settings where key = p_key
$$;

-- Audit: append only, written from workflow functions.
create function app._audit(p_action text, p_type text, p_id uuid, p_label text, p_detail jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into app.audit_events(actor_id, actor_role, action, target_type, target_id, target_label, detail, request_id)
  values (coalesce(app.current_user_id(), app.current_student_id()),
          coalesce(app.current_role()::text, case when app.current_student_id() is not null then 'student' end),
          p_action, p_type, p_id, p_label, p_detail, app.claims() ->> 'request_id');
end $$;

create function app._notif_enabled(p_kind text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((app.setting(case
      when p_kind in ('lead.pending_approval','conversion.requested','opportunity.pending_review') then 'notify_approvals'
      when p_kind like 'student.%' then 'notify_students'
      else 'notify_decisions' end))::text::boolean, true)
$$;
create function app.today_ist() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- Notification: one row in the inbox plus an outbox row for Slack when the staff user is linked.
create function app._notify_user(p_user uuid, p_kind text, p_body text, p_link_type text, p_link_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_slack text;
begin
  if p_user is null or not app._notif_enabled(p_kind) then return; end if;
  insert into app.notifications(recipient_user_id, kind, body, link_type, link_id)
  values (p_user, p_kind, p_body, p_link_type, p_link_id) returning id into v_id;
  select slack_user_id into v_slack from app.app_users where id = p_user;
  insert into app.notification_outbox(notification_id, channel, status)
  values (v_id, 'slack_dm', case when v_slack is null then 'skipped' else 'pending' end);
end $$;
create function app._notify_student(p_student uuid, p_kind text, p_body text, p_link_type text, p_link_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app._notif_enabled(p_kind) then return; end if;
  insert into app.notifications(recipient_student_id, kind, body, link_type, link_id)
  values (p_student, p_kind, p_body, p_link_type, p_link_id);
end $$;
create function app._notify_permission(p_perm text, p_kind text, p_body text, p_link_type text, p_link_id uuid, p_team uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select u.id from app.app_users u
           join app.role_permissions rp on rp.role = u.role and rp.permission_key = p_perm and rp.allowed
           where u.status = 'active'
             and (p_team is null or u.team_id = p_team or u.role in ('manager','superadmin'))
  loop perform app._notify_user(r.id, p_kind, p_body, p_link_type, p_link_id); end loop;
end $$;
