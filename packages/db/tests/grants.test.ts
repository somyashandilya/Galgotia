import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { pool, asService, resetDb } from './helpers';

beforeAll(() => { resetDb(); });
afterAll(async () => { await pool.end(); });

const ALLOWED_HELPERS = ['current_user_id', 'current_student_id', 'current_role', 'current_team_id', 'has_permission', 'is_leadership', 'is_staff', 'in_scope', 'claims', 'setting', 'today_ist', 'squash',
  'normalize_company', 'touch_updated_at', 'user_name', '_notif_enabled'];

describe('function grants', () => {
  it('signed-in roles can execute only the public workflow functions and listed read helpers', async () => {
    const rows = (await asService(pool, (c) => c.query(`
      select p.proname, pg_get_function_result(p.oid) as result,
             has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('public', p.oid, 'execute') as pub
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'`))).rows;
    const bad = rows.filter((r) => r.result !== 'trigger' && (r.anon || r.pub || (r.auth && !(r.proname.startsWith('fn_') || ALLOWED_HELPERS.includes(r.proname)))));
    expect(bad.map((r) => r.proname)).toEqual([]);
    const worker = rows.filter((r) => ['fn_send_deadline_reminders', 'fn_claim_outbox', 'fn_outbox_result'].includes(r.proname));
    expect(worker.length).toBe(3); expect(worker.every((r) => !r.auth && !r.anon && !r.pub)).toBe(true);
  });
  it('signed-in roles have no write privilege on any table and no access to anon', async () => {
    const w = (await asService(pool, (c) => c.query(`select table_name, privilege_type from information_schema.role_table_grants where table_schema = 'app' and grantee in ('authenticated','anon','public') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')`))).rows;
    expect(w).toEqual([]);
    const a = (await asService(pool, (c) => c.query(`select table_name from information_schema.role_table_grants where table_schema = 'app' and grantee in ('anon','public')`))).rows;
    expect(a).toEqual([]);
  });
});
