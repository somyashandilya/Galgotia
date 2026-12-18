create function app._require_student() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.current_student_id();
begin
  if v is null then perform app.err('UNAUTHENTICATED'); end if;
  return v;
end $$;

create function app._stage_name(p_stage int) returns text language sql immutable as $$
  select (array['Applied','Resume Screening','Online Assessment','Technical Interview','HR Interview','Selected'])[p_stage + 1]
$$;

-- Student opportunity shape: a whitelist of columns. No engagement, owner, team or lead data.
create function app._student_opp_json(o app.opportunities, p_student uuid, p_detail boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare el jsonb; applied boolean; j jsonb; d app.drives; c app.opportunity_criteria;
begin
  el := app._eligibility(p_student, o.id);
  applied := exists (select 1 from app.applications a where a.student_id = p_student and a.opportunity_id = o.id);
  j := jsonb_build_object(
    'id', o.id, 'code', o.code, 'title', o.title,
    'company', (select name from app.companies where id = o.company_id),
    'department', (select name from app.departments where id = o.department_id),
    'employmentType', o.employment_type, 'location', o.location, 'compensationLabel', o.compensation_label,
    'openings', o.openings, 'deadline', o.deadline, 'closed', o.deadline < app.today_ist(),
    'applied', applied, 'eligible', (el ->> 'eligible')::boolean);
  if p_detail then
    select * into c from app.opportunity_criteria where opportunity_id = o.id;
    j := j || jsonb_build_object('jd', o.jd, 'checks', el -> 'checks',
      'requiredDocuments', coalesce((select jsonb_agg(doc_type order by doc_type) from app.opportunity_required_documents where opportunity_id = o.id), '[]'::jsonb),
      'requiredSkills', to_jsonb(c.required_skills), 'additionalCriteria', c.additional_criteria);
    if applied or (el ->> 'eligible')::boolean then
      select * into d from app.drives where opportunity_id = o.id;
      if found then
        j := j || jsonb_build_object('drive', jsonb_build_object('code', d.code, 'driveDate', d.drive_date, 'mode', d.mode,
          'venue', d.venue, 'link', d.link, 'instructions', d.instructions,
          'schedule', coalesce((select jsonb_agg(jsonb_build_object('time', time_label, 'label', label) order by sort) from app.drive_schedule_items where drive_id = d.id), '[]'::jsonb)));
      end if;
    end if;
  else
    j := j || jsonb_build_object('failing', coalesce((select jsonb_agg(x ->> 'label') from jsonb_array_elements(el -> 'checks') x where not (x ->> 'pass')::boolean and not (x ->> 'informational')::boolean), '[]'::jsonb));
  end if;
  return j;
end $$;

create function app.fn_list_student_opportunities(p_filters jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app._require_student(); o app.opportunities; out jsonb := '[]'::jsonb; j jsonb;
        q text := lower(coalesce(p_filters ->> 'q', '')); f text := coalesce(p_filters ->> 'filter', 'all');
        v_dept uuid := nullif(p_filters ->> 'departmentId', '')::uuid;
begin
  for o in select * from app.opportunities where status = 'published' order by deadline, code loop
    j := app._student_opp_json(o, s, false);
    if q <> '' and position(q in lower((j ->> 'company') || ' ' || (j ->> 'title') || ' ' || coalesce(j ->> 'location', ''))) = 0 then continue; end if;
    if v_dept is not null and o.department_id <> v_dept then continue; end if;
    if f = 'eligible' and not (j ->> 'eligible')::boolean then continue; end if;
    if f = 'ineligible' and (j ->> 'eligible')::boolean then continue; end if;
    if f = 'applied' and not (j ->> 'applied')::boolean then continue; end if;
    out := out || j;
  end loop;
  return out;
end $$;

create function app.fn_get_student_opportunity(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app._require_student(); o app.opportunities;
begin
  select * into o from app.opportunities where id = p_id and status = 'published';
  if not found then perform app.err('NOT_FOUND'); end if;
  return app._student_opp_json(o, s, true);
end $$;

create function app.fn_apply(p_opp uuid, p_document_ids uuid[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s uuid := app._require_student(); o app.opportunities; e app.engagements; el jsonb; a app.applications;
  v_missing text[]; v_failing jsonb; v_docs uuid[]; v_name text; v_stu text; v_dept text;
begin
  select * into o from app.opportunities where id = p_opp;
  if not found or o.status <> 'published' then perform app.err('NOT_PUBLISHED'); end if;
  if o.deadline < app.today_ist() then perform app.err('DEADLINE_PASSED'); end if;
  el := app._eligibility(s, o.id);
  if not (el ->> 'eligible')::boolean then
    select jsonb_agg(x) into v_failing from jsonb_array_elements(el -> 'checks') x
      where not (x ->> 'pass')::boolean and not (x ->> 'informational')::boolean;
    perform app.err('NOT_ELIGIBLE', jsonb_build_object('failing', v_failing));
  end if;
  select array_agg(r.doc_type::text order by r.doc_type) into v_missing
    from app.opportunity_required_documents r
    where r.opportunity_id = o.id
      and not exists (select 1 from app.student_documents d where d.student_id = s and d.doc_type = r.doc_type and d.is_current);
  if array_length(v_missing, 1) > 0 then perform app.err('MISSING_DOCUMENTS', jsonb_build_object('types', to_jsonb(v_missing))); end if;
  select array_agg(d.id) into v_docs from app.student_documents d
    where d.student_id = s and d.is_current and d.doc_type in (select doc_type from app.opportunity_required_documents where opportunity_id = o.id);
  begin
    insert into app.applications(student_id, opportunity_id, eligibility_snapshot, document_ids)
    values (s, o.id, el, coalesce(v_docs, '{}')) returning * into a;
  exception when unique_violation then
    perform app.err('ALREADY_APPLIED');
  end;
  insert into app.application_stage_history(application_id, stage, changed_by) values (a.id, 0, null);
  select * into e from app.engagements where id = o.engagement_id;
  select c.name into v_name from app.companies c where c.id = o.company_id;
  select st.full_name into v_stu from app.students st where st.id = s;
  perform app._notify_user(e.owner_id, 'application.received', v_stu || ' applied to ' || v_name || ' / ' || o.title || ' (' || a.code || ').', 'application', a.id);
  if e.team_id is not null then
    perform app._notify_user((select lead_user_id from app.teams where id = e.team_id), 'application.received',
      v_stu || ' applied to ' || v_name || ' / ' || o.title || ' (' || a.code || ').', 'application', a.id);
  end if;
  perform app._notify_student(s, 'student.application_received', 'Your application to ' || v_name || ' / ' || o.title || ' was received.', 'application', a.id);
  perform app._audit('application.create', 'application', a.id, a.code, jsonb_build_object('opportunity', o.code));
  return to_jsonb(a);
end $$;

create function app._application_actor(p_id uuid) returns app.applications
language plpgsql security definer set search_path = '' as $$
declare a app.applications; o app.opportunities; e app.engagements; v_role app.user_role := app.current_role();
begin
  perform app._require_staff();
  select * into a from app.applications where id = p_id for update;
  if not found then perform app.err('NOT_FOUND'); end if;
  select * into o from app.opportunities where id = a.opportunity_id;
  e := app._get_eng(o.engagement_id);   -- NOT_FOUND when out of scope
  if not (v_role = 'superadmin' or v_role = 'teamlead' or e.owner_id = app.current_user_id()) then
    perform app.err('FORBIDDEN', jsonb_build_object('reason', 'application_managers'));
  end if;
  return a;
end $$;

create function app.fn_advance_application(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a app.applications; o app.opportunities; v_company text;
begin
  a := app._application_actor(p_id);
  select * into o from app.opportunities where id = a.opportunity_id;
  if a.outcome <> 'active' or a.current_stage >= 5 then perform app.err('INVALID_TRANSITION', jsonb_build_object('stage', a.current_stage, 'outcome', a.outcome)); end if;
  update app.applications set current_stage = current_stage + 1, version = version + 1 where id = a.id returning * into a;
  insert into app.application_stage_history(application_id, stage, changed_by) values (a.id, a.current_stage, app.current_user_id());
  select c.name into v_company from app.companies c where c.id = o.company_id;
  perform app._notify_student(a.student_id, 'student.stage_changed',
    case when a.current_stage = 5 then 'Congratulations. You were selected for ' || v_company || ' / ' || o.title || '.'
         else 'Your application to ' || v_company || ' / ' || o.title || ' moved to ' || app._stage_name(a.current_stage) || '.' end, 'application', a.id);
  perform app._audit('application.advance', 'application', a.id, a.code, jsonb_build_object('stage', app._stage_name(a.current_stage)));
  return to_jsonb(a);
end $$;

create function app.fn_reject_application(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a app.applications; o app.opportunities; v_company text;
begin
  a := app._application_actor(p_id);
  select * into o from app.opportunities where id = a.opportunity_id;
  if a.outcome <> 'active' or a.current_stage = 5 then perform app.err('INVALID_TRANSITION'); end if;
  update app.applications set outcome = 'rejected', version = version + 1 where id = a.id returning * into a;
  insert into app.application_stage_history(application_id, stage, changed_by, outcome) values (a.id, a.current_stage, app.current_user_id(), 'rejected');
  select c.name into v_company from app.companies c where c.id = o.company_id;
  perform app._notify_student(a.student_id, 'student.not_selected', 'Your application to ' || v_company || ' / ' || o.title || ' was not taken forward.', 'application', a.id);
  perform app._audit('application.reject', 'application', a.id, a.code);
  return to_jsonb(a);
end $$;

-- Student self-service: phone, interest, skills. Academic fields are never writable here.
create function app.fn_save_student_profile(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s uuid := app._require_student();
begin
  update app.students set
    phone = case when p_payload ? 'phone' then nullif(trim(p_payload ->> 'phone'), '') else phone end,
    career_interest = case when p_payload ? 'careerInterest' then nullif(trim(p_payload ->> 'careerInterest'), '') else career_interest end
  where id = s;
  if p_payload ? 'skills' then
    delete from app.student_skills where student_id = s;
    insert into app.student_skills select distinct s, trim(x) from jsonb_array_elements_text(p_payload -> 'skills') x where trim(x) <> '';
  end if;
  perform app._audit('student.profile', 'student', s, null);
  return jsonb_build_object('ok', true);
end $$;

create function app.fn_register_document(p_doc_type app.doc_type, p_path text, p_file_name text, p_size integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s uuid := app._require_student(); v_id uuid;
begin
  if p_path not like s::text || '/%' then perform app.err('FORBIDDEN', jsonb_build_object('reason', 'path_prefix')); end if;
  if p_size is null or p_size <= 0 or p_size > 5242880 then perform app.err('VALIDATION_FAILED', jsonb_build_object('fields', jsonb_build_array('size'))); end if;
  update app.student_documents set is_current = false where student_id = s and doc_type = p_doc_type and is_current;
  insert into app.student_documents(student_id, doc_type, storage_path, file_name, mime_type, size_bytes)
  values (s, p_doc_type, p_path, regexp_replace(p_file_name, '[^A-Za-z0-9._ -]', '_', 'g'), 'application/pdf', p_size) returning id into v_id;
  perform app._audit('student.document_upload', 'student_document', v_id, p_doc_type::text);
  return jsonb_build_object('id', v_id);
end $$;

create function app.fn_remove_document(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s uuid := app._require_student();
begin
  if not exists (select 1 from app.student_documents where id = p_id and student_id = s and is_current) then perform app.err('NOT_FOUND'); end if;
  if exists (select 1 from app.applications a where a.student_id = s and a.outcome = 'active' and p_id = any (a.document_ids)) then
    perform app.err('DOCUMENT_IN_USE');
  end if;
  update app.student_documents set is_current = false where id = p_id;   -- retained for audit, never hard-deleted
  perform app._audit('student.document_remove', 'student_document', p_id, null);
  return jsonb_build_object('ok', true);
end $$;

-- Authorization for a signed URL: returns the storage path if the caller may read it.
create function app.fn_document_path(p_doc uuid, p_application uuid default null) returns text
language plpgsql stable security definer set search_path = '' as $$
declare d app.student_documents; a app.applications; o app.opportunities;
begin
  select * into d from app.student_documents where id = p_doc;
  if not found then perform app.err('NOT_FOUND'); end if;
  if app.current_student_id() is not null then
    if d.student_id <> app.current_student_id() then perform app.err('NOT_FOUND'); end if;
    return d.storage_path;
  end if;
  perform app._require_staff();
  select * into a from app.applications where id = p_application and student_id = d.student_id and p_doc = any (document_ids);
  if not found then perform app.err('NOT_FOUND'); end if;
  select * into o from app.opportunities where id = a.opportunity_id;
  perform app._get_eng(o.engagement_id);
  perform app._audit('application.document_view', 'student_document', d.id, d.doc_type::text);
  return d.storage_path;
end $$;

create function app.fn_mark_notifications_read(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if app.current_user_id() is null and app.current_student_id() is null then perform app.err('UNAUTHENTICATED'); end if;
  update app.notifications set read_at = now()
    where read_at is null and (p_ids is null or id = any (p_ids))
      and (recipient_user_id = app.current_user_id() or recipient_student_id = app.current_student_id());
  get diagnostics n = row_count;
  return n;
end $$;

create function app.fn_my_permissions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u app.app_users;
begin
  select * into u from app.app_users where id = app._require_staff();
  return jsonb_build_object('id', u.id, 'email', u.email, 'fullName', u.full_name, 'role', u.role, 'teamId', u.team_id,
    'teamName', (select name from app.teams where id = u.team_id), 'title', u.title,
    'permissions', coalesce((select jsonb_object_agg(permission_key, allowed) from app.role_permissions where role = u.role), '{}'::jsonb),
    'unread', (select count(*) from app.notifications where recipient_user_id = u.id and read_at is null));
end $$;
