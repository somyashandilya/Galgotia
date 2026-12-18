#!/usr/bin/env bash
# Read-only security verification for any target database (local or hosted).
# Requires DATABASE_URL in the environment. Changes nothing, drops nothing.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At <<'SQL'
do $$
declare n int; r text;
begin
  -- 1. every app table has RLS enabled
  select string_agg(c.relname, ',') into r from pg_class c join pg_namespace s on s.oid=c.relnamespace
   where s.nspname='app' and c.relkind='r' and not c.relrowsecurity;
  if r is not null then raise exception 'RLS disabled on: %', r; end if;

  -- 2. no write privileges for authenticated/anon on app tables
  select count(*) into n from information_schema.role_table_grants
   where table_schema='app' and grantee in ('anon','authenticated','public')
     and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE');
  if n > 0 then raise exception '% direct write grants on app tables', n; end if;

  -- 3. anon has no table/function access in app
  select count(*) into n from information_schema.role_table_grants
   where table_schema='app' and grantee in ('anon','public');
  if n > 0 then raise exception 'anon/public has table grants in app'; end if;
  select count(*) into n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
   where s.nspname='app' and has_function_privilege('anon', p.oid, 'execute');
  if n > 0 then raise exception '% app functions executable by anon', n; end if;

  -- 4. SECURITY DEFINER functions pin search_path
  select string_agg(p.proname, ',') into r from pg_proc p join pg_namespace s on s.oid=p.pronamespace
   where s.nspname='app' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%');
  if r is not null then raise exception 'SECURITY DEFINER without search_path: %', r; end if;

  -- 5. worker/outbox functions are not callable by authenticated
  select count(*) into n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
   where s.nspname='app' and p.proname in ('fn_claim_outbox','fn_outbox_result','fn_send_deadline_reminders')
     and has_function_privilege('authenticated', p.oid, 'execute');
  if n > 0 then raise exception 'worker functions executable by authenticated'; end if;
  raise notice 'verify-db: all checks passed';
end $$;
SQL
