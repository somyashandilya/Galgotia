-- Indexes for foreign keys that are used in joins, filters, row-level-security predicates and cascades.
-- Additive and idempotent: nothing is dropped or changed. Audit-actor columns (created_by, recorded_by, actor_id and similar)
-- are deliberately not indexed: they are written once, never filtered on, and users are deactivated rather than deleted.
create index if not exists app_users_team_idx                    on app.app_users (team_id);
create index if not exists stage_history_application_idx         on app.application_stage_history (application_id, at);
create index if not exists engagement_notes_engagement_idx       on app.engagement_notes (engagement_id);
create index if not exists engagement_outcomes_engagement_idx    on app.engagement_outcomes (engagement_id);
create index if not exists engagements_department_idx            on app.engagements (department_id);
create index if not exists opportunities_company_idx             on app.opportunities (company_id);
create index if not exists opportunities_department_idx          on app.opportunities (department_id);
create index if not exists opportunity_reviews_opportunity_idx   on app.opportunity_reviews (opportunity_id);
create index if not exists opportunity_courses_course_idx        on app.opportunity_courses (course_id);
create index if not exists opportunity_departments_dept_idx      on app.opportunity_departments (department_id);
create index if not exists students_department_idx               on app.students (department_id);
create index if not exists students_course_idx                   on app.students (course_id);
create index if not exists outbox_notification_idx               on app.notification_outbox (notification_id);
