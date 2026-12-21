-- Student administration (directory, record, activate and deactivate) and an audit trail for data exports.
-- Academic columns stay writable only by the import function. Nothing is deleted: deactivating a student stops sign-in
-- (the API checks status on every request) and keeps their applications.

create function app.fn_admin_students(p_filters jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(btrim(p_filters ->> 'q'), ''); v_dept uuid := nullif(p_filters ->> 'departmentId', '')::uuid;
        v_year int := nullif(p_filters ->> 'graduationYear', '')::int; v_status text := nullif(p_filters ->> 'status', '');
begin
  perform app._require_staff();
  if not (app.has_permission('viewManagement') or app.has_permission('manageUsers')) then perform app.err('FORBIDDEN', jsonb_build_object('permission', 'viewManagement')); end if;
  if v_status is not null and v_status not in ('active', 'inactive') then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'status')); end if;
  return jsonb_build_object('items', coalesce((
    select jsonb_agg(x order by x ->> 'fullName') from (
      select jsonb_build_object('id', s.id, 'universityId', s.university_id, 'fullName', s.full_name, 'email', s.email, 'phone', s.phone,
        'departmentId', s.department_id, 'department', d.name, 'course', c.name, 'graduationYear', s.graduation_year, 'cgpa', s.cgpa,
        'class10Pct', s.class10_pct, 'class12Pct', s.class12_pct, 'activeBacklogs', s.active_backlogs, 'historicalBacklogs', s.historical_backlogs, 'status', s.status,
        'applications', (select count(*) from app.applications a where a.student_id = s.id),
        'selected', (select count(*) from app.applications a where a.student_id = s.id and a.current_stage = 5 and a.outcome = 'active'),
        'hasResume', exists (select 1 from app.student_documents sd where sd.student_id = s.id and sd.is_current and sd.doc_type = 'resume')) as x
      from app.students s join app.departments d on d.id = s.department_id join app.courses c on c.id = s.course_id
      where (v_q is null or s.full_name ilike '%' || v_q || '%' or s.university_id ilike '%' || v_q || '%' or s.email ilike '%' || v_q || '%')
        and (v_dept is null or s.department_id = v_dept) and (v_year is null or s.graduation_year = v_year) and (v_status is null or s.status::text = v_status)
      order by s.full_name limit 500) q), '[]'::jsonb));
end $$;

create function app.fn_admin_student(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s app.students;
begin
  perform app._require_staff();
  if not (app.has_permission('viewManagement') or app.has_permission('manageUsers')) then perform app.err('FORBIDDEN', jsonb_build_object('permission', 'viewManagement')); end if;
  select * into s from app.students where id = p_id;
  if not found then perform app.err('NOT_FOUND'); end if;
  return jsonb_build_object('id', s.id, 'universityId', s.university_id, 'fullName', s.full_name, 'email', s.email, 'phone', s.phone,
    'department', (select name from app.departments where id = s.department_id), 'course', (select name from app.courses where id = s.course_id),
    'graduationYear', s.graduation_year, 'cgpa', s.cgpa, 'class10Pct', s.class10_pct, 'class12Pct', s.class12_pct,
    'activeBacklogs', s.active_backlogs, 'historicalBacklogs', s.historical_backlogs, 'careerInterest', s.career_interest, 'status', s.status,
    'skills', coalesce((select jsonb_agg(skill order by skill) from app.student_skills where student_id = s.id), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('docType', doc_type, 'fileName', file_name, 'uploadedAt', uploaded_at) order by doc_type)
                           from app.student_documents where student_id = s.id and is_current), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'code', a.code, 'opportunityId', o.id, 'company', co.name, 'title', o.title,
                                'currentStage', a.current_stage, 'outcome', a.outcome, 'appliedAt', a.applied_at) order by a.applied_at desc)
                              from app.applications a join app.opportunities o on o.id = a.opportunity_id join app.companies co on co.id = o.company_id
                              where a.student_id = s.id), '[]'::jsonb));
end $$;

create function app.fn_set_student_status(p_id uuid, p_status app.user_status) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s app.students;
begin
  perform app._require_perm('manageUsers');
  select * into s from app.students where id = p_id for update;
  if not found then perform app.err('NOT_FOUND'); end if;
  if s.status = p_status then return jsonb_build_object('id', s.id, 'status', s.status); end if;
  update app.students set status = p_status, updated_at = now() where id = p_id;
  perform app._audit(case when p_status = 'inactive' then 'student.deactivated' else 'student.activated' end, 'student', s.id, s.university_id || ' ' || s.full_name);
  return jsonb_build_object('id', s.id, 'status', p_status);
end $$;

-- Every export of lead, applicant, student or report data leaves a trace: who, what and how many rows.
create function app.fn_record_export(p_kind text, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_staff();
  if p_kind not in ('leads', 'applicants', 'students', 'reports') then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'kind')); end if;
  if p_kind = 'students' and not (app.has_permission('viewManagement') or app.has_permission('manageUsers')) then perform app.err('FORBIDDEN', jsonb_build_object('permission', 'viewManagement')); end if;
  perform app._audit('export.' || p_kind, 'export', null, 'CSV export of ' || p_kind, jsonb_build_object('rows', greatest(coalesce(p_rows, 0), 0)));
end $$;

-- The import counted rows skipped because the student already exists as imported. Count only rows that were added.
create or replace function app.fn_import_students(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; skipped int := 0; v_dept uuid; v_course uuid; errors jsonb := '[]'::jsonb; i int := 0;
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
    if found then n := n + 1; else skipped := skipped + 1; end if;
  end loop;
  perform app._audit('students.import', 'student', null, null, jsonb_build_object('rows', n, 'skipped', skipped));
  return jsonb_build_object('imported', n, 'skipped', skipped, 'errors', errors);
end $$;

grant execute on function app.fn_admin_students(jsonb), app.fn_admin_student(uuid), app.fn_set_student_status(uuid, app.user_status), app.fn_record_export(text, int) to authenticated;
