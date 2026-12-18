create function app._open_engagement_count(p_user uuid) returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from app.engagements e
  where e.owner_id = p_user and (e.approval in ('draft', 'pending_approval', 'returned')
     or (e.approval = 'approved' and e.status not in ('closed', 'converted')))
$$;

create function app.fn_save_user(p_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u app.app_users; v_role app.user_role; v_team uuid; v_new boolean := false; v_missing text[] := '{}';
begin
  perform app._require_perm('manageUsers');
  select * into u from app.app_users where id = p_id;
  v_new := not found;
  v_role := coalesce(nullif(p_payload ->> 'role', '')::app.user_role, u.role);
  v_team := case when p_payload ? 'teamId' then nullif(p_payload ->> 'teamId', '')::uuid else u.team_id end;
  if v_new and coalesce(trim(p_payload ->> 'email'), '') = '' then v_missing := array_append(v_missing, 'email'); end if;
  if v_new and coalesce(trim(p_payload ->> 'fullName'), '') = '' then v_missing := array_append(v_missing, 'fullName'); end if;
  if v_role in ('manager', 'superadmin') then v_team := null; end if;
  if v_role = 'coordinator' and v_team is null and false then v_missing := array_append(v_missing, 'teamId'); end if;
  perform app._missing(v_missing);
  if not v_new and u.role = 'teamlead' and v_role <> 'teamlead' and exists (select 1 from app.teams where lead_user_id = u.id) then
    perform app.err('IS_TEAM_LEAD');
  end if;
  if v_new then
    insert into app.app_users(id, email, full_name, role, team_id, title)
    values (p_id, lower(trim(p_payload ->> 'email')), trim(p_payload ->> 'fullName'), v_role, v_team, nullif(p_payload ->> 'title', ''))
    returning * into u;
  else
    update app.app_users set
      email = case when p_payload ? 'email' then lower(trim(p_payload ->> 'email')) else email end,
      full_name = coalesce(nullif(trim(p_payload ->> 'fullName'), ''), full_name),
      role = v_role, team_id = v_team,
      title = case when p_payload ? 'title' then nullif(p_payload ->> 'title', '') else title end
    where id = p_id returning * into u;
  end if;
  perform app._audit(case when v_new then 'user.create' else 'user.update' end, 'user', u.id, u.email, jsonb_build_object('role', u.role));
  return to_jsonb(u);
end $$;

create function app.fn_set_user_status(p_id uuid, p_status app.user_status) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u app.app_users; n int;
begin
  perform app._require_perm('manageUsers');
  select * into u from app.app_users where id = p_id for update;
  if not found then perform app.err('NOT_FOUND'); end if;
  if p_status = 'inactive' then
    if u.id = app.current_user_id() then perform app.err('FORBIDDEN', jsonb_build_object('reason', 'self_deactivation')); end if;
    if exists (select 1 from app.teams where lead_user_id = u.id) then perform app.err('LEADS_TEAM'); end if;
    n := app._open_engagement_count(u.id);
    if n > 0 then perform app.err('HAS_OPEN_ENGAGEMENTS', jsonb_build_object('count', n)); end if;
  end if;
  update app.app_users set status = p_status, deactivated_at = case when p_status = 'inactive' then now() else null end
    where id = u.id returning * into u;
  perform app._audit('user.' || case when p_status = 'inactive' then 'deactivate' else 'activate' end, 'user', u.id, u.email);
  return to_jsonb(u);
end $$;

create function app.fn_transfer_engagements(p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f app.app_users; t app.app_users; r record; n int := 0;
begin
  perform app._require_perm('manageUsers');
  select * into f from app.app_users where id = p_from;
  select * into t from app.app_users where id = p_to;
  if f.id is null or t.id is null then perform app.err('NOT_FOUND'); end if;
  if t.role <> 'coordinator' or t.status <> 'active' or t.id = f.id then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('toUserId'))); end if;
  for r in select e.id, e.code from app.engagements e where e.owner_id = f.id
           and (e.approval in ('draft', 'pending_approval', 'returned') or (e.approval = 'approved' and e.status not in ('closed', 'converted'))) loop
    update app.engagements set owner_id = t.id, version = version + 1 where id = r.id;
    perform app._activity(r.id, 'system', 'Transferred from ' || f.full_name || ' to ' || t.full_name);
    n := n + 1;
  end loop;
  if n > 0 then perform app._notify_user(t.id, 'lead.transferred', n || ' lead(s) were transferred to you from ' || f.full_name || '.', null, null); end if;
  perform app._audit('user.transfer', 'user', f.id, f.email, jsonb_build_object('to', t.email, 'count', n));
  return jsonb_build_object('transferred', n);
