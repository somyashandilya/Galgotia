-- Placement drive rounds: dynamic rounds, scheduling, attendance, results, promotion and final selection.
-- Tables have RLS enabled and no grants: every read and write goes through the functions below.
create type app.round_status as enum ('planned','open','completed');
create type app.round_result as enum ('pending','passed','failed');

alter table app.drives add column finalized_at timestamptz;

create table app.drive_rounds (
  id uuid primary key default gen_random_uuid(),
  drive_id uuid not null references app.drives(id),
  seq smallint not null check (seq between 1 and 12),
  name text not null check (char_length(name) between 1 and 100),
  kind text not null default 'other' check (kind in ('aptitude','group_discussion','technical','hr','other')),
  scheduled_at timestamptz, venue text check (venue is null or char_length(venue) <= 300),
  status app.round_status not null default 'planned',
  completed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (drive_id, seq));
create table app.drive_round_participants (
  round_id uuid not null references app.drive_rounds(id),
  application_id uuid not null references app.applications(id),
  attended boolean, result app.round_result not null default 'pending',
  recorded_by uuid references app.app_users(id), recorded_at timestamptz,
  primary key (round_id, application_id));
create index ix_round_part_app on app.drive_round_participants(application_id);
alter table app.drive_rounds enable row level security;
alter table app.drive_round_participants enable row level security;
create trigger trg_touch before update on app.drive_rounds for each row execute function app.touch_updated_at();

-- Who may run a drive: the owner of the source lead, the Team Lead of that team, and the Super Admin
-- (the same people who can move applications). The Manager reads but does not run drives.
create function app._drive_actor(p_opp uuid) returns app.opportunities
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities; e app.engagements; v_role app.user_role := app.current_role();
begin
  perform app._require_staff();
  o := app._get_opp(p_opp);
  e := app._get_eng(o.engagement_id);
  if not (v_role = 'superadmin' or v_role = 'teamlead' or e.owner_id = app.current_user_id()) then
    perform app.err('FORBIDDEN', jsonb_build_object('reason', 'drive_managers'));
  end if;
  if o.status <> 'published' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'not_published')); end if;
  return o;
end $$;

create function app._round_for_update(p_round uuid) returns app.drive_rounds
language plpgsql security definer set search_path = '' as $$
declare r app.drive_rounds;
begin
  select * into r from app.drive_rounds where id = p_round for update;
  if not found then perform app.err('NOT_FOUND'); end if;
  return r;
end $$;

create function app._round_label(p_company text, p_title text, p_seq int, p_name text) returns text language sql immutable as $$
  select p_company || ' / ' || p_title || ', round ' || p_seq || ' (' || p_name || ')' $$;

create function app.fn_add_round(p_opp uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities; d app.drives; r app.drive_rounds; v_name text := btrim(coalesce(p_payload ->> 'name', ''));
begin
  o := app._drive_actor(p_opp);
  if v_name = '' then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'name')); end if;
  insert into app.drives(opportunity_id) values (o.id) on conflict (opportunity_id) do nothing;
  select * into d from app.drives where opportunity_id = o.id for update;
  if d.finalized_at is not null then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'drive_finalized')); end if;
  insert into app.drive_rounds(drive_id, seq, name, kind, scheduled_at, venue)
  values (d.id, coalesce((select max(seq) from app.drive_rounds where drive_id = d.id), 0) + 1, v_name,
          coalesce(nullif(p_payload ->> 'kind', ''), 'other'), nullif(p_payload ->> 'scheduledAt', '')::timestamptz, nullif(btrim(p_payload ->> 'venue'), ''))
  returning * into r;
  perform app._audit('drive.round_add', 'opportunity', o.id, o.code, jsonb_build_object('round', r.seq, 'name', r.name));
  return to_jsonb(r);
end $$;

