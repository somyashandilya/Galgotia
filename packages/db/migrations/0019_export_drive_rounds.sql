-- Adds the drive-rounds export kind. Same checks as before; create or replace keeps the existing grants.
create or replace function app.fn_record_export(p_kind text, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app._require_staff();
  if p_kind not in ('leads', 'applicants', 'students', 'reports', 'drive-rounds') then perform app.err('VALIDATION_FAILED', jsonb_build_object('field', 'kind')); end if;
  if p_kind = 'students' and not (app.has_permission('viewManagement') or app.has_permission('manageUsers')) then perform app.err('FORBIDDEN', jsonb_build_object('permission', 'viewManagement')); end if;
  perform app._audit('export.' || p_kind, 'export', null, 'CSV export of ' || p_kind, jsonb_build_object('rows', greatest(coalesce(p_rows, 0), 0)));
end $$;