end $$;

create function app.fn_save_team(p_id uuid, p_name text, p_note text default null, p_active boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t app.teams;
begin
  perform app._require_perm('manageUsers');
  if coalesce(trim(p_name), '') = '' then perform app._missing(array['name']); end if;
  if p_id is null then insert into app.teams(name, note, active) values (trim(p_name), p_note, p_active) returning * into t;
  else update app.teams set name = trim(p_name), note = p_note, active = p_active where id = p_id returning * into t;
       if not found then perform app.err('NOT_FOUND'); end if; end if;
  perform app._audit(case when p_id is null then 'team.create' else 'team.update' end, 'team', t.id, t.name);
  return to_jsonb(t);
exception when unique_violation then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('name')));
end $$;

create function app.fn_set_team_lead(p_team uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t app.teams; u app.app_users; v_old uuid;
begin
  perform app._require_perm('manageUsers');
  select * into t from app.teams where id = p_team for update;
  select * into u from app.app_users where id = p_user for update;
  if t.id is null or u.id is null then perform app.err('NOT_FOUND'); end if;
  if u.role <> 'teamlead' or u.status <> 'active' then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('userId'))); end if;
  v_old := t.lead_user_id;
  update app.teams set lead_user_id = null where lead_user_id = u.id;       -- leaves any previous team
  update app.teams set lead_user_id = u.id where id = t.id;
  update app.app_users set team_id = t.id where id = u.id;
  if v_old is not null and v_old <> u.id then update app.app_users set team_id = null where id = v_old; end if;
  perform app._audit('team.set_lead', 'team', t.id, t.name, jsonb_build_object('lead', u.email));
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_move_user(p_user uuid, p_team uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u app.app_users;
begin
  perform app._require_perm('manageUsers');
  select * into u from app.app_users where id = p_user for update;
  if not found then perform app.err('NOT_FOUND'); end if;
  if u.role <> 'coordinator' then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('userId'))); end if;
  if p_team is not null and not exists (select 1 from app.teams where id = p_team and active) then perform app.err('NOT_FOUND'); end if;
  update app.app_users set team_id = p_team where id = u.id;    -- trigger moves their engagements
  perform app._audit('user.move', 'user', u.id, u.email, jsonb_build_object('team', p_team));
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_save_department(p_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d app.departments; c text;
begin
  perform app._require_perm('configSystem');
  if p_id is null then
    if coalesce(trim(p_payload ->> 'code'), '') = '' or coalesce(trim(p_payload ->> 'name'), '') = '' then perform app._missing(array['code', 'name']); end if;
    insert into app.departments(code, name, head_name) values (upper(trim(p_payload ->> 'code')), trim(p_payload ->> 'name'), nullif(p_payload ->> 'headName', ''))
      returning * into d;
  else
    update app.departments set
      name = coalesce(nullif(trim(p_payload ->> 'name'), ''), name),
      head_name = case when p_payload ? 'headName' then nullif(p_payload ->> 'headName', '') else head_name end,
      active = coalesce((p_payload ->> 'active')::boolean, active)
    where id = p_id returning * into d;
    if not found then perform app.err('NOT_FOUND'); end if;
    if not exists (select 1 from app.departments where active) then perform app.err('LAST_ACTIVE_DEPARTMENT'); end if;
  end if;
  if p_payload ? 'courses' then
    for c in select jsonb_array_elements_text(p_payload -> 'courses') loop
      if trim(c) <> '' then insert into app.courses(department_id, name) values (d.id, trim(c)) on conflict do nothing; end if;
    end loop;
  end if;
  perform app._audit(case when p_id is null then 'department.create' else 'department.update' end, 'department', d.id, d.code);
  return to_jsonb(d);
exception when unique_violation then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('code')));
end $$;