create function app.fn_update_round(p_round uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.drive_rounds; o app.opportunities; v_company text; v_changed boolean; p record;
begin
  r := app._round_for_update(p_round);
  select o2.* into o from app.opportunities o2 join app.drives d on d.opportunity_id = o2.id where d.id = r.drive_id;
  o := app._drive_actor(o.id);
  if r.status = 'completed' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'round_completed')); end if;
  v_changed := (p_payload ? 'scheduledAt' and nullif(p_payload ->> 'scheduledAt', '')::timestamptz is distinct from r.scheduled_at)
            or (p_payload ? 'venue' and nullif(btrim(p_payload ->> 'venue'), '') is distinct from r.venue);
  update app.drive_rounds set
    name = coalesce(nullif(btrim(p_payload ->> 'name'), ''), name),
    kind = coalesce(nullif(p_payload ->> 'kind', ''), kind),
    scheduled_at = case when p_payload ? 'scheduledAt' then nullif(p_payload ->> 'scheduledAt', '')::timestamptz else scheduled_at end,
    venue = case when p_payload ? 'venue' then nullif(btrim(p_payload ->> 'venue'), '') else venue end
  where id = r.id returning * into r;
  if v_changed and r.status = 'open' then
    select c.name into v_company from app.companies c where c.id = o.company_id;
    for p in select a.student_id from app.drive_round_participants rp join app.applications a on a.id = rp.application_id where rp.round_id = r.id loop
      perform app._notify_student(p.student_id, 'student.round_rescheduled',
        app._round_label(v_company, o.title, r.seq, r.name) || ' was updated: ' || coalesce(to_char(r.scheduled_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH24:MI'), 'time to be announced') || coalesce(', ' || r.venue, '') || '.', 'opportunity', o.id);
    end loop;
  end if;
  perform app._audit('drive.round_update', 'opportunity', o.id, o.code, jsonb_build_object('round', r.seq));
  return to_jsonb(r);
end $$;

-- Opening a round publishes it to its participants: every active applicant for round 1, the previous round's passers afterwards.
create function app.fn_open_round(p_round uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.drive_rounds; o app.opportunities; prev app.drive_rounds; v_company text; n int; p record;
begin
  r := app._round_for_update(p_round);
  select o2.* into o from app.opportunities o2 join app.drives d on d.opportunity_id = o2.id where d.id = r.drive_id;
  o := app._drive_actor(o.id);
  if r.status <> 'planned' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'not_planned')); end if;
  if r.seq = 1 then
    insert into app.drive_round_participants(round_id, application_id)
      select r.id, a.id from app.applications a where a.opportunity_id = o.id and a.outcome = 'active';
  else
    select * into prev from app.drive_rounds where drive_id = r.drive_id and seq = r.seq - 1;
    if prev.status <> 'completed' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'previous_round_not_completed')); end if;
    insert into app.drive_round_participants(round_id, application_id)
      select r.id, rp.application_id from app.drive_round_participants rp join app.applications a on a.id = rp.application_id
      where rp.round_id = prev.id and rp.result = 'passed' and a.outcome = 'active';
  end if;
  select count(*) into n from app.drive_round_participants where round_id = r.id;
  if n = 0 then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'no_participants')); end if;
  update app.drive_rounds set status = 'open' where id = r.id returning * into r;
  select c.name into v_company from app.companies c where c.id = o.company_id;
  for p in select a.student_id from app.drive_round_participants rp join app.applications a on a.id = rp.application_id where rp.round_id = r.id loop
    perform app._notify_student(p.student_id, 'student.round_scheduled',
      app._round_label(v_company, o.title, r.seq, r.name) || ' is scheduled: ' || coalesce(to_char(r.scheduled_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH24:MI'), 'time to be announced') || coalesce(', ' || r.venue, '') || '.', 'opportunity', o.id);
  end loop;
  perform app._audit('drive.round_open', 'opportunity', o.id, o.code, jsonb_build_object('round', r.seq, 'participants', n));
  return to_jsonb(r) || jsonb_build_object('participants', n);
end $$;

create function app.fn_record_attendance(p_round uuid, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.drive_rounds; o app.opportunities; e jsonb; n int := 0;
begin
  r := app._round_for_update(p_round);
  select o2.* into o from app.opportunities o2 join app.drives d on d.opportunity_id = o2.id where d.id = r.drive_id;
  o := app._drive_actor(o.id);
  if r.status <> 'open' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'round_not_open')); end if;
  for e in select * from jsonb_array_elements(p_entries) loop
    update app.drive_round_participants set attended = (e ->> 'attended')::boolean, recorded_by = app.current_user_id(), recorded_at = now()
      where round_id = r.id and application_id = (e ->> 'applicationId')::uuid and result = 'pending';
    if not found then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'applicationId', 'reason', 'not_a_participant_or_result_recorded')); end if;
    n := n + 1;
  end loop;
  perform app._audit('drive.attendance', 'opportunity', o.id, o.code, jsonb_build_object('round', r.seq, 'entries', n));
  return jsonb_build_object('updated', n);
end $$;

