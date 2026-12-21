import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { errOf, resetDb, pool, staff, student, as, fn, codeOf, asService, SOMYA, MANAGER, TL1, TL2, COORD } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

// OPP-101 (owned by Coordinator A, Team 1) has three active applications in the seed.
const S: Record<string, any> = {};
const q = async (sql: string, p: unknown[] = []) => (await asService(pool, (c) => c.query(sql, p))).rows;

describe('placement drive rounds', () => {
  it('only the owner, the Team Lead and the Super Admin may add rounds; the Manager, other teams and other coordinators may not', async () => {
    S.opp = (await q(`select id from app.opportunities where code = 'OPP-101'`))[0].id;
    const body = { name: 'Aptitude test', kind: 'aptitude', scheduledAt: '2027-01-10T04:30:00Z', venue: 'Auditorium' };
    expect(await codeOf(fn(await staff(MANAGER), 'fn_add_round', [S.opp, body]))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(COORD.B), 'fn_add_round', [S.opp, body]))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await staff(TL2), 'fn_add_round', [S.opp, body]))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await student('GU23TEC301'), 'fn_add_round', [S.opp, body]))).toBe('UNAUTHENTICATED');
    S.r1 = await fn(await staff(COORD.A), 'fn_add_round', [S.opp, body]);
    S.r2 = await fn(await staff(TL1), 'fn_add_round', [S.opp, { name: 'Technical interview', kind: 'technical' }]);
    S.r3 = await fn(await staff(SOMYA), 'fn_add_round', [S.opp, { name: 'HR interview', kind: 'hr' }]);
    expect([S.r1.seq, S.r2.seq, S.r3.seq]).toEqual([1, 2, 3]);
    expect(await codeOf(fn(await staff(COORD.A), 'fn_add_round', [S.opp, { name: '  ' }]))).toBe('VALIDATION_FAILED');
  });
  it('students see nothing until a round is opened', async () => {
    const s = await student('GU23TEC301');
    expect(await fn(s, 'fn_student_drive_rounds')).toEqual([]);
  });
  it('rounds must be opened in order; opening notifies exactly the applicants', async () => {
    const a = await staff(COORD.A);
    expect(await codeOf(fn(a, 'fn_open_round', [S.r2.id]))).toBe('INVALID_TRANSITION');
    const opened = await fn<any>(a, 'fn_open_round', [S.r1.id]);
    expect(opened.participants).toBe(3);
    expect(await codeOf(fn(a, 'fn_open_round', [S.r1.id]))).toBe('INVALID_TRANSITION');
    const n = await q(`select count(*)::int n from app.notifications where kind = 'student.round_scheduled'`);
    expect(n[0].n).toBe(3);
    const view = await fn<any[]>(await student('GU23TEC301'), 'fn_student_drive_rounds');
    expect(view).toHaveLength(1);
    expect(view[0].rounds.map((r: any) => r.name)).toEqual(['Aptitude test']);
    expect(JSON.stringify(view)).not.toMatch(/owner|engagement|team/i);
  });
  it('a student who did not apply sees no rounds', async () => {
    expect(await fn(await student('GU23MBA201'), 'fn_student_drive_rounds')).toEqual([]);
  });
  it('rescheduling an open round notifies participants', async () => {
    await fn(await staff(COORD.A), 'fn_update_round', [S.r1.id, { venue: 'Seminar Hall 2' }]);
    expect((await q(`select count(*)::int n from app.notifications where kind = 'student.round_rescheduled'`))[0].n).toBe(3);
  });
  it('the staff view lists participants only to staff in scope', async () => {
    const v = await fn<any>(await staff(COORD.A), 'fn_drive_rounds', [S.opp]);
    expect(v.rounds[0].participants).toHaveLength(3);
    expect(await codeOf(fn(await staff(TL2), 'fn_drive_rounds', [S.opp]))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await student('GU23TEC301'), 'fn_drive_rounds', [S.opp]))).toBe('UNAUTHENTICATED');
    S.apps = v.rounds[0].participants.map((p: any) => p.applicationId);
  });
  it('a pass needs attendance; closing needs every attendee to have a result; absentees fail automatically', async () => {
    const a = await staff(COORD.A); const [x, y, z] = S.apps;
    expect(await codeOf(fn(a, 'fn_record_round_results', [S.r1.id, JSON.stringify([{ applicationId: x, result: 'passed' }])]))).toBe('VALIDATION_FAILED');
    await fn(a, 'fn_record_attendance', [S.r1.id, JSON.stringify([{ applicationId: x, attended: true }, { applicationId: y, attended: true }, { applicationId: z, attended: false }])]);
    await fn(a, 'fn_record_round_results', [S.r1.id, JSON.stringify([{ applicationId: x, result: 'passed' }])]);
    const err: any = await errOf(fn(a, 'fn_complete_round', [S.r1.id]));
    expect(err.code).toBe('RESULTS_PENDING'); expect(err.detail.pending).toBe(1);
    await fn(a, 'fn_record_round_results', [S.r1.id, JSON.stringify([{ applicationId: y, result: 'failed' }])]);
    expect(await fn(a, 'fn_complete_round', [S.r1.id])).toEqual({ round: 1, passed: 1, failed: 2 });
    const st = await q(`select id, outcome from app.applications where id = any($1)`, [S.apps]);
    expect(st.filter((r) => r.outcome === 'rejected')).toHaveLength(2);
    expect((await q(`select count(*)::int n from app.notifications where kind = 'student.round_cleared'`))[0].n).toBe(1);
    expect(await codeOf(fn(a, 'fn_record_attendance', [S.r1.id, JSON.stringify([{ applicationId: x, attended: true }])]))).toBe('INVALID_TRANSITION');
    S.winner = x;
  });
  it('the next round starts with passers only', async () => {
    const a = await staff(COORD.A);
    expect((await fn<any>(a, 'fn_open_round', [S.r2.id])).participants).toBe(1);
    const v = await fn<any>(a, 'fn_drive_rounds', [S.opp]);
    expect(v.rounds[1].participants.map((p: any) => p.applicationId)).toEqual([S.winner]);
  });
  it('final selection needs every round complete and only accepts last-round passers', async () => {
    const a = await staff(COORD.A);
    expect(await codeOf(fn(a, 'fn_finalize_selection', [S.opp, [S.winner]]))).toBe('INVALID_TRANSITION');
    await fn(a, 'fn_record_attendance', [S.r2.id, JSON.stringify([{ applicationId: S.winner, attended: true }])]);
    await fn(a, 'fn_record_round_results', [S.r2.id, JSON.stringify([{ applicationId: S.winner, result: 'passed' }])]);
    await fn(a, 'fn_complete_round', [S.r2.id]);
    expect(await codeOf(fn(a, 'fn_finalize_selection', [S.opp, [S.winner]]))).toBe('INVALID_TRANSITION');   // round 3 not complete
    await fn(a, 'fn_open_round', [S.r3.id]);
    await fn(a, 'fn_record_attendance', [S.r3.id, JSON.stringify([{ applicationId: S.winner, attended: true }])]);
    await fn(a, 'fn_record_round_results', [S.r3.id, JSON.stringify([{ applicationId: S.winner, result: 'passed' }])]);
    await fn(a, 'fn_complete_round', [S.r3.id]);
    const other = S.apps.find((i: string) => i !== S.winner);
    expect(await codeOf(fn(a, 'fn_finalize_selection', [S.opp, [other]]))).toBe('VALIDATION_FAILED');
    expect(await codeOf(fn(await staff(MANAGER), 'fn_finalize_selection', [S.opp, [S.winner]]))).toBe('FORBIDDEN');
    expect(await fn(a, 'fn_finalize_selection', [S.opp, [S.winner]])).toEqual({ selected: 1, notSelected: 0 });
    const w = (await q(`select current_stage, outcome from app.applications where id = $1`, [S.winner]))[0];
    expect(w).toEqual({ current_stage: 5, outcome: 'active' });
    expect(await codeOf(fn(a, 'fn_finalize_selection', [S.opp, [S.winner]]))).toBe('INVALID_TRANSITION');
    expect(await codeOf(fn(a, 'fn_add_round', [S.opp, { name: 'Late round' }]))).toBe('INVALID_TRANSITION');
    expect((await q(`select count(*)::int n from app.notifications where body like 'Congratulations%'`))[0].n).toBeGreaterThanOrEqual(1);
  });
  it('every drive action is audited and no table is writable directly', async () => {
    const acts = (await q(`select distinct action from app.audit_events where action like 'drive.%'`)).map((r) => r.action);
    expect(acts).toEqual(expect.arrayContaining(['drive.round_add', 'drive.round_open', 'drive.attendance', 'drive.results', 'drive.round_complete', 'drive.finalize']));
    expect(await as(await staff(SOMYA), async (c) => { try { await c.query(`update app.drive_round_participants set result = 'passed'`); return 'wrote'; } catch { return 'denied'; } })).toBe('denied');
  });
});
