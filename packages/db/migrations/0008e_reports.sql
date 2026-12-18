-- Invoker functions: they run as the caller, so RLS decides which rows are counted.
create function app.fn_report_summary() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'leads', (select count(*) from app.engagements),
    'awaitingApproval', (select count(*) from app.engagements where approval = 'pending_approval'),
    'approved', (select count(*) from app.engagements where approval = 'approved'),
    'confirmed', (select count(*) from app.engagements where status = 'participation_confirmed'),
    'conversionRequests', (select count(*) from app.engagements where conversion = 'requested'),
    'converted', (select count(*) from app.engagements where conversion = 'converted'),
    'opportunitiesInReview', (select count(*) from app.opportunities where status = 'pending_review'),
    'published', (select count(*) from app.opportunities where status = 'published'),
    'applications', (select count(*) from app.applications),
    'selected', (select count(*) from app.applications where current_stage = 5 and outcome = 'active'))
$$;

create function app.fn_report_department_progress() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(x) order by x.department), '[]'::jsonb) from (
    select d.name as department,
      (select count(*) from app.engagements e where e.department_id = d.id) as leads,
      (select count(*) from app.engagements e where e.department_id = d.id and e.approval = 'pending_approval') as "awaitingApproval",
      (select count(*) from app.engagements e where e.department_id = d.id and e.approval = 'approved' and e.status not in ('closed','converted')) as active,
      (select count(*) from app.engagements e where e.department_id = d.id and e.status = 'participation_confirmed') as confirmed,
      (select count(*) from app.engagements e where e.department_id = d.id and e.conversion = 'converted') as converted,
      (select count(*) from app.opportunities o where o.department_id = d.id and o.status = 'pending_review') as "inReview",
      (select count(*) from app.opportunities o where o.department_id = d.id and o.status = 'published') as published,
      (select count(*) from app.applications a join app.opportunities o on o.id = a.opportunity_id where o.department_id = d.id) as applications,
      (select count(*) from app.applications a join app.opportunities o on o.id = a.opportunity_id where o.department_id = d.id and a.current_stage = 5 and a.outcome = 'active') as selected
    from app.departments d where d.active) x
$$;

create function app.fn_report_team_comparison() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(x) order by x.team), '[]'::jsonb) from (
    select t.name as team,
      (select count(*) from app.engagements e where e.team_id = t.id) as leads,
      (select count(*) from app.engagements e where e.team_id = t.id and e.approval = 'approved') as approved,
      (select count(*) from app.engagements e where e.team_id = t.id and e.conversion = 'converted') as converted,
      (select count(*) from app.opportunities o join app.engagements e on e.id = o.engagement_id where e.team_id = t.id and o.status = 'published') as published,
      (select count(*) from app.applications a join app.opportunities o on o.id = a.opportunity_id join app.engagements e on e.id = o.engagement_id where e.team_id = t.id) as applications
    from app.teams t where t.active) x
$$;
