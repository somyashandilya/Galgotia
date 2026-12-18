-- Defence in depth for databases created from earlier migration sets or with different
-- default privileges (for example a hosted Supabase project). Idempotent and only narrows:
-- no object is dropped or altered. Whatever signed-in users can execute today is kept as an
-- explicit grant; PUBLIC and anon lose execute on every function in schema app.
do $$
declare f record;
begin
  for f in select p.oid, p.oid::regprocedure as sig from pg_proc p
           join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'app' loop
    if has_function_privilege('authenticated', f.oid, 'execute') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    execute format('revoke execute on function %s from public', f.sig);
    execute format('revoke execute on function %s from anon', f.sig);
  end loop;
end $$;