create function app.fn_record_round_results(p_round uuid, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.drive_rounds; o app.opportunities; e jsonb; n int := 0; v_res app.round_result; v_att boolean;
begin
  r := app._round_for_update(p_round);
  select o2.* into o from app.opportunities o2 join app.drives d on d.opportunity_id = o2.id where d.id = r.drive_id;
  o := app._drive_actor(o.id);
  if r.status <> 'open' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'round_not_open')); end if;
  for e in select * from jsonb_array_elements(p_entries) loop
    v_res := (e ->> 'result')::app.round_result;
    if v_res = 'pending' then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'result')); end if;
    select attended into v_att from app.drive_round_participants where round_id = r.id and application_id = (e ->> 'applicationId')::uuid;
    if not found then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'applicationId', 'reason', 'not_a_participant')); end if;
    if v_res = 'passed' and v_att is distinct from true then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'result', 'reason', 'attendance_required')); end if;
    update app.drive_round_participants set result = v_res, recorded_by = app.current_user_id(), recorded_at = now()
      where round_id = r.id and application_id = (e ->> 'applicationId')::uuid;
    n := n + 1;
  end loop;
  perform app._audit('drive.results', 'opportunity', o.id, o.code, jsonb_build_object('round', r.seq, 'entries', n));
  return jsonb_build_object('updated', n);
end $$;

-- Closing a round needs a result for everyone who attended. Absentees fail automatically. Failed applicants are not taken forward.
create function app.fn_complete_round(p_round uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r app.drive_rounds; o app.opportunities; v_company text; v_pending int; p record; v_pass int := 0; v_fail int := 0; v_more boolean;
begin
  r := app._round_for_update(p_round);
  select o2.* into o from app.opportunities o2 join app.drives d on d.opportunity_id = o2.id where d.id = r.drive_id;
  o := app._drive_actor(o.id);
  if r.status <> 'open' then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'round_not_open')); end if;
  update app.drive_round_participants set result = 'failed', recorded_by = app.current_user_id(), recorded_at = now()
    where round_id = r.id and result = 'pending' and attended = false;
  select count(*) into v_pending from app.drive_round_participants where round_id = r.id and result = 'pending';
  if v_pending > 0 then perform app.err('RESULTS_PENDING', jsonb_build_object('pending', v_pending)); end if;
  update app.drive_rounds set status = 'completed', completed_at = now() where id = r.id returning * into r;
  select c.name into v_company from app.companies c where c.id = o.company_id;
  v_more := exists (select 1 from app.drive_rounds where drive_id = r.drive_id and seq > r.seq);
  for p in select rp.result, a.id as aid, a.student_id, a.current_stage from app.drive_round_participants rp join app.applications a on a.id = rp.application_id where rp.round_id = r.id loop
    if p.result = 'failed' then
      v_fail := v_fail + 1;
      update app.applications set outcome = 'rejected', version = version + 1 where id = p.aid and outcome = 'active';
      insert into app.application_stage_history(application_id, stage, changed_by, outcome) values (p.aid, p.current_stage, app.current_user_id(), 'rejected');
      perform app._notify_student(p.student_id, 'student.not_selected', app._round_label(v_company, o.title, r.seq, r.name) || ': you were not taken forward.', 'application', p.aid);
    else
      v_pass := v_pass + 1;
      perform app._notify_student(p.student_id, 'student.round_cleared', 'You cleared ' || app._round_label(v_company, o.title, r.seq, r.name) || case when v_more then '. The next round will be announced.' else '. The final selection will be announced.' end, 'application', p.aid);
    end if;
  end loop;
  perform app._audit('drive.round_complete', 'opportunity', o.id, o.code, jsonb_build_object('round', r.seq, 'passed', v_pass, 'failed', v_fail));
  return jsonb_build_object('round', r.seq, 'passed', v_pass, 'failed', v_fail);
end $$;

