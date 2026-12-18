-- engagements.team_id follows the owner's team
create function app.eng_set_team() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.team_id := (select team_id from app.app_users where id = new.owner_id);
  return new;
end $$;
create trigger trg_eng_team before insert or update of owner_id on app.engagements
  for each row execute function app.eng_set_team();

-- When a user moves team, their engagements move with them (A16)
create function app.user_team_sync() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.team_id is distinct from old.team_id then
    update app.engagements set team_id = new.team_id where owner_id = new.id;
  end if;
  return new;
end $$;
create trigger trg_user_team after update of team_id on app.app_users
  for each row execute function app.user_team_sync();

-- A team lead must have role teamlead and belong to the team
create function app.team_lead_check() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lead_user_id is not null and not exists (
      select 1 from app.app_users u where u.id = new.lead_user_id and u.role = 'teamlead' and u.team_id = new.id) then
    raise exception 'TEAM_LEAD_INVALID' using errcode = 'P0001';
  end if;
  return new;
end $$;
create constraint trigger trg_team_lead after insert or update of lead_user_id on app.teams
  deferrable initially deferred for each row execute function app.team_lead_check();

-- Super Admin permissions that are granted stay granted
create function app.locked_permission() returns trigger language plpgsql as $$
begin
  if old.role = 'superadmin' and old.allowed and not new.allowed then
    raise exception 'PERMISSION_LOCKED' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_locked_perm before update on app.role_permissions
  for each row execute function app.locked_permission();

-- Audit log is append only
create function app.audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'AUDIT_IMMUTABLE' using errcode = 'P0001'; end $$;
create trigger trg_audit_no_update before update or delete on app.audit_events
  for each row execute function app.audit_immutable();
create trigger trg_audit_no_truncate before truncate on app.audit_events
  for each statement execute function app.audit_immutable();

-- updated_at
do $$ declare t text; begin
  foreach t in array array['teams','app_users','companies','engagements','opportunities','students','drives'] loop
    execute format('create trigger trg_touch before update on app.%I for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;
