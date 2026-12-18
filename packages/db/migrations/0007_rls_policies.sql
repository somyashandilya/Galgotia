-- Every table in schema app has RLS enabled. The migration owner (used by SECURITY DEFINER workflow
-- functions) bypasses RLS by design; the API and clients always run as `authenticated`.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;

revoke all on schema app from public, anon;
revoke all on all tables in schema app from public, anon, authenticated;
grant usage on schema app to authenticated;

-- Staff-only predicate
create function app.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select app.current_user_id() is not null
$$;

-- Reference data
create policy ref_departments on app.departments for select to authenticated using (true);
create policy ref_courses on app.courses for select to authenticated using (true);
create policy ref_teams on app.teams for select to authenticated using (app.is_staff());
create policy ref_settings on app.system_settings for select to authenticated using (true);
create policy ref_announcements on app.announcements for select to authenticated using (true);
create policy ref_catalog on app.permission_catalog for select to authenticated using (app.is_staff());
create policy ref_role_perms on app.role_permissions for select to authenticated using (app.is_leadership());

-- Users
create policy users_select on app.app_users for select to authenticated using (
  app.is_staff() and (
    id = app.current_user_id() or app.is_leadership()
    or (team_id is not null and team_id = app.current_team_id())
    or role = 'manager'));

-- Companies: published, or reachable through an engagement the caller can see
create policy companies_select on app.companies for select to authenticated using (
  app.is_staff() and (visibility = 'published' or app.is_leadership()
    or exists (select 1 from app.engagements e where e.company_id = companies.id)));

-- Engagements and children
create policy eng_select on app.engagements for select to authenticated using (
  app.is_staff() and app.in_scope(owner_id, team_id));

do $$ declare t text; begin
  foreach t in array array['engagement_contacts','engagement_activities','engagement_notes','engagement_outcomes',
                           'engagement_confirmations','engagement_approvals'] loop
    execute format('create policy %I on app.%I for select to authenticated using (
      exists (select 1 from app.engagements e where e.id = %I.engagement_id))', t || '_select', t, t);
  end loop;
end $$;

-- Opportunities and children (staff only; students go through functions)
create policy opp_select on app.opportunities for select to authenticated using (
  app.is_staff() and exists (select 1 from app.engagements e where e.id = opportunities.engagement_id));
do $$ declare t text; begin
  foreach t in array array['opportunity_criteria','opportunity_departments','opportunity_courses',
                           'opportunity_required_documents','opportunity_reviews','drives'] loop
    execute format('create policy %I on app.%I for select to authenticated using (
      app.is_staff() and exists (select 1 from app.opportunities o where o.id = %I.opportunity_id))', t || '_select', t, t);
  end loop;
end $$;
create policy drive_items_select on app.drive_schedule_items for select to authenticated using (
  app.is_staff() and exists (select 1 from app.drives d where d.id = drive_schedule_items.drive_id));

-- Applications and students
create policy apps_select on app.applications for select to authenticated using (
  student_id = app.current_student_id()
  or (app.is_staff() and exists (select 1 from app.opportunities o where o.id = applications.opportunity_id)));
create policy app_history_select on app.application_stage_history for select to authenticated using (
  exists (select 1 from app.applications a where a.id = application_stage_history.application_id));
create policy students_select on app.students for select to authenticated using (
  id = app.current_student_id()
  or (app.is_staff() and (app.is_leadership() or exists (select 1 from app.applications a where a.student_id = students.id))));
create policy student_skills_select on app.student_skills for select to authenticated using (
  exists (select 1 from app.students s where s.id = student_skills.student_id));
create policy student_docs_select on app.student_documents for select to authenticated using (
  exists (select 1 from app.students s where s.id = student_documents.student_id));

-- Own inbox, audit
create policy notif_select on app.notifications for select to authenticated using (
  recipient_user_id = app.current_user_id() or recipient_student_id = app.current_student_id());
create policy audit_select on app.audit_events for select to authenticated using (
  app.has_permission('viewManagement') or app.has_permission('manageUsers'));

-- Read grants. No INSERT, UPDATE or DELETE is granted anywhere: writes are functions only.
grant select on app.departments, app.courses, app.teams, app.system_settings, app.announcements,
  app.permission_catalog, app.role_permissions, app.app_users, app.companies, app.engagements,
  app.engagement_contacts, app.engagement_activities, app.engagement_notes, app.engagement_outcomes,
  app.engagement_confirmations, app.engagement_approvals, app.opportunities, app.opportunity_criteria,
  app.opportunity_departments, app.opportunity_courses, app.opportunity_required_documents,
  app.opportunity_reviews, app.drives, app.drive_schedule_items, app.applications,
  app.application_stage_history, app.students, app.student_skills, app.student_documents,
  app.notifications, app.audit_events to authenticated;
grant usage on all sequences in schema app to authenticated;  -- not needed for writes; safe because no insert grants exist
