import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { resetDb, pool, staff, student, as, fn, codeOf, visibleLeads, SOMYA, MANAGER, TL1, TL2, COORD } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

describe('lead visibility by role (fixed hierarchy rule)', () => {
  it('Super Admin and Manager see all 11 leads', async () => {
    expect(await visibleLeads(await staff(SOMYA))).toHaveLength(11);
    expect(await visibleLeads(await staff(MANAGER))).toHaveLength(11);
  });
  it('Team Lead 1 sees only Team 1 leads, Team Lead 2 only Team 2 leads', async () => {
    const t1 = await visibleLeads(await staff(TL1)); const t2 = await visibleLeads(await staff(TL2));
    expect(t1).toEqual(['LD-1001', 'LD-1002', 'LD-1003', 'LD-1004', 'LD-1005', 'LD-1006']);
    expect(t2).toEqual(['LD-1007', 'LD-1008', 'LD-1009', 'LD-1010', 'LD-1011']);
  });
  it('coordinators see only their own leads', async () => {
    expect(await visibleLeads(await staff(COORD.A))).toEqual(['LD-1003', 'LD-1006']);
    expect(await visibleLeads(await staff(COORD.B))).toEqual(['LD-1001', 'LD-1004']);
    expect(await visibleLeads(await staff(COORD.C))).toEqual(['LD-1002', 'LD-1005']);
    expect(await visibleLeads(await staff(COORD.D))).toEqual(['LD-1008', 'LD-1009', 'LD-1010']);
    expect(await visibleLeads(await staff(COORD.E))).toEqual(['LD-1007', 'LD-1011']);
  });
  it('students see no engagement, opportunity row, company row or audit data', async () => {
    const s = await student('GU23TEC301');
    for (const t of ['engagements', 'engagement_contacts', 'engagement_notes', 'opportunities', 'companies', 'audit_events', 'app_users', 'engagement_activities']) {
      const n = await as(s, async (c) => Number((await c.query(`select count(*) from app.${t}`)).rows[0].count));
      expect(n, t).toBe(0);
    }
  });
  it('a student sees only their own student row and applications', async () => {
    const s = await student('GU23TEC301');
    const n = await as(s, async (c) => (await c.query('select university_id from app.students')).rows);
    expect(n).toEqual([{ university_id: 'GU23TEC301' }]);
    const a = await as(s, async (c) => (await c.query('select code from app.applications')).rows);
    expect(a).toEqual([{ code: 'APP-1' }]);
  });
  it('child rows follow the parent: Coordinator B cannot read Coordinator A notes or contacts', async () => {
    const b = await staff(COORD.B);
    const n = await as(b, async (c) => Number((await c.query(`select count(*) from app.engagement_notes n join app.engagements e on e.id=n.engagement_id where e.code='LD-1003'`)).rows[0].count));
    expect(n).toBe(0);
    const direct = await as(b, async (c) => Number((await c.query(`select count(*) from app.engagement_contacts`)).rows[0].count));
    expect(direct).toBe(2);   // only the contacts of LD-1001 and LD-1004
  });
});

describe('write path is functions only', () => {
  it('no role can insert, update or delete workflow tables directly', async () => {
    for (const who of [SOMYA, MANAGER, TL1, COORD.A]) {
      const p = await staff(who);
      for (const sql of [
        `update app.engagements set approval='approved'`,
        `delete from app.engagements`,
        `insert into app.companies(name,name_normalized) values ('x','x')`,
        `update app.role_permissions set allowed=true`,
        `update app.app_users set role='superadmin'`,
        `delete from app.audit_events`,
      ]) {
        const r = await codeOf(as(p, (c) => c.query(sql)));
        expect(r, `${who}: ${sql}`).toBe('FORBIDDEN');
      }
    }
  });
  it('anon has no access to anything in the app schema', async () => {
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query('set local role anon');
      await expect(c.query('select * from app.engagements')).rejects.toMatchObject({ code: '42501' });
      await c.query('rollback');
      await c.query('begin'); await c.query('set local role anon');
      await expect(c.query('select app.fn_report_summary()')).rejects.toMatchObject({ code: '42501' });
    } finally { await c.query('rollback'); c.release(); }
  });
  it('a request with forged claims for an inactive or unknown user sees nothing', async () => {
    const r = await as({ kind: 'staff', id: '00000000-0000-4000-8000-00000000dead' }, async (c) => Number((await c.query('select count(*) from app.engagements')).rows[0].count));
    expect(r).toBe(0);
    expect(await codeOf(fn({ kind: 'staff', id: '00000000-0000-4000-8000-00000000dead' }, 'fn_my_permissions'))).toBe('UNAUTHENTICATED');
  });
  it('a student principal cannot call staff functions and vice versa', async () => {
    const s = await student('GU23TEC301');
    expect(await codeOf(fn(s, 'fn_report_summary'))).toBe('OK'); // invoker function: RLS returns zero counts
    expect(await codeOf(fn(s, 'fn_my_permissions'))).toBe('UNAUTHENTICATED');
    expect(await codeOf(fn(await staff(COORD.A), 'fn_list_student_opportunities', [{}]))).toBe('UNAUTHENTICATED');
  });
  it('the audit log is append only', async () => {
    const c = await pool.connect();
    try { await expect(c.query('update app.audit_events set action = $1', ['x'])).rejects.toMatchObject({ message: 'AUDIT_IMMUTABLE' }); }
    finally { c.release(); }
  });
});
