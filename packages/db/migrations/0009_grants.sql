-- Functions: nobody by default, then an explicit allow list for the authenticated role.
-- (Internal helpers whose names start with an underscore are never granted.)
revoke all on all functions in schema app from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and (p.proname like 'fn\_%' or p.proname in
             ('current_user_id','current_student_id','current_role','current_team_id','has_permission','is_leadership',
              'is_staff','in_scope','claims','setting','today_ist','squash','normalize_company','touch_updated_at'))
  loop execute format('grant execute on function %s to authenticated', f.sig); end loop;
end $$;
-- policy helpers need the internal predicates too
grant execute on function app._notif_enabled(text) to authenticated;
