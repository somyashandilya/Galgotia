-- Appendix B: "Assigned, moved or made Team Lead" notices to the affected user.
-- A trigger covers every path (add user, edit role or team, move coordinator, set Team Lead) without copying their bodies.
-- Only changes made by a signed-in staff user notify, so seeds, migrations and service jobs stay silent, and nobody is told about their own edit.
create function app._role_label(p_role app.user_role) returns text language sql immutable as $$
  select case p_role when 'coordinator' then 'Coordinator' when 'teamlead' then 'Team Lead' when 'manager' then 'Placement Manager' else 'Super Admin' end $$;

create function app._notify_user_assignment() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := app.current_user_id(); v_team text; v_msg text; v_old_team text;
begin
  if v_actor is null or new.id = v_actor or new.status <> 'active' then return new; end if;
  select name into v_team from app.teams where id = new.team_id;
  if tg_op = 'INSERT' then
    v_msg := 'Welcome to Galgotias Placement. Your role is ' || app._role_label(new.role) || coalesce(', ' || v_team, '') || '.';
    perform app._notify_user(new.id, 'user.assigned', v_msg, 'user', new.id);
  elsif new.role is distinct from old.role or new.team_id is distinct from old.team_id then
    select name into v_old_team from app.teams where id = old.team_id;
    v_msg := case
      when new.role is distinct from old.role then 'Your role is now ' || app._role_label(new.role) || coalesce(', ' || v_team, '') || '.'
      when new.team_id is null then 'You are no longer assigned to a team.'
      when new.role = 'teamlead' and exists (select 1 from app.teams t where t.id = new.team_id and t.lead_user_id = new.id) then 'You are now the Team Lead of ' || v_team || '.'
      else 'You were moved to ' || v_team || coalesce(' from ' || v_old_team, '') || '.' end;
    perform app._notify_user(new.id, case when new.role is distinct from old.role then 'user.role_changed' else 'user.team_changed' end, v_msg, 'user', new.id);
  end if;
  return new;
end $$;

create trigger trg_user_assignment_notice after insert or update of role, team_id on app.app_users
  for each row execute function app._notify_user_assignment();
