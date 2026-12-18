-- Functions run only by the background worker (owner connection). Not granted to anyone else.
-- PostgreSQL grants EXECUTE to PUBLIC on new functions unless the global default is removed.
alter default privileges revoke execute on functions from public;

-- One in-app reminder per eligible student who has not applied, N days before the deadline (setting deadline_reminder_days).
create function app.fn_send_deadline_reminders() returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0; v_days integer := coalesce((app.setting('deadline_reminder_days') #>> '{}')::integer, 3);
begin
  for r in
    select o.id as oid, o.title, (select name from app.companies where id = o.company_id) as company, o.deadline, s.id as sid
    from app.opportunities o cross join app.students s
    where o.status = 'published' and o.deadline = app.today_ist() + v_days and s.status = 'active'
      and not exists (select 1 from app.applications a where a.student_id = s.id and a.opportunity_id = o.id)
      and (app._eligibility(s.id, o.id) ->> 'eligible')::boolean
      and not exists (select 1 from app.notifications nt where nt.recipient_student_id = s.id and nt.kind = 'student.deadline_reminder' and nt.link_id = o.id)
  loop
    perform app._notify_student(r.sid, 'student.deadline_reminder',
      format('%s: applications for %s close on %s. You have not applied yet.', r.company, r.title, to_char(r.deadline, 'DD Mon YYYY')), 'opportunity', r.oid);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Claims a batch of pending Slack messages. skip locked lets several workers run safely.
create function app.fn_claim_outbox(p_limit integer default 20)
returns table (id uuid, attempts integer, slack_user_id text, body text, kind text) language plpgsql security definer set search_path = '' as $$
begin
  return query
    with c as (select o.id from app.notification_outbox o where o.status = 'pending' and o.channel = 'slack_dm' and o.next_attempt_at <= now()
               order by o.next_attempt_at, o.created_at limit p_limit for update skip locked),
    u as (update app.notification_outbox o set next_attempt_at = now() + interval '2 minutes' from c where o.id = c.id returning o.id, o.attempts, o.notification_id)
    select u.id, u.attempts, usr.slack_user_id, n.body, n.kind from u
      join app.notifications n on n.id = u.notification_id join app.app_users usr on usr.id = n.recipient_user_id;
end $$;

create function app.fn_outbox_result(p_id uuid, p_ok boolean, p_error text default null) returns void language plpgsql security definer set search_path = '' as $$
declare a integer;
begin
  if p_ok then update app.notification_outbox set status = 'sent', attempts = attempts + 1, last_error = null where id = p_id; return; end if;
  select attempts + 1 into a from app.notification_outbox where id = p_id;
  update app.notification_outbox set attempts = a, last_error = left(p_error, 300),
    status = case when a >= 5 then 'failed' else 'pending' end,
    next_attempt_at = now() + (power(2, a) || ' minutes')::interval where id = p_id;
end $$;

revoke all on function app.fn_send_deadline_reminders() from public, anon, authenticated;
revoke all on function app.fn_claim_outbox(integer) from public, anon, authenticated;
revoke all on function app.fn_outbox_result(uuid, boolean, text) from public, anon, authenticated;
