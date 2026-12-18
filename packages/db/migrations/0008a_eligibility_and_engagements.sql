-- ---------------------------------------------------------------------------
-- Guards (internal, not granted to clients)
-- ---------------------------------------------------------------------------
create function app._require_staff() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.current_user_id();
begin
  if v is null then perform app.err('UNAUTHENTICATED'); end if;
  return v;
end $$;

create function app._require_perm(p_perm text) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app._require_staff();
begin
  if not app.has_permission(p_perm) then perform app.err('FORBIDDEN', jsonb_build_object('permission', p_perm)); end if;
  return v;
end $$;

-- Returns the engagement only when the caller can see it. Same NOT_FOUND for missing and hidden rows.
create function app._get_eng(p_id uuid, p_lock boolean default false) returns app.engagements
language plpgsql security definer set search_path = '' as $$
declare r app.engagements;
begin
  if p_lock then select * into r from app.engagements where id = p_id for update;
  else select * into r from app.engagements where id = p_id; end if;
  if not found or not app.in_scope(r.owner_id, r.team_id) then perform app.err('NOT_FOUND'); end if;
  return r;
end $$;

create function app._require_owner(r app.engagements) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if r.owner_id is distinct from app.current_user_id() then perform app.err('FORBIDDEN', jsonb_build_object('reason', 'owner_only')); end if;
end $$;