-- Final selection: only applicants who cleared the last round, and only when every round is complete.
create function app.fn_finalize_selection(p_opp uuid, p_application_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o app.opportunities; d app.drives; last_r app.drive_rounds; v_company text; a record; v_sel int := 0; v_rej int := 0; v_id uuid;
begin
  o := app._drive_actor(p_opp);
  select * into d from app.drives where opportunity_id = o.id for update;
  if not found or d.finalized_at is not null then perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'drive_finalized_or_missing')); end if;
  select * into last_r from app.drive_rounds where drive_id = d.id order by seq desc limit 1;
  if not found or exists (select 1 from app.drive_rounds where drive_id = d.id and status <> 'completed') then
    perform app.err('INVALID_TRANSITION', jsonb_build_object('reason', 'rounds_not_completed'));
  end if;
  foreach v_id in array coalesce(p_application_ids, '{}') loop
    if not exists (select 1 from app.drive_round_participants rp join app.applications ap on ap.id = rp.application_id
                   where rp.round_id = last_r.id and rp.application_id = v_id and rp.result = 'passed' and ap.outcome = 'active') then
      perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'applicationIds', 'reason', 'must_have_cleared_last_round'));
    end if;
  end loop;
  select c.name into v_company from app.companies c where c.id = o.company_id;
  for a in select ap.id, ap.student_id, ap.current_stage from app.applications ap where ap.opportunity_id = o.id and ap.outcome = 'active' loop
    if a.id = any (coalesce(p_application_ids, '{}')) then
      v_sel := v_sel + 1;
      update app.applications set current_stage = 5, version = version + 1 where id = a.id;
      insert into app.application_stage_history(application_id, stage, changed_by) values (a.id, 5, app.current_user_id());
      perform app._notify_student(a.student_id, 'student.stage_changed', 'Congratulations. You were selected for ' || v_company || ' / ' || o.title || '.', 'application', a.id);
    else
      v_rej := v_rej + 1;
      update app.applications set outcome = 'rejected', version = version + 1 where id = a.id;
      insert into app.application_stage_history(application_id, stage, changed_by, outcome) values (a.id, a.current_stage, app.current_user_id(), 'rejected');
      perform app._notify_student(a.student_id, 'student.not_selected', 'Your application to ' || v_company || ' / ' || o.title || ' was not taken forward.', 'application', a.id);
    end if;
  end loop;
  update app.drives set finalized_at = now() where id = d.id;
  perform app._audit('drive.finalize', 'opportunity', o.id, o.code, jsonb_build_object('selected', v_sel, 'notSelected', v_rej));
  return jsonb_build_object('selected', v_sel, 'notSelected', v_rej);
end $$;

-- Staff read: rounds with participants, for staff who can see the opportunity.
create function app.fn_drive_rounds(p_opp uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o app.opportunities; d app.drives;
begin
  perform app._require_staff();
  o := app._get_opp(p_opp);
  perform app._get_eng(o.engagement_id);
  select * into d from app.drives where opportunity_id = o.id;
  if not found then return jsonb_build_object('finalized', false, 'rounds', '[]'::jsonb); end if;
  return jsonb_build_object('finalized', d.finalized_at is not null, 'rounds', coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'seq', r.seq, 'name', r.name, 'kind', r.kind, 'scheduledAt', r.scheduled_at, 'venue', r.venue, 'status', r.status,
      'participants', coalesce((select jsonb_agg(jsonb_build_object('applicationId', rp.application_id, 'studentName', s.full_name, 'universityId', s.university_id,
          'attended', rp.attended, 'result', rp.result) order by s.full_name)
        from app.drive_round_participants rp join app.applications a on a.id = rp.application_id join app.students s on s.id = a.student_id where rp.round_id = r.id), '[]'::jsonb))
      order by r.seq) from app.drive_rounds r where r.drive_id = d.id), '[]'::jsonb));
end $$;

-- Student read: only the student's own applications and only rounds that have been opened.
create function app.fn_student_drive_rounds() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s uuid := app._require_student();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('opportunityId', o.id, 'company', (select name from app.companies where id = o.company_id), 'title', o.title,
      'rounds', (select jsonb_agg(jsonb_build_object('seq', r.seq, 'name', r.name, 'kind', r.kind, 'scheduledAt', r.scheduled_at, 'venue', r.venue, 'status', r.status,
          'participating', rp.application_id is not null, 'attended', rp.attended, 'result', rp.result) order by r.seq)
        from app.drive_rounds r left join app.drive_round_participants rp on rp.round_id = r.id and rp.application_id = a.id
        where r.drive_id = d.id and r.status <> 'planned')) order by o.deadline)
    from app.applications a join app.opportunities o on o.id = a.opportunity_id join app.drives d on d.opportunity_id = o.id
    where a.student_id = s and exists (select 1 from app.drive_rounds r2 where r2.drive_id = d.id and r2.status <> 'planned')), '[]'::jsonb);
end $$;

grant execute on function app.fn_add_round(uuid, jsonb), app.fn_update_round(uuid, jsonb), app.fn_open_round(uuid), app.fn_record_attendance(uuid, jsonb),
  app.fn_record_round_results(uuid, jsonb), app.fn_complete_round(uuid), app.fn_finalize_selection(uuid, uuid[]), app.fn_drive_rounds(uuid), app.fn_student_drive_rounds() to authenticated;
