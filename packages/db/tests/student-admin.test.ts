import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { resetDb, pool, staff, student, fn, codeOf, asService, SOMYA, MANAGER, TL1, COORD } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());
const q = async (sql: string, p: unknown[] = []) => (await asService(pool, (c) => c.query(sql, p))).rows;
const S: Record<string, any> = {};

describe('student administration', () => {
  it('the Super Admin and the Manager can read the directory; coordinators, Team Leads and students cannot', async () => {
    const all = await fn(await staff(SOMYA), 'fn_admin_students'); expect(all.items).toHaveLength(14);
    expect((await fn(await staff(MANAGER), 'fn_admin_students')).items).toHaveLength(14);
    for (const who of [COORD.A, TL1]) expect(await codeOf(fn(await staff(who), 'fn_admin_students'))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await student('GU23LAW101'), 'fn_admin_students'))).toBe('UNAUTHENTICATED');
  });
  it('filters by text, department, graduation year and status', async () => {
    const a = await staff(SOMYA);
    expect((await fn(a, 'fn_admin_students', [{ q: 'ananya' }])).items.map((s: any) => s.universityId)).toEqual(['GU23LAW101']);
    expect((await fn(a, 'fn_admin_students', [{ q: 'gu23law' }])).items).toHaveLength(4);
    const tec = (await q(`select id from app.departments where code = 'TEC'`))[0].id;
    expect((await fn(a, 'fn_admin_students', [{ departmentId: tec, graduationYear: 2028 }])).items.map((s: any) => s.fullName)).toEqual(['Pooja Yadav']);
    expect((await fn(a, 'fn_admin_students', [{ status: 'inactive' }])).items).toEqual([]);
    expect(await codeOf(fn(a, 'fn_admin_students', [{ status: 'banana' }]))).toBe('VALIDATION_FAILED');
  });
  it('a student record shows the academic data, document types, applications and no storage paths', async () => {
    S.id = (await q(`select id from app.students where university_id = 'GU23LAW101'`))[0].id;
    const r = await fn(await staff(MANAGER), 'fn_admin_student', [S.id]);
    expect(r).toMatchObject({ universityId: 'GU23LAW101', fullName: 'Ananya Verma', status: 'active' });
    expect(Number(r.cgpa)).toBeCloseTo(8.1); expect(Array.isArray(r.applications)).toBe(true);
    expect(r.documents[0]).toEqual({ docType: 'resume', fileName: 'Ananya_Verma_Resume.pdf', uploadedAt: expect.any(String) });
    expect(JSON.stringify(r)).not.toMatch(/storage|path|bucket/i);
    expect(await codeOf(fn(await staff(SOMYA), 'fn_admin_student', ['00000000-0000-4000-8000-000000000000']))).toBe('NOT_FOUND');
  });
  it('only the Super Admin changes status; it is audited; the change is idempotent; nothing is deleted', async () => {
    expect(await codeOf(fn(await staff(MANAGER), 'fn_set_student_status', [S.id, 'inactive']))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(TL1), 'fn_set_student_status', [S.id, 'inactive']))).toBe('FORBIDDEN');
    const before = Number((await q(`select count(*)::int n from app.applications`))[0].n);
    expect(await fn(await staff(SOMYA), 'fn_set_student_status', [S.id, 'inactive'])).toMatchObject({ status: 'inactive' });
    expect(await fn(await staff(SOMYA), 'fn_set_student_status', [S.id, 'inactive'])).toMatchObject({ status: 'inactive' });
    expect((await q(`select count(*)::int n from app.audit_events where action = 'student.deactivated' and target_id = $1`, [S.id]))[0].n).toBe(1);
    expect(Number((await q(`select count(*)::int n from app.applications`))[0].n)).toBe(before);
    expect((await fn(await staff(SOMYA), 'fn_admin_students', [{ status: 'inactive' }])).items).toHaveLength(1);
    await fn(await staff(SOMYA), 'fn_set_student_status', [S.id, 'active']);
    expect((await q(`select count(*)::int n from app.audit_events where action = 'student.activated' and target_id = $1`, [S.id]))[0].n).toBe(1);
  });
});

describe('export audit and import counting', () => {
  it('records who exported what and how many rows; unknown kinds and student exports by coordinators are refused', async () => {
    await fn(await staff(COORD.A), 'fn_record_export', ['leads', 3]);
    await fn(await staff(MANAGER), 'fn_record_export', ['students', 14]);
    expect(await codeOf(fn(await staff(COORD.A), 'fn_record_export', ['students', 1]))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(COORD.A), 'fn_record_export', ['everything', 1]))).toBe('VALIDATION_FAILED');
    expect(await codeOf(fn(await student('GU23LAW101'), 'fn_record_export', ['leads', 1]))).toBe('UNAUTHENTICATED');
    const rows = await q(`select action, actor_role, detail from app.audit_events where action like 'export.%' order by id`);
    expect(rows.map((r) => `${r.action}:${r.actor_role}:${r.detail.rows}`)).toEqual(['export.leads:coordinator:3', 'export.students:manager:14']);
  });
  it('importing an existing student again is skipped, not counted as imported', async () => {
    const row = { universityId: 'GU23TEST1', fullName: 'Test Student', email: 'test.student@placement-test.example', department: 'LAW', course: (await q(`select c.name from app.courses c join app.departments d on d.id = c.department_id where d.code = 'LAW' limit 1`))[0].name, graduationYear: 2027, cgpa: 7.5, class10: 80, class12: 80 };
    const a = await staff(SOMYA);
    expect(await fn(a, 'fn_import_students', [JSON.stringify([row])])).toMatchObject({ imported: 1, skipped: 0, errors: [] });
    expect(await fn(a, 'fn_import_students', [JSON.stringify([row, { ...row, department: 'XX', universityId: 'GU23TEST2' }])])).toMatchObject({ imported: 0, skipped: 1, errors: [{ row: 2 }] });
  });
});