create function app.fn_save_course(p_id uuid, p_department uuid, p_name text, p_active boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c app.courses;
begin
  perform app._require_perm('configSystem');
  if coalesce(trim(p_name), '') = '' then perform app._missing(array['name']); end if;
  if p_id is null then insert into app.courses(department_id, name, active) values (p_department, trim(p_name), p_active) returning * into c;
  else update app.courses set name = trim(p_name), active = p_active where id = p_id returning * into c;
       if not found then perform app.err('NOT_FOUND'); end if; end if;
  perform app._audit('course.save', 'course', c.id, c.name);
  return to_jsonb(c);
exception when unique_violation then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('name')));
end $$;

create function app.fn_set_permission(p_role app.user_role, p_key text, p_allowed boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_perm('configSystem');
  update app.role_permissions set allowed = p_allowed where role = p_role and permission_key = p_key;
  if not found then perform app.err('NOT_FOUND'); end if;
  perform app._audit('permission.set', 'permission', null, p_role || ':' || p_key, jsonb_build_object('allowed', p_allowed));
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_save_setting(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_perm('configSystem');
  if p_key not in ('academic_year', 'notify_decisions', 'notify_approvals', 'notify_students', 'deadline_reminder_days') then perform app.err('NOT_FOUND'); end if;
  update app.system_settings set value = p_value, updated_at = now() where key = p_key;
  perform app._audit('setting.save', 'setting', null, p_key, jsonb_build_object('value', p_value));
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_post_announcement(p_title text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  perform app._require_perm('configSystem');
  if coalesce(trim(p_title), '') = '' or coalesce(trim(p_body), '') = '' then perform app._missing(array['title', 'body']); end if;
  insert into app.announcements(title, body) values (trim(p_title), trim(p_body)) returning id into a;
  perform app._audit('announcement.post', 'announcement', a, trim(p_title));
  return jsonb_build_object('id', a);
end $$;

-- Non-production synthetic student import. Rows are validated against departments and courses.
create function app.fn_import_students(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; v_dept uuid; v_course uuid; errors jsonb := '[]'::jsonb; i int := 0;
begin
  perform app._require_perm('configSystem');
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    select id into v_dept from app.departments where code = upper(r ->> 'department');
    select id into v_course from app.courses where department_id = v_dept and name = r ->> 'course';
    if v_dept is null or v_course is null or r ->> 'email' !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      errors := errors || jsonb_build_object('row', i, 'error', 'invalid department, course or email'); continue;
    end if;
    insert into app.students(id, university_id, full_name, email, phone, department_id, course_id, graduation_year, cgpa, class10_pct, class12_pct, active_backlogs, historical_backlogs, is_synthetic)
    values (coalesce(nullif(r ->> 'id', '')::uuid, gen_random_uuid()), r ->> 'universityId', r ->> 'fullName', lower(r ->> 'email'), r ->> 'phone',
            v_dept, v_course, (r ->> 'graduationYear')::smallint, (r ->> 'cgpa')::numeric, (r ->> 'class10')::numeric, (r ->> 'class12')::numeric,
            coalesce((r ->> 'activeBacklogs')::smallint, 0), coalesce((r ->> 'historicalBacklogs')::smallint, 0), true)
    on conflict (university_id) do nothing;
    n := n + 1;
  end loop;
  perform app._audit('students.import', 'student', null, null, jsonb_build_object('rows', n));
  return jsonb_build_object('imported', n, 'errors', errors);
end $$;
