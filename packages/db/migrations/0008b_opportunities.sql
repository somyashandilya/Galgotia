-- ---------------------------------------------------------------------------
-- Opportunity payload handling
-- ---------------------------------------------------------------------------
create function app._apply_opp_payload(p_opp uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_dept_ids uuid[]; v_course_ids uuid[]; v_docs text[];
begin
  update app.opportunities set
    title = case when p ? 'title' then coalesce(nullif(trim(p ->> 'title'), ''), title) else title end,
    employment_type = case when p ? 'employmentType' then (p ->> 'employmentType')::app.employment_type else employment_type end,
    jd = case when p ? 'jd' then nullif(trim(p ->> 'jd'), '') else jd end,
    location = case when p ? 'location' then nullif(trim(p ->> 'location'), '') else location end,
    compensation_label = case when p ? 'compensationLabel' then nullif(trim(p ->> 'compensationLabel'), '') else compensation_label end,
    compensation_lpa = case when p ? 'compensationLpa' then nullif(p ->> 'compensationLpa', '')::numeric else compensation_lpa end,
    openings = case when p ? 'openings' then nullif(p ->> 'openings', '')::int else openings end,
    deadline = case when p ? 'deadline' then nullif(p ->> 'deadline', '')::date else deadline end,
    version = version + 1
  where id = p_opp;

  insert into app.opportunity_criteria(opportunity_id) values (p_opp) on conflict do nothing;
  update app.opportunity_criteria set
    min_cgpa = case when p ? 'minCgpa' then nullif(p ->> 'minCgpa', '')::numeric else min_cgpa end,
    class10_min = case when p ? 'class10Min' then nullif(p ->> 'class10Min', '')::numeric else class10_min end,
    class12_min = case when p ? 'class12Min' then nullif(p ->> 'class12Min', '')::numeric else class12_min end,
    max_active_backlogs = case when p ? 'maxActiveBacklogs' then nullif(p ->> 'maxActiveBacklogs', '')::smallint else max_active_backlogs end,
    max_historical_backlogs = case when p ? 'maxHistoricalBacklogs' then nullif(p ->> 'maxHistoricalBacklogs', '')::smallint else max_historical_backlogs end,
    graduation_year = case when p ? 'graduationYear' then nullif(p ->> 'graduationYear', '')::smallint else graduation_year end,
    required_skills = case when p ? 'requiredSkills'
      then array(select distinct trim(x) from jsonb_array_elements_text(p -> 'requiredSkills') x where trim(x) <> '') else required_skills end,
    additional_criteria = case when p ? 'additionalCriteria' then nullif(trim(p ->> 'additionalCriteria'), '') else additional_criteria end
  where opportunity_id = p_opp;

  if p ? 'departmentIds' then
    v_dept_ids := array(select x::uuid from jsonb_array_elements_text(p -> 'departmentIds') x);
    if exists (select 1 from unnest(v_dept_ids) d where not exists (select 1 from app.departments where id = d)) then
      perform app._missing(array['departmentIds']);
    end if;
    delete from app.opportunity_departments where opportunity_id = p_opp;
    insert into app.opportunity_departments select p_opp, d from unnest(v_dept_ids) d;
  end if;
  if p ? 'courseIds' then
    v_course_ids := array(select x::uuid from jsonb_array_elements_text(p -> 'courseIds') x);
    delete from app.opportunity_courses where opportunity_id = p_opp;
    insert into app.opportunity_courses select p_opp, c.id from app.courses c
      where c.id = any (v_course_ids)
        and c.department_id in (select department_id from app.opportunity_departments where opportunity_id = p_opp);
  end if;
  if p ? 'requiredDocuments' then
    v_docs := array(select jsonb_array_elements_text(p -> 'requiredDocuments'));
    delete from app.opportunity_required_documents where opportunity_id = p_opp;
    insert into app.opportunity_required_documents select p_opp, d::app.doc_type from unnest(v_docs) d on conflict do nothing;
  end if;
  insert into app.opportunity_required_documents values (p_opp, 'resume') on conflict do nothing;
end $$;

create function app._opp_missing(p_opp uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare o app.opportunities; c app.opportunity_criteria; m text[] := '{}';
begin
  select * into o from app.opportunities where id = p_opp;
  select * into c from app.opportunity_criteria where opportunity_id = p_opp;
  if coalesce(o.title, '') = '' then m := array_append(m, 'title'); end if;
  if coalesce(o.jd, '') = '' then m := array_append(m, 'jd'); end if;
  if coalesce(o.compensation_label, '') = '' then m := array_append(m, 'compensationLabel'); end if;
  if coalesce(o.openings, 0) <= 0 then m := array_append(m, 'openings'); end if;
  if coalesce(o.location, '') = '' then m := array_append(m, 'location'); end if;
  if o.deadline is null then m := array_append(m, 'deadline');
  elsif o.deadline < app.today_ist() then m := array_append(m, 'deadline'); end if;
  if not exists (select 1 from app.opportunity_departments where opportunity_id = p_opp) then m := array_append(m, 'departmentIds'); end if;
  if c.min_cgpa is null then m := array_append(m, 'minCgpa'); end if;
  if c.class10_min is null then m := array_append(m, 'class10Min'); end if;
  if c.class12_min is null then m := array_append(m, 'class12Min'); end if;
  if c.max_active_backlogs is null then m := array_append(m, 'maxActiveBacklogs'); end if;
  if c.max_historical_backlogs is null then m := array_append(m, 'maxHistoricalBacklogs'); end if;
  if c.graduation_year is null then m := array_append(m, 'graduationYear'); end if;
  if coalesce(array_length(c.required_skills, 1), 0) = 0 then m := array_append(m, 'requiredSkills'); end if;
  return m;
end $$;

create function app._get_opp(p_id uuid, p_lock boolean default false) returns app.opportunities
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities;
begin
  if p_lock then select * into o from app.opportunities where id = p_id for update;
  else select * into o from app.opportunities where id = p_id; end if;
  if not found then perform app.err('NOT_FOUND'); end if;
  perform app._get_eng(o.engagement_id);   -- NOT_FOUND when out of scope
  return o;
end $$;

-- ---------------------------------------------------------------------------
-- Conversion, editing, submission, review
-- ---------------------------------------------------------------------------
create function app._submit_opp_core(p_id uuid) returns app.opportunities
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities; m text[]; v_company text;
begin
  o := app._get_opp(p_id, true);
  if o.status not in ('draft', 'returned') then perform app.err('INVALID_TRANSITION', jsonb_build_object('from', o.status)); end if;
  m := app._opp_missing(o.id);
  if array_length(m, 1) > 0 then perform app.err('INCOMPLETE_OPPORTUNITY', jsonb_build_object('missing', to_jsonb(m))); end if;
  update app.opportunities set status = 'pending_review', submitted_at = now(), version = version + 1 where id = o.id returning * into o;
  insert into app.opportunity_reviews(opportunity_id, action, actor_id) values (o.id, 'submit', app.current_user_id());
  select c.name into v_company from app.companies c where c.id = o.company_id;
  perform app._notify_permission('reviewOpportunity', 'opportunity.pending_review',
    v_company || ' / ' || o.title || ' (' || o.code || ') is waiting for review.', 'opportunity', o.id);
  perform app._audit('opportunity.submit', 'opportunity', o.id, o.code);
  return o;
end $$;

create function app.fn_convert_engagement(p_id uuid, p_payload jsonb, p_submit boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.engagements; o app.opportunities; v_company text; v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
begin
  perform app._require_perm('convertLead');
  r := app._get_eng(p_id, true);
  if r.approval <> 'approved' or r.status <> 'participation_confirmed' or r.conversion = 'converted' then
    perform app.err('NOT_READY_FOR_CONVERSION', jsonb_build_object('approval', r.approval, 'status', r.status, 'conversion', r.conversion));
  end if;
  select name into v_company from app.companies where id = r.company_id;
  insert into app.opportunities(engagement_id, company_id, department_id, title, created_by, openings)
  values (r.id, r.company_id, r.department_id, coalesce(nullif(trim(v_payload ->> 'title'), ''), v_company || ' opportunity'),
          app.current_user_id(), r.conv_openings)
  returning * into o;
  if not v_payload ? 'departmentIds' then v_payload := v_payload || jsonb_build_object('departmentIds', jsonb_build_array(r.department_id)); end if;
  perform app._apply_opp_payload(o.id, v_payload);
  update app.engagements set conversion = 'converted', status = 'converted', opportunity_id = o.id,
    converted_at = now(), converted_by = app.current_user_id(), version = version + 1 where id = r.id returning * into r;
  insert into app.engagement_outcomes(engagement_id, recorded_by, text) values (r.id, app.current_user_id(), 'Converted to opportunity ' || o.code);
  perform app._activity(r.id, 'system', 'Converted to opportunity ' || o.code);
  perform app._notify_user(r.owner_id, 'conversion.converted', v_company || ' (' || r.code || ') was converted to opportunity ' || o.code || '.', 'opportunity', o.id);
  perform app._audit('lead.convert', 'engagement', r.id, r.code, jsonb_build_object('opportunity', o.code));
  if p_submit then o := app._submit_opp_core(o.id);
  else select * into o from app.opportunities where id = o.id; end if;
  return to_jsonb(o);
end $$;

create function app.fn_save_opportunity(p_id uuid, p_payload jsonb, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities;
begin
  perform app._require_perm('convertLead');
  o := app._get_opp(p_id, true);
  if o.status not in ('draft', 'returned') then perform app.err('INVALID_TRANSITION', jsonb_build_object('from', o.status)); end if;
  if p_expected_version is not null and o.version <> p_expected_version then perform app.err('VERSION_CONFLICT'); end if;
  perform app._apply_opp_payload(o.id, p_payload);
  select * into o from app.opportunities where id = o.id;
  perform app._audit('opportunity.update', 'opportunity', o.id, o.code);
  return to_jsonb(o);
end $$;

create function app.fn_submit_opportunity(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_perm('convertLead');
  return to_jsonb(app._submit_opp_core(p_id));
end $$;

create function app.fn_opportunity_missing(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o app.opportunities;
begin
  perform app._require_staff();
  o := app._get_opp(p_id);
  return jsonb_build_object('missing', to_jsonb(app._opp_missing(o.id)));
end $$;

create function app.fn_review_opportunity(p_id uuid, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities; e app.engagements; v_user uuid := app._require_perm('reviewOpportunity');
        v_company text; v_drive uuid; s record;
begin
  if p_action not in ('approve', 'return') then perform app._missing(array['action']); end if;
  o := app._get_opp(p_id, true);
  if o.status <> 'pending_review' then perform app.err('INVALID_TRANSITION', jsonb_build_object('from', o.status)); end if;
  if p_action = 'return' and coalesce(trim(p_note), '') = '' then perform app._missing(array['note']); end if;
  update app.opportunities set
    status = case p_action when 'approve' then 'published' else 'returned' end::app.opportunity_status,
    reviewed_by = v_user, reviewed_at = now(), review_note = nullif(trim(p_note), ''),
    published_at = case when p_action = 'approve' then now() else published_at end, version = version + 1
  where id = o.id returning * into o;
  insert into app.opportunity_reviews(opportunity_id, action, actor_id, note) values (o.id, p_action::app.review_action, v_user, nullif(trim(p_note), ''));
  select * into e from app.engagements where id = o.engagement_id;
  select c.name into v_company from app.companies c where c.id = o.company_id;
  if p_action = 'approve' then
    insert into app.drives(opportunity_id, instructions) values (o.id, 'Date to be announced') on conflict do nothing returning id into v_drive;
    perform app._notify_user(o.created_by, 'opportunity.published', v_company || ' / ' || o.title || ' (' || o.code || ') is published to students.', 'opportunity', o.id);
    perform app._notify_user(e.owner_id, 'opportunity.published', v_company || ' / ' || o.title || ' (' || o.code || ') is published to students.', 'opportunity', o.id);
    for s in select st.id from app.students st where st.status = 'active'
             and (app._eligibility(st.id, o.id) ->> 'eligible')::boolean loop
      perform app._notify_student(s.id, 'student.new_opportunity', 'New opportunity: ' || v_company || ' / ' || o.title || '. Apply before ' || to_char(o.deadline, 'DD Mon YYYY') || '.', 'opportunity', o.id);
    end loop;
  else
    perform app._notify_user(o.created_by, 'opportunity.returned', v_company || ' / ' || o.title || ' (' || o.code || ') was returned for changes: ' || trim(p_note), 'opportunity', o.id);
  end if;
  perform app._audit('opportunity.' || p_action, 'opportunity', o.id, o.code, jsonb_build_object('note', nullif(trim(p_note), '')));
  return to_jsonb(o);
end $$;

create function app.fn_save_drive(p_opp uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities; e app.engagements; d app.drives; v_role app.user_role := app.current_role(); i int := 0; it jsonb;
begin
  perform app._require_staff();
  o := app._get_opp(p_opp);
  select * into e from app.engagements where id = o.engagement_id;
  if not (v_role = 'superadmin' or v_role = 'teamlead' or e.owner_id = app.current_user_id()) then
    perform app.err('FORBIDDEN', jsonb_build_object('reason', 'drive_editors'));
  end if;
  if o.status <> 'published' then perform app.err('INVALID_TRANSITION'); end if;
  insert into app.drives(opportunity_id) values (o.id) on conflict (opportunity_id) do nothing;
  update app.drives set
    drive_date = case when p_payload ? 'driveDate' then nullif(p_payload ->> 'driveDate', '')::date else drive_date end,
    mode = case when p_payload ? 'mode' then nullif(p_payload ->> 'mode', '')::app.drive_mode else mode end,
    venue = case when p_payload ? 'venue' then nullif(p_payload ->> 'venue', '') else venue end,
    link = case when p_payload ? 'link' then nullif(p_payload ->> 'link', '') else link end,
    instructions = case when p_payload ? 'instructions' then nullif(p_payload ->> 'instructions', '') else instructions end
  where opportunity_id = o.id returning * into d;
  if p_payload ? 'schedule' then
    delete from app.drive_schedule_items where drive_id = d.id;
    for it in select * from jsonb_array_elements(p_payload -> 'schedule') loop
      i := i + 1;
      insert into app.drive_schedule_items values (d.id, i, it ->> 'time', it ->> 'label');
    end loop;
  end if;
  perform app._audit('drive.update', 'opportunity', o.id, o.code);
  return to_jsonb(d);
end $$;

-- Staff preview of how many students would pass the hard checks, with names for staff in scope.
create function app.fn_eligibility_preview(p_criteria jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; n int := 0; s app.students; res jsonb;
begin
  perform app._require_perm('convertLead');
  for s in select * from app.students where status = 'active' order by full_name loop
    res := app._eligibility_core(s, p_criteria);
    if (res ->> 'eligible')::boolean then
      n := n + 1;
      v := v || jsonb_build_object('universityId', s.university_id, 'name', s.full_name);
    end if;
  end loop;
  return jsonb_build_object('count', n, 'students', v);
end $$;
