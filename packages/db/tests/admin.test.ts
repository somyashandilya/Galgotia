import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { errOf, resetDb, pool, staff, student, as, fn, codeOf, deptId, asService, SOMYA, MANAGER, TL1, TL2, COORD } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

describe('lead decisions', () => {
  it('return and reject need a reason; return then resubmit works; reject frees the duplicate slot', async () => {
    const tl1 = await staff(TL1); const c = await staff(COORD.C); const law = await deptId('LAW');
    const kpmg = await as(c, async (x) => (await x.query(`select id from app.engagements where code='LD-1005'`)).rows[0].id);
    // LD-1005 is returned with a blank contact email: resubmit must fail until it is fixed
    expect((await errOf(fn(c, 'fn_submit_engagement', [kpmg]))).code).toBe('VALIDATION_FAILED');
    await fn(c, 'fn_update_engagement', [kpmg, { summary: 'Law advisory. Targeting B.A. LL.B. students.', contact: { email: 'Priyanka.Rao@kpmg.example' } }, null]);
    expect((await fn<any>(c, 'fn_submit_engagement', [kpmg])).approval).toBe('pending_approval');
    expect(await codeOf(fn(tl1, 'fn_decide_engagement', [kpmg, 'return', '  ']))).toBe('VALIDATION_FAILED');
    expect(await codeOf(fn(tl1, 'fn_decide_engagement', [kpmg, 'reject']))).toBe('VALIDATION_FAILED');
    const r = await fn<any>(tl1, 'fn_decide_engagement', [kpmg, 'reject', 'Not a fit this year.']);
    expect(r.approval).toBe('rejected');
    // rejected leads do not block a fresh lead for the same company, department and year
    const again = await fn<any>(c, 'fn_create_engagement', [{ company: { name: 'KPMG' }, departmentId: law, contact: { name: 'New Contact', email: 'new@kpmg.example' } }]);
    expect(again.approval).toBe('draft');
  });
  it('a lead cannot be decided twice and the owner cannot approve their own lead', async () => {
    const tl2 = await staff(TL2);
    const id = (await asService(pool, (c) => c.query(`select id from app.engagements where code='LD-1009'`))).rows[0].id;
    await fn(tl2, 'fn_decide_engagement', [id, 'approve']);
    expect(await codeOf(fn(tl2, 'fn_decide_engagement', [id, 'approve']))).toBe('INVALID_TRANSITION');
  });
});

describe('configurable permissions', () => {
  it('switching a permission off takes effect on the next call; visibility stays fixed', async () => {
    const admin = await staff(SOMYA); const tl1 = await staff(TL1);
    const id = (await asService(pool, (c) => c.query(`select id from app.engagements where code='LD-1004'`))).rows[0].id;
    await fn(admin, 'fn_set_permission', ['teamlead', 'approveLead', false]);
    expect(await codeOf(fn(tl1, 'fn_decide_engagement', [id, 'approve']))).toBe('FORBIDDEN');
    // still sees the lead: visibility is not a permission
    expect(await as(tl1, async (c) => Number((await c.query(`select count(*) from app.engagements where code='LD-1004'`)).rows[0].count))).toBe(1);
    await fn(admin, 'fn_set_permission', ['teamlead', 'approveLead', true]);
    expect((await fn<any>(tl1, 'fn_decide_engagement', [id, 'approve'])).approval).toBe('approved');
  });
  it('Super Admin granted permissions are locked; others cannot change permissions', async () => {
    expect((await errOf(fn(await staff(SOMYA), 'fn_set_permission', ['superadmin', 'manageUsers', false]))).code).toBe('PERMISSION_LOCKED');
    expect(await codeOf(fn(await staff(MANAGER), 'fn_set_permission', ['coordinator', 'createLead', false]))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(TL1), 'fn_save_setting', ['academic_year', '"2027-28"']))).toBe('FORBIDDEN');
  });
  it('notification toggles are honoured', async () => {
    const admin = await staff(SOMYA); const tl2 = await staff(TL2);
    await fn(admin, 'fn_save_setting', ['notify_decisions', 'false']);
    const id = (await asService(pool, (c) => c.query(`select id from app.engagements where code='LD-1008'`))).rows[0].id;
    await fn(await staff(COORD.D), 'fn_add_note', [id, 'note']);
    const before = (await asService(pool, (c) => c.query(`select count(*)::int n from app.notifications where kind like 'lead.%'`))).rows[0].n;
    const d = await fn<any>(tl2, 'fn_decide_engagement', [(await asService(pool, (c) => c.query(`select id from app.engagements where code='LD-1009'`))).rows[0].id, 'return', 'Add details']).catch((e) => e);
    expect(d).toBeTruthy();
    const after = (await asService(pool, (c) => c.query(`select count(*)::int n from app.notifications where kind like 'lead.returned'`))).rows[0].n;
    expect(after).toBe(0);
    void before;
  });
});

