-- Display names of staff are shown on approval trails and activity feeds regardless of which team
-- the viewer belongs to. Only the name is returned, never other columns.
create function app.user_name(p_id uuid) returns text language sql stable security definer set search_path = '' as $$
  select u.full_name from app.app_users u where u.id = p_id and (app.current_user_id() is not null or app.current_student_id() is not null)
$$;
grant execute on function app.user_name(uuid) to authenticated;

create function app.fn_audit_export_event() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_perm('manageUsers');
  perform app._audit('audit.export', 'audit', null, 'CSV export');
end $$;
grant execute on function app.fn_audit_export_event() to authenticated;