create function app._activity(p_eng uuid, p_type app.activity_type, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into app.engagement_activities(engagement_id, type, actor_id, text)
  values (p_eng, p_type, case when p_type = 'system' then null else app.current_user_id() end, p_text);
end $$;

create function app._missing(p_fields text[]) returns void language plpgsql immutable as $$
begin
  if array_length(p_fields, 1) > 0 then
    perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', to_jsonb(p_fields)));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Eligibility: the single implementation of the rules (A5)
-- ---------------------------------------------------------------------------
create function app._eligibility_core(s app.students, c jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  checks jsonb := '[]'::jsonb;
  ok boolean := true;
  p boolean;
  v_dept text; v_names text;
  v_skills text[]; v_have int;
begin
  select name into v_dept from app.departments where id = s.department_id;

  if jsonb_array_length(coalesce(c -> 'departmentIds', '[]'::jsonb)) > 0 then
    p := s.department_id::text in (select jsonb_array_elements_text(c -> 'departmentIds'));
    select string_agg(d.name, ', ' order by d.name) into v_names from app.departments d
      where d.id::text in (select jsonb_array_elements_text(c -> 'departmentIds'));
    checks := checks || jsonb_build_object('key', 'department', 'label', 'Department', 'pass', p,
      'value', v_dept, 'required', v_names, 'informational', false);
    ok := ok and p;
  end if;
  if jsonb_array_length(coalesce(c -> 'courseIds', '[]'::jsonb)) > 0 then
    p := s.course_id::text in (select jsonb_array_elements_text(c -> 'courseIds'));
    select string_agg(x.name, ', ' order by x.name) into v_names from app.courses x
      where x.id::text in (select jsonb_array_elements_text(c -> 'courseIds'));
    checks := checks || jsonb_build_object('key', 'course', 'label', 'Course', 'pass', p,
      'value', (select name from app.courses where id = s.course_id), 'required', v_names, 'informational', false);
    ok := ok and p;
  end if;
  if c ->> 'minCgpa' is not null then
    p := s.cgpa >= (c ->> 'minCgpa')::numeric;
    checks := checks || jsonb_build_object('key', 'cgpa', 'label', 'Minimum CGPA', 'pass', p,
      'value', s.cgpa::text, 'required', (c ->> 'minCgpa'), 'informational', false);
    ok := ok and p;
  end if;
  if c ->> 'class10Min' is not null then
    p := s.class10_pct >= (c ->> 'class10Min')::numeric;
    checks := checks || jsonb_build_object('key', 'class10', 'label', 'Class 10 percentage', 'pass', p,
      'value', s.class10_pct::text, 'required', (c ->> 'class10Min'), 'informational', false);
    ok := ok and p;
  end if;
  if c ->> 'class12Min' is not null then
    p := s.class12_pct >= (c ->> 'class12Min')::numeric;
    checks := checks || jsonb_build_object('key', 'class12', 'label', 'Class 12 percentage', 'pass', p,
      'value', s.class12_pct::text, 'required', (c ->> 'class12Min'), 'informational', false);
    ok := ok and p;
  end if;
  if c ->> 'maxActiveBacklogs' is not null then
    p := s.active_backlogs <= (c ->> 'maxActiveBacklogs')::int;
    checks := checks || jsonb_build_object('key', 'activeBacklogs', 'label', 'Active backlogs', 'pass', p,
      'value', s.active_backlogs::text, 'required', (c ->> 'maxActiveBacklogs'), 'informational', false);
    ok := ok and p;
  end if;
  if c ->> 'maxHistoricalBacklogs' is not null then
    p := s.historical_backlogs <= (c ->> 'maxHistoricalBacklogs')::int;
    checks := checks || jsonb_build_object('key', 'historicalBacklogs', 'label', 'Historical backlogs', 'pass', p,
      'value', s.historical_backlogs::text, 'required', (c ->> 'maxHistoricalBacklogs'), 'informational', false);
    ok := ok and p;
  end if;
  if c ->> 'graduationYear' is not null then
    p := s.graduation_year = (c ->> 'graduationYear')::int;
    checks := checks || jsonb_build_object('key', 'graduationYear', 'label', 'Graduation year', 'pass', p,
      'value', s.graduation_year::text, 'required', (c ->> 'graduationYear'), 'informational', false);
    ok := ok and p;
  end if;
  -- Informational only: never blocks an application
  v_skills := array(select jsonb_array_elements_text(coalesce(c -> 'requiredSkills', '[]'::jsonb)));
  if array_length(v_skills, 1) > 0 then
    select count(*) into v_have from app.student_skills ss
      where ss.student_id = s.id and lower(ss.skill) in (select lower(x) from unnest(v_skills) x);
    checks := checks || jsonb_build_object('key', 'skills', 'label', 'Required skills', 'pass', v_have = array_length(v_skills, 1),
      'value', v_have || ' of ' || array_length(v_skills, 1) || ' matched', 'required', array_to_string(v_skills, ', '), 'informational', true);
  end if;
  if coalesce(c ->> 'additionalCriteria', '') <> '' then
    checks := checks || jsonb_build_object('key', 'additional', 'label', 'Additional criteria', 'pass', true,
      'value', 'Reviewed by the placement team', 'required', c ->> 'additionalCriteria', 'informational', true);
  end if;
  return jsonb_build_object('eligible', ok, 'checks', checks);
end $$;

create function app._opp_criteria(p_opp uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'departmentIds', coalesce((select jsonb_agg(department_id) from app.opportunity_departments where opportunity_id = p_opp), '[]'::jsonb),
    'courseIds', coalesce((select jsonb_agg(course_id) from app.opportunity_courses where opportunity_id = p_opp), '[]'::jsonb),
    'minCgpa', c.min_cgpa, 'class10Min', c.class10_min, 'class12Min', c.class12_min,
    'maxActiveBacklogs', c.max_active_backlogs, 'maxHistoricalBacklogs', c.max_historical_backlogs,
    'graduationYear', c.graduation_year, 'requiredSkills', to_jsonb(c.required_skills),
    'additionalCriteria', c.additional_criteria)
  from app.opportunity_criteria c where c.opportunity_id = p_opp
$$;

create function app._eligibility(p_student uuid, p_opp uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s app.students;
begin
  select * into s from app.students where id = p_student;
  if not found then perform app.err('NOT_FOUND'); end if;
  return app._eligibility_core(s, coalesce(app._opp_criteria(p_opp), '{}'::jsonb));
end $$;

-- student: self only. staff: only for opportunities they can see.
create function app.fn_check_eligibility(p_student uuid, p_opp uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o app.opportunities; e app.engagements;
begin
  if app.current_student_id() is not null then
    if p_student <> app.current_student_id() then perform app.err('NOT_FOUND'); end if;
    if not exists (select 1 from app.opportunities where id = p_opp and status = 'published') then perform app.err('NOT_FOUND'); end if;
  else
    perform app._require_staff();
    select * into o from app.opportunities where id = p_opp;
    if not found then perform app.err('NOT_FOUND'); end if;
    perform app._get_eng(o.engagement_id);
  end if;
  return app._eligibility(p_student, p_opp);
end $$;

-- ---------------------------------------------------------------------------
-- Leads (engagements)
-- ---------------------------------------------------------------------------
create function app.fn_check_duplicate(p_company_name text, p_department_id uuid, p_exclude uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e app.engagements; v_company uuid;
begin
  perform app._require_perm('createLead');
  select id into v_company from app.companies where name_normalized = app.squash(p_company_name);
  if v_company is null then return jsonb_build_object('exists', false, 'mine', false); end if;
  select * into e from app.engagements
    where company_id = v_company and department_id = p_department_id
      and academic_year = (app.setting('academic_year') #>> '{}')
      and approval <> 'rejected' and (p_exclude is null or id <> p_exclude) limit 1;
  if not found then return jsonb_build_object('exists', false, 'mine', false); end if;
  -- Never reveal another user's record: the id is returned only to its owner.
  if e.owner_id = app.current_user_id() then
    return jsonb_build_object('exists', true, 'mine', true, 'engagementId', e.id);
  end if;
  return jsonb_build_object('exists', true, 'mine', false);
end $$;

create function app._submit_core(p_id uuid) returns app.engagements
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; c app.companies; v_missing text[] := '{}'; v_lead uuid; v_resub boolean;
begin
  r := app._get_eng(p_id, true);
  perform app._require_owner(r);
  if r.approval not in ('draft', 'returned') then perform app.err('INVALID_TRANSITION', jsonb_build_object('from', r.approval)); end if;
  select * into c from app.companies where id = r.company_id;
  if coalesce(c.name, '') = '' then v_missing := array_append(v_missing, 'company'); end if;
  if c.industry is null then v_missing := array_append(v_missing, 'industry'); end if;
  if coalesce(c.hq_city, '') = '' then v_missing := array_append(v_missing, 'hqCity'); end if;
  if coalesce(trim(r.summary), '') = '' then v_missing := array_append(v_missing, 'summary'); end if;
  if not exists (select 1 from app.engagement_contacts k where k.engagement_id = r.id and k.name <> '' and k.email is not null) then
    v_missing := array_append(v_missing, 'contactEmail');
  end if;
  perform app._missing(v_missing);
  select t.lead_user_id into v_lead from app.teams t where t.id = r.team_id and t.active;
  if v_lead is null then perform app.err('NO_TEAM_LEAD'); end if;
  v_resub := r.approval = 'returned';
  update app.engagements set approval = 'pending_approval', submitted_at = now(), version = version + 1
    where id = r.id returning * into r;
  insert into app.engagement_approvals(engagement_id, action, actor_id)
    values (r.id, case when v_resub then 'resubmit' else 'submit' end::app.approval_action, app.current_user_id());
  perform app._activity(r.id, 'system', case when v_resub then 'Resubmitted for approval' else 'Submitted for approval' end);
  perform app._notify_permission('approveLead', 'lead.pending_approval',
    c.name || ' (' || r.code || ') is waiting for your approval.', 'engagement', r.id, r.team_id);
  perform app._audit(case when v_resub then 'lead.resubmit' else 'lead.submit' end, 'engagement', r.id, r.code);
  return r;
end $$;

create function app.fn_create_engagement(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app._require_perm('createLead');
  v_company uuid; v_name text; v_dept app.departments; r app.engagements;
  k jsonb := p_payload -> 'contact'; v_status app.engagement_status;
  v_missing text[] := '{}'; v_constraint text;
begin
  if (select status from app.app_users where id = v_user) <> 'active' then perform app.err('FORBIDDEN'); end if;
  select * into v_dept from app.departments where id = nullif(p_payload ->> 'departmentId', '')::uuid and active;
  if not found then v_missing := array_append(v_missing, 'departmentId'); end if;
  if (p_payload -> 'company' ->> 'id') is null and coalesce(trim(p_payload -> 'company' ->> 'name'), '') = '' then
    v_missing := array_append(v_missing, 'company.name');
  end if;
  if coalesce(trim(k ->> 'name'), '') = '' then v_missing := array_append(v_missing, 'contact.name'); end if;
  if k ->> 'email' is not null and lower(k ->> 'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_missing := array_append(v_missing, 'contact.email'); end if;
  perform app._missing(v_missing);

  v_status := coalesce(nullif(p_payload ->> 'status', ''), 'identified')::app.engagement_status;
  if v_status not in ('identified', 'contacted', 'in_discussion') then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('status'))); end if;

  if (p_payload -> 'company' ->> 'id') is not null then
    select c.id into v_company from app.companies c where c.id = (p_payload -> 'company' ->> 'id')::uuid
      and (c.visibility = 'published' or exists (select 1 from app.engagements e where e.company_id = c.id and app.in_scope(e.owner_id, e.team_id)));
    if v_company is null then perform app.err('NOT_FOUND'); end if;
  else
    v_name := trim(p_payload -> 'company' ->> 'name');
    select id into v_company from app.companies where name_normalized = app.squash(v_name);
    if v_company is null then
      insert into app.companies(name, name_normalized, website, industry, hq_city, created_by)
      values (v_name, app.squash(v_name), nullif(p_payload -> 'company' ->> 'website', ''),
              nullif(p_payload -> 'company' ->> 'industry', '')::app.industry,
              nullif(p_payload -> 'company' ->> 'hqCity', ''), v_user)
      returning id into v_company;
    end if;
  end if;

  begin
    insert into app.engagements(company_id, department_id, academic_year, owner_id, source, summary, status)
    values (v_company, v_dept.id, app.setting('academic_year') #>> '{}', v_user,
            nullif(p_payload ->> 'source', '')::app.lead_source, nullif(trim(p_payload ->> 'summary'), ''), v_status)
    returning * into r;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'uq_engagement_active' then perform app.err('DUPLICATE_ENGAGEMENT'); end if;
    raise;
  end;

  insert into app.engagement_contacts(engagement_id, name, title, email, phone, is_primary, created_by)
  values (r.id, trim(k ->> 'name'), nullif(k ->> 'title', ''), lower(nullif(k ->> 'email', '')), nullif(k ->> 'phone', ''), true, v_user);
  if coalesce(trim(p_payload ->> 'note'), '') <> '' then
    insert into app.engagement_notes(engagement_id, author_id, body) values (r.id, v_user, trim(p_payload ->> 'note'));
  end if;
  perform app._activity(r.id, 'system', 'Lead created');
  perform app._audit('lead.create', 'engagement', r.id, r.code, jsonb_build_object('department', v_dept.code));
  if coalesce((p_payload ->> 'submit')::boolean, false) then r := app._submit_core(r.id); end if;
  return to_jsonb(r);
end $$;

create function app.fn_update_engagement(p_id uuid, p_payload jsonb, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; k jsonb := p_payload -> 'contact'; c app.companies;
begin
  perform app._require_perm('createLead');
  r := app._get_eng(p_id, true);
  perform app._require_owner(r);
  if r.approval not in ('draft', 'returned') then perform app.err('INVALID_TRANSITION', jsonb_build_object('from', r.approval)); end if;
  if p_expected_version is not null and r.version <> p_expected_version then perform app.err('VERSION_CONFLICT'); end if;
  if k ->> 'email' is not null and lower(k ->> 'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform app._missing(array['contact.email']);
  end if;
  update app.engagements set
    summary = case when p_payload ? 'summary' then nullif(trim(p_payload ->> 'summary'), '') else summary end,
    source = case when p_payload ? 'source' then nullif(p_payload ->> 'source', '')::app.lead_source else source end,
    version = version + 1
  where id = r.id returning * into r;
  select * into c from app.companies where id = r.company_id;
  if c.visibility = 'unpublished' and c.created_by = app.current_user_id() and p_payload ? 'company' then
    update app.companies set
      website = case when p_payload -> 'company' ? 'website' then nullif(p_payload -> 'company' ->> 'website', '') else website end,
      industry = case when p_payload -> 'company' ? 'industry' then nullif(p_payload -> 'company' ->> 'industry', '')::app.industry else industry end,
      hq_city = case when p_payload -> 'company' ? 'hqCity' then nullif(p_payload -> 'company' ->> 'hqCity', '') else hq_city end
    where id = c.id;
  end if;
  if k is not null then
    update app.engagement_contacts set
      name = coalesce(nullif(trim(k ->> 'name'), ''), name),
      title = case when k ? 'title' then nullif(k ->> 'title', '') else title end,
      email = case when k ? 'email' then lower(nullif(k ->> 'email', '')) else email end,
      phone = case when k ? 'phone' then nullif(k ->> 'phone', '') else phone end
    where id = (select id from app.engagement_contacts where engagement_id = r.id and is_primary limit 1);
  end if;
  perform app._audit('lead.update', 'engagement', r.id, r.code);
  return to_jsonb(r);
end $$;

create function app.fn_submit_engagement(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_perm('createLead');
  return to_jsonb(app._submit_core(p_id));
end $$;

create function app.fn_decide_engagement(p_id uuid, p_action text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; v_user uuid := app._require_perm('approveLead'); v_name text;
begin
  if p_action not in ('approve', 'return', 'reject') then perform app._missing(array['action']); end if;
  r := app._get_eng(p_id, true);
  if r.owner_id = v_user then perform app.err('FORBIDDEN', jsonb_build_object('reason', 'self_approval')); end if;
  if r.approval <> 'pending_approval' then perform app.err('INVALID_TRANSITION', jsonb_build_object('from', r.approval)); end if;
  if p_action in ('return', 'reject') and coalesce(trim(p_reason), '') = '' then perform app._missing(array['reason']); end if;
  update app.engagements set
    approval = case p_action when 'approve' then 'approved' when 'return' then 'returned' else 'rejected' end::app.approval_state,
    decided_by = v_user, decided_at = now(), decision_reason = nullif(trim(p_reason), ''), version = version + 1
  where id = r.id returning * into r;
  insert into app.engagement_approvals(engagement_id, action, actor_id, reason)
    values (r.id, p_action::app.approval_action, v_user, nullif(trim(p_reason), ''));
  select c.name into v_name from app.companies c where c.id = r.company_id;
  if p_action = 'approve' then
    update app.companies set visibility = 'published' where id = r.company_id and visibility = 'unpublished';
  end if;
  perform app._activity(r.id, 'system', case p_action when 'approve' then 'Approved' when 'return' then 'Returned for modification: ' || trim(p_reason) else 'Rejected: ' || trim(p_reason) end);
  perform app._notify_user(r.owner_id, 'lead.' || case p_action when 'approve' then 'approved' when 'return' then 'returned' else 'rejected' end,
    v_name || ' (' || r.code || ') was ' || case p_action when 'approve' then 'approved' when 'return' then 'returned for modification' else 'rejected' end
      || coalesce('. Reason: ' || nullif(trim(p_reason), ''), '.'), 'engagement', r.id);
  perform app._audit('lead.' || p_action, 'engagement', r.id, r.code, jsonb_build_object('reason', nullif(trim(p_reason), '')));
  return to_jsonb(r);
end $$;

create function app.fn_set_engagement_status(p_id uuid, p_status app.engagement_status) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements;
begin
  perform app._require_staff();
  r := app._get_eng(p_id, true);
  perform app._require_owner(r);
  if p_status in ('participation_confirmed', 'converted') then perform app.err('INVALID_TRANSITION', jsonb_build_object('to', p_status)); end if;
  if r.approval <> 'approved' or r.conversion <> 'none' or r.status = 'converted' then
    perform app.err('INVALID_TRANSITION', jsonb_build_object('approval', r.approval, 'conversion', r.conversion));
  end if;
  update app.engagements set status = p_status, version = version + 1 where id = r.id returning * into r;
  perform app._activity(r.id, 'system', 'Status changed to ' || replace(p_status::text, '_', ' '));
  perform app._audit('lead.status', 'engagement', r.id, r.code, jsonb_build_object('status', p_status));
  return to_jsonb(r);
end $$;

create function app.fn_record_confirmation(p_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; v_contact uuid := nullif(p_payload ->> 'contactId', '')::uuid; v_missing text[] := '{}';
begin
  perform app._require_staff();
  r := app._get_eng(p_id, true);
  perform app._require_owner(r);
  if r.approval <> 'approved' or r.conversion <> 'none' then perform app.err('INVALID_TRANSITION'); end if;
  if nullif(p_payload ->> 'confirmedOn', '') is null then v_missing := array_append(v_missing, 'confirmedOn'); end if;
  if coalesce(trim(p_payload ->> 'details'), '') = '' then v_missing := array_append(v_missing, 'details'); end if;
  if v_contact is not null and not exists (select 1 from app.engagement_contacts where id = v_contact and engagement_id = r.id) then
    v_missing := array_append(v_missing, 'contactId');
  end if;
  perform app._missing(v_missing);
  insert into app.engagement_confirmations(engagement_id, confirmed_on, contact_id, mode, details, recorded_by)
  values (r.id, (p_payload ->> 'confirmedOn')::date, v_contact, nullif(p_payload ->> 'mode', ''), trim(p_payload ->> 'details'), app.current_user_id())
  on conflict (engagement_id) do update set confirmed_on = excluded.confirmed_on, contact_id = excluded.contact_id,
    mode = excluded.mode, details = excluded.details, recorded_by = excluded.recorded_by;
  update app.engagements set status = 'participation_confirmed', version = version + 1 where id = r.id returning * into r;
  perform app._activity(r.id, 'system', 'Participation confirmed on ' || to_char((p_payload ->> 'confirmedOn')::date, 'DD Mon YYYY'));
  perform app._audit('lead.confirm', 'engagement', r.id, r.code);
  return to_jsonb(r);
end $$;

create function app.fn_add_activity(p_id uuid, p_type app.activity_type, p_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements;
begin
  perform app._require_staff();
  r := app._get_eng(p_id);
  perform app._require_owner(r);
  if p_type = 'system' then perform app._missing(array['type']); end if;
  if r.approval = 'rejected' then perform app.err('INVALID_TRANSITION'); end if;
  if coalesce(trim(p_text), '') = '' then perform app._missing(array['text']); end if;
  perform app._activity(r.id, p_type, trim(p_text));
  perform app._audit('lead.activity', 'engagement', r.id, r.code);
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_add_note(p_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; v_role app.user_role := app.current_role();
begin
  perform app._require_staff();
  r := app._get_eng(p_id);
  if not (r.owner_id = app.current_user_id() or v_role in ('teamlead', 'superadmin')) then
    perform app.err('FORBIDDEN', jsonb_build_object('reason', 'note_authors'));
  end if;
  if coalesce(trim(p_body), '') = '' then perform app._missing(array['body']); end if;
  insert into app.engagement_notes(engagement_id, author_id, body) values (r.id, app.current_user_id(), trim(p_body));
  perform app._audit('lead.note', 'engagement', r.id, r.code);
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_add_outcome(p_id uuid, p_text text, p_on date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements;
begin
  perform app._require_staff();
  r := app._get_eng(p_id);
  perform app._require_owner(r);
  if r.approval <> 'approved' then perform app.err('INVALID_TRANSITION'); end if;
  if coalesce(trim(p_text), '') = '' then perform app._missing(array['text']); end if;
  insert into app.engagement_outcomes(engagement_id, recorded_by, recorded_on, text)
    values (r.id, app.current_user_id(), coalesce(p_on, app.today_ist()), trim(p_text));
  perform app._audit('lead.outcome', 'engagement', r.id, r.code);
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_add_contact(p_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; v_id uuid;
begin
  perform app._require_staff();
  r := app._get_eng(p_id);
  perform app._require_owner(r);
  if r.approval = 'rejected' then perform app.err('INVALID_TRANSITION'); end if;
  if coalesce(trim(p_payload ->> 'name'), '') = '' then perform app._missing(array['name']); end if;
  if p_payload ->> 'email' is not null and lower(p_payload ->> 'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform app._missing(array['email']); end if;
  insert into app.engagement_contacts(engagement_id, name, title, email, phone, created_by)
  values (r.id, trim(p_payload ->> 'name'), nullif(p_payload ->> 'title', ''), lower(nullif(p_payload ->> 'email', '')),
          nullif(p_payload ->> 'phone', ''), app.current_user_id()) returning id into v_id;
  perform app._audit('lead.contact', 'engagement', r.id, r.code);
  return jsonb_build_object('id', v_id);
end $$;

-- ---------------------------------------------------------------------------
-- Conversion
-- ---------------------------------------------------------------------------
create function app.fn_request_conversion(p_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; v_missing text[] := '{}'; v_name text;
begin
  perform app._require_perm('requestConversion');
  r := app._get_eng(p_id, true);
  perform app._require_owner(r);
  if r.approval <> 'approved' then v_missing := array_append(v_missing, 'approval'); end if;
  if r.status <> 'participation_confirmed' then v_missing := array_append(v_missing, 'participation_confirmed'); end if;
  if not exists (select 1 from app.engagement_confirmations where engagement_id = r.id) then v_missing := array_append(v_missing, 'confirmation'); end if;
  if not exists (select 1 from app.engagement_contacts where engagement_id = r.id) then v_missing := array_append(v_missing, 'contact'); end if;
  if r.conversion <> 'none' then perform app.err('INVALID_TRANSITION', jsonb_build_object('conversion', r.conversion)); end if;
  if array_length(v_missing, 1) > 0 then perform app.err('NOT_READY_FOR_CONVERSION', jsonb_build_object('missing', to_jsonb(v_missing))); end if;
  v_missing := '{}';
  if coalesce(trim(p_payload ->> 'roles'), '') = '' then v_missing := array_append(v_missing, 'roles'); end if;
  if coalesce((p_payload ->> 'openings')::int, 0) <= 0 then v_missing := array_append(v_missing, 'openings'); end if;
  perform app._missing(v_missing);
  update app.engagements set conversion = 'requested', conv_requested_at = now(), conv_roles = trim(p_payload ->> 'roles'),
    conv_openings = (p_payload ->> 'openings')::int, conv_timeline = nullif(p_payload ->> 'timeline', ''),
    conv_note = nullif(p_payload ->> 'note', ''), version = version + 1 where id = r.id returning * into r;
  select name into v_name from app.companies where id = r.company_id;
  perform app._activity(r.id, 'system', 'Conversion requested');
  perform app._notify_permission('convertLead', 'conversion.requested',
    'Conversion requested for ' || v_name || ' (' || r.code || ').', 'engagement', r.id, r.team_id);
  perform app._audit('lead.conversion_request', 'engagement', r.id, r.code);
  return to_jsonb(r);
end $$;