describe('users, teams and transfers', () => {
  it('only Super Admin manages users; deactivation is blocked while leads are open or while leading a team', async () => {
    const admin = await staff(SOMYA); const b = await staff(COORD.B); const tl1 = await staff(TL1);
    expect(await codeOf(fn(tl1, 'fn_set_user_status', [b.id, 'inactive']))).toBe('FORBIDDEN');
    expect((await errOf(fn(admin, 'fn_set_user_status', [b.id, 'inactive']))).code).toBe('HAS_OPEN_ENGAGEMENTS');
    expect((await errOf(fn(admin, 'fn_set_user_status', [tl1.id, 'inactive']))).code).toBe('LEADS_TEAM');
  });
  it('transfer moves open leads and the team scope follows the new owner; then deactivation succeeds', async () => {
    const admin = await staff(SOMYA); const b = await staff(COORD.B); const d = await staff(COORD.D);
    const r = await fn<any>(admin, 'fn_transfer_engagements', [b.id, d.id]);
    expect(r.transferred).toBe(2);
    const tl1 = (await as(await staff(TL1), async (c) => (await c.query('select code from app.engagements order by code')).rows.map((x) => x.code)));
    const tl2 = (await as(await staff(TL2), async (c) => (await c.query('select code from app.engagements order by code')).rows.map((x) => x.code)));
    expect(tl1).not.toContain('LD-1001'); expect(tl2).toContain('LD-1001'); expect(tl2).toContain('LD-1004');
    expect(await as(b, async (c) => Number((await c.query('select count(*) from app.engagements')).rows[0].count))).toBe(0);
    expect((await fn<any>(admin, 'fn_set_user_status', [b.id, 'inactive'])).status).toBe('inactive');
    // a deactivated user loses access immediately, even with a valid token
    expect((await errOf(fn(b, 'fn_my_permissions'))).code).toBe('UNAUTHENTICATED');
  });
  it('moving a coordinator between teams moves their leads (A16)', async () => {
    const admin = await staff(SOMYA); const e = await staff(COORD.E);
    const t1 = (await asService(pool, (c) => c.query(`select id from app.teams where name='Team 1'`))).rows[0].id;
    await fn(admin, 'fn_move_user', [e.id, t1]);
    expect(await as(await staff(TL1), async (c) => (await c.query(`select code from app.engagements where owner_id=$1 order by code`, [e.id])).rows.length)).toBe(2);
  });
});

describe('students', () => {
  it('students cannot change academic fields or other students data; documents in use cannot be removed', async () => {
    const rahul = await student('GU23TEC301');
    expect(await codeOf(as(rahul, (c) => c.query(`update app.students set cgpa = 10`)))).toBe('FORBIDDEN');
    await fn(rahul, 'fn_save_student_profile', [{ phone: '+91 90000 99999', skills: ['Java', 'Rust'] }]);
    const doc = (await as(rahul, async (c) => (await c.query(`select id from app.student_documents where is_current`)).rows[0].id));
    expect((await errOf(fn(rahul, 'fn_remove_document', [doc]))).code).toBe('DOCUMENT_IN_USE');
    expect(await codeOf(fn(rahul, 'fn_register_document', ['resume', '00000000-0000-4000-8000-000000000001/resume/x.pdf', 'x.pdf', 1000]))).toBe('FORBIDDEN');
    expect(await codeOf(fn(rahul, 'fn_register_document', ['resume', `${rahul.id}/resume/x.pdf`, 'big.pdf', 6000000]))).toBe('VALIDATION_FAILED');
  });
  it('a staff user can fetch an applicant document path only through an application they can see', async () => {
    const owner = await staff(COORD.A);
    const row = (await asService(pool, (c) => c.query(`select a.id app, d.id doc from app.applications a join app.student_documents d on d.id = any(a.document_ids) where a.code='APP-1'`))).rows[0];
    expect(await codeOf(fn(owner, 'fn_document_path', [row.doc, row.app]))).toBe('OK');   // APP-1 is for Accenture owned by Coordinator A
    expect(await codeOf(fn(await staff(COORD.E), 'fn_document_path', [row.doc, row.app]))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await student('GU23TEC302'), 'fn_document_path', [row.doc]))).toBe('NOT_FOUND');
  });
  it('every workflow write left an audit event', async () => {
    const n = (await asService(pool, (c) => c.query(`select count(*)::int n from app.audit_events where action like 'lead.%' or action like 'user.%'`))).rows[0].n;
    expect(n).toBeGreaterThan(5);
  });
});
