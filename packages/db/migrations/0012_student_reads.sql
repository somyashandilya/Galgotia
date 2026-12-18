-- Student-facing reads. Students have no direct access to opportunities, drives or companies; these
-- functions return whitelisted columns for the calling student only.
create function app._application_json(a app.applications) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'code', a.code, 'opportunityId', o.id, 'opportunityCode', o.code,
    'company', (select name from app.companies where id = o.company_id), 'title', o.title,
    'location', o.location, 'compensationLabel', o.compensation_label,
    'appliedAt', a.applied_at, 'currentStage', a.current_stage, 'stageName', app._stage_name(a.current_stage), 'outcome', a.outcome,
    'history', coalesce((select jsonb_agg(jsonb_build_object('stage', h.stage, 'stageName', app._stage_name(h.stage), 'at', h.at, 'outcome', h.outcome) order by h.at, h.stage)
                         from app.application_stage_history h where h.application_id = a.id), '[]'::jsonb))
  from app.opportunities o where o.id = a.opportunity_id
$$;

create function app.fn_student_applications() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app._require_student();
begin
  return coalesce((select jsonb_agg(app._application_json(a) order by a.applied_at desc) from app.applications a where a.student_id = s), '[]'::jsonb);
end $$;

create function app.fn_student_application(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app._require_student(); a app.applications;
begin
  select * into a from app.applications where id = p_id and student_id = s;
  if not found then perform app.err('NOT_FOUND'); end if;
  return app._application_json(a);
end $$;

create function app.fn_student_drives() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app._require_student();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('code', d.code, 'opportunityId', o.id, 'opportunityCode', o.code,
        'company', (select name from app.companies where id = o.company_id), 'title', o.title,
        'driveDate', d.drive_date, 'mode', d.mode, 'venue', d.venue, 'link', d.link, 'instructions', d.instructions,
        'applied', exists (select 1 from app.applications a where a.student_id = s and a.opportunity_id = o.id),
        'schedule', coalesce((select jsonb_agg(jsonb_build_object('time', i.time_label, 'label', i.label) order by i.sort) from app.drive_schedule_items i where i.drive_id = d.id), '[]'::jsonb))
      order by d.drive_date nulls last)
    from app.drives d join app.opportunities o on o.id = d.opportunity_id
    where o.status = 'published'
      and (exists (select 1 from app.applications a where a.student_id = s and a.opportunity_id = o.id)
           or (app._eligibility(s, o.id) ->> 'eligible')::boolean)), '[]'::jsonb);
end $$;

create function app.fn_student_profile() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s app.students; v_done int := 0; docs jsonb; sk jsonb;
begin
  select * into s from app.students where id = app._require_student();
  select coalesce(jsonb_agg(skill order by skill), '[]'::jsonb) into sk from app.student_skills where student_id = s.id;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'docType', doc_type, 'fileName', file_name, 'sizeBytes', size_bytes, 'uploadedAt', uploaded_at) order by doc_type), '[]'::jsonb)
    into docs from app.student_documents where student_id = s.id and is_current;
  v_done := (case when coalesce(s.phone, '') <> '' then 25 else 0 end) + (case when jsonb_array_length(sk) > 0 then 25 else 0 end)
          + (case when exists (select 1 from app.student_documents where student_id = s.id and is_current and doc_type = 'resume') then 35 else 0 end)
          + (case when coalesce(s.career_interest, '') <> '' then 15 else 0 end);
  return jsonb_build_object('id', s.id, 'universityId', s.university_id, 'fullName', s.full_name, 'email', s.email, 'phone', s.phone,
    'department', (select name from app.departments where id = s.department_id), 'course', (select name from app.courses where id = s.course_id),
    'graduationYear', s.graduation_year, 'cgpa', s.cgpa, 'class10Pct', s.class10_pct, 'class12Pct', s.class12_pct,
    'activeBacklogs', s.active_backlogs, 'historicalBacklogs', s.historical_backlogs, 'careerInterest', s.career_interest,
    'skills', sk, 'documents', docs, 'completion', v_done);
end $$;

grant execute on function app.fn_student_applications(), app.fn_student_application(uuid), app.fn_student_drives(), app.fn_student_profile() to authenticated;
