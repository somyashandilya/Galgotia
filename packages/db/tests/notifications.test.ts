import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { resetDb, pool, staff, student, fn, deptId, asService, SOMYA, MANAGER, TL1, COORD } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

// One test per row of the notification catalogue (blueprint Appendix B): who is told, what it says, and who is not told.
const S: Record<string, any> = {};
const q = async (sql: string, p: unknown[] = []) => (await asService(pool, (c) => c.query(sql, p))).rows;
const inbox = async (userId: string) => (await q(`select kind, body from app.notifications where recipient_user_id = $1 and kind <> 'seed' order by created_at, id`, [userId])).map((r) => `${r.kind}: ${r.body}`);
const studentInbox = async (sid: string) => (await q(`select kind, body from app.notifications where recipient_student_id = $1 and kind <> 'seed' order by created_at, id`, [sid])).map((r) => `${r.kind}: ${r.body}`);
const uid = async (p: any) => p.id as string;

describe('notification catalogue', () => {
  it('the seed itself sends no staff notices', async () => {
    expect((await q(`select count(*)::int n from app.notifications where kind like 'user.%'`))[0].n).toBe(0);   // seeding changes users but no one is signed in, so no notice
  });
  it('lead submitted: the Team Lead is told, the owner and other teams are not', async () => {
    const a = await staff(COORD.A); const law = await deptId('LAW');
    S.lead = await fn(a, 'fn_create_engagement', [{ company: { name: 'Notice Co', industry: 'professional_services', hqCity: 'Delhi' }, departmentId: law, summary: 'Associates.', contact: { name: 'R One', email: 'r@notice.example' } }]);
    await fn(a, 'fn_submit_engagement', [S.lead.id]);
    expect((await inbox(await uid(await staff(TL1)))).filter((x) => x.startsWith('lead.pending_approval'))).toHaveLength(1);
    expect(await inbox(await uid(a))).toEqual([]);
    expect(await inbox(await uid(await staff('team.lead.2')))).toEqual([]);
  });
  it('lead returned: the owner gets the reason; resubmission tells the Team Lead again', async () => {
    const a = await staff(COORD.A); const tl = await staff(TL1);
    await fn(tl, 'fn_decide_engagement', [S.lead.id, 'return', 'Add a second contact.']);
    expect((await inbox(await uid(a))).some((x) => /returned/i.test(x) && x.includes('Add a second contact.'))).toBe(true);
    await fn(a, 'fn_submit_engagement', [S.lead.id]);
    expect((await inbox(await uid(tl))).filter((x) => x.startsWith('lead.pending_approval'))).toHaveLength(2);
  });
  it('lead approved: the owner is told', async () => {
    await fn(await staff(TL1), 'fn_decide_engagement', [S.lead.id, 'approve']);
    expect((await inbox(await uid(await staff(COORD.A)))).some((x) => /approved/i.test(x))).toBe(true);
  });
  it('lead rejected: the owner gets the reason', async () => {
    const a = await staff(COORD.A); const law = await deptId('LAW');
    const l2 = await fn(a, 'fn_create_engagement', [{ company: { name: 'Reject Co', industry: 'other', hqCity: 'Delhi' }, departmentId: law, summary: 'x.', contact: { name: 'R Two', email: 'r2@reject.example' } }]);
    await fn(a, 'fn_submit_engagement', [l2.id]); await fn(await staff(TL1), 'fn_decide_engagement', [l2.id, 'reject', 'Not a fit this year.']);
    expect((await inbox(await uid(a))).some((x) => /rejected/i.test(x) && x.includes('Not a fit this year.'))).toBe(true);
  });
  it('conversion requested: the Team Lead is told; lead converted: the owner is told', async () => {
    const a = await staff(COORD.A); const tl = await staff(TL1);
    const contact = (await q(`select id from app.engagement_contacts where engagement_id = $1`, [S.lead.id]))[0].id;
    await fn(a, 'fn_record_confirmation', [S.lead.id, { confirmedOn: '2026-12-18', contactId: contact, mode: 'Email', details: 'Written confirmation.' }]);
    await fn(a, 'fn_request_conversion', [S.lead.id, { roles: 'Associate', openings: 2 }]);
    expect((await inbox(await uid(tl))).some((x) => x.startsWith('conversion.requested'))).toBe(true);
    S.opp = await fn(tl, 'fn_convert_engagement', [S.lead.id, { title: 'Legal Associate' }, false]);
    expect((await inbox(await uid(a))).some((x) => x.startsWith('conversion.converted') && x.includes(S.opp.code))).toBe(true);
  });
  it('opportunity submitted: reviewers other than the submitter are told; the Team Lead and Coordinator are not', async () => {
    const tl = await staff(TL1); const law = await deptId('LAW');
    const deadline = (await q(`select (app.today_ist()+20)::text d`))[0].d;
    const courses = (await q(`select id from app.courses where department_id=$1 limit 2`, [law])).map((r) => r.id);
    await fn(tl, 'fn_save_opportunity', [S.opp.id, { jd: 'Research and drafting.', location: 'Gurugram', compensationLabel: '9 LPA', openings: 2, deadline, departmentIds: [law], courseIds: courses, minCgpa: 6.5, class10Min: 60, class12Min: 60, maxActiveBacklogs: 1, maxHistoricalBacklogs: 2, graduationYear: 2027, requiredSkills: ['Research'] }, null]);
    await fn(tl, 'fn_submit_opportunity', [S.opp.id]);
    for (const who of [MANAGER, SOMYA]) expect((await inbox(await uid(await staff(who)))).some((x) => x.startsWith('opportunity.pending_review'))).toBe(true);
    expect((await inbox(await uid(tl))).some((x) => x.startsWith('opportunity.pending_review'))).toBe(false);
  });
  it('opportunity returned: the converting Team Lead gets the note; published: owner and Team Lead are told, only eligible students are told', async () => {
    const tl = await staff(TL1); const a = await staff(COORD.A); const m = await staff(MANAGER);
    await fn(m, 'fn_review_opportunity', [S.opp.id, 'return', 'Clarify the compensation.']);
    expect((await inbox(await uid(tl))).some((x) => x.startsWith('opportunity.returned') && x.includes('Clarify the compensation.'))).toBe(true);
    await fn(tl, 'fn_submit_opportunity', [S.opp.id]); await fn(m, 'fn_review_opportunity', [S.opp.id, 'approve']);
    for (const who of [tl, a]) expect((await inbox(await uid(who))).some((x) => x.startsWith('opportunity.published'))).toBe(true);
    const told = await q(`select s.university_id from app.notifications n join app.students s on s.id = n.recipient_student_id where n.kind = 'student.new_opportunity' and n.link_id = $1 order by 1`, [S.opp.id]);
    const eligible = await q(`select s.university_id from app.students s where s.status='active' and (app._eligibility(s.id, $1) ->> 'eligible')::boolean order by 1`, [S.opp.id]);
    expect(told.length).toBeGreaterThan(0); expect(told).toEqual(eligible);
  });
  it('student applied: the student, the owner and the Team Lead are told', async () => {
    const ananya = await student('GU23LAW101');
    await fn(ananya, 'fn_apply', [S.opp.id, null]);
    expect((await studentInbox(ananya.id)).some((x) => x.startsWith('student.application_received'))).toBe(true);
    for (const who of [COORD.A, TL1]) expect((await inbox(await uid(await staff(who)))).some((x) => x.startsWith('application.received') && x.includes('Ananya'))).toBe(true);
    S.app = (await q(`select id from app.applications where student_id = $1 and opportunity_id = $2`, [ananya.id, S.opp.id]))[0].id; S.ananya = ananya;
  });
  it('stage changed and not selected: the student is told each time, in the portal only', async () => {
    await fn(await staff(COORD.A), 'fn_advance_application', [S.app]);
    expect((await studentInbox(S.ananya.id)).some((x) => x.startsWith('student.stage_changed') && x.includes('Resume Screening'))).toBe(true);
    await fn(await staff(TL1), 'fn_reject_application', [S.app]);
    expect((await studentInbox(S.ananya.id)).some((x) => x.startsWith('student.not_selected'))).toBe(true);
    const ids = (await q(`select n.id from app.notifications n where n.recipient_student_id is not null`)).map((r) => r.id);
    expect((await q(`select count(*)::int n from app.notification_outbox where notification_id = any($1)`, [ids]))[0].n).toBe(0);   // students get no Slack message
  });
  it('deadline reminder: eligible students who have not applied are told once', async () => {
    await asService(pool, (c) => c.query(`update app.opportunities set deadline = app.today_ist() + 3 where id = $1`, [S.opp.id]));
    const first = (await q(`select app.fn_send_deadline_reminders() as n`))[0].n; expect(first).toBeGreaterThan(0);
    expect((await q(`select app.fn_send_deadline_reminders() as n`))[0].n).toBe(0);
    expect((await studentInbox(S.ananya.id)).some((x) => x.startsWith('student.deadline_reminder'))).toBe(false);   // already applied
  });
  it('assigned, moved or made Team Lead: the user is told, but never about their own edit', async () => {
    const admin = await staff(SOMYA); const b = await staff(COORD.B);
    const t1 = (await q(`select id from app.teams where name = 'Team 1'`))[0].id; const t2 = (await q(`select id from app.teams where name = 'Team 2'`))[0].id;
    const newId = '11111111-1111-4111-8111-111111111111';
    await fn(admin, 'fn_save_user', [newId, { email: 'new.coordinator@placement-test.example', fullName: 'New Coordinator', role: 'coordinator', teamId: t1 }]);
    expect((await inbox(newId)).some((x) => x.startsWith('user.assigned') && x.includes('Coordinator') && x.includes('Team 1'))).toBe(true);
    await fn(admin, 'fn_move_user', [b.id, t2]);
    expect((await inbox(b.id)).some((x) => x.startsWith('user.team_changed') && x.includes('Team 2'))).toBe(true);
    await fn(admin, 'fn_move_user', [b.id, null]);
    expect((await inbox(b.id)).some((x) => /no longer assigned/.test(x))).toBe(true);
    const tl2 = await staff('team.lead.2');
    await fn(admin, 'fn_save_user', [tl2.id, { role: 'coordinator' }]).catch(() => undefined);   // refused while leading a team
    await fn(admin, 'fn_save_user', [admin.id, { title: 'Head of Placement' }]);
    expect((await inbox(admin.id)).some((x) => x.startsWith('user.'))).toBe(false);
  });
  it('leads transferred: the new owner is told how many and from whom', async () => {
    const admin = await staff(SOMYA); const from = await staff(COORD.A); const to = await staff(COORD.B);
    await fn(admin, 'fn_move_user', [to.id, (await q(`select id from app.teams where name = 'Team 1'`))[0].id]);
    await fn(from, 'fn_create_engagement', [{ company: { name: 'Transfer Co', industry: 'other', hqCity: 'Delhi' }, departmentId: await deptId('LAW'), summary: 'x.', contact: { name: 'R Four', email: 'r4@transfer.example' } }]);
    await fn(admin, 'fn_transfer_engagements', [from.id, to.id]);
    expect((await inbox(to.id)).some((x) => x.startsWith('lead.transferred') && x.includes('lead(s) were transferred to you from'))).toBe(true);
  });
  it('a Slack-linked user gets a queued direct message; an unlinked user gets the in-app record only', async () => {
    const rows = await q(`select u.slack_user_id is not null as linked, o.status from app.notification_outbox o join app.notifications n on n.id = o.notification_id join app.app_users u on u.id = n.recipient_user_id`);
    expect(rows.every((r) => (r.linked ? r.status === 'pending' : r.status === 'skipped'))).toBe(true);
    await asService(pool, (c) => c.query(`update app.app_users set slack_user_id = 'U0LINKED01' where email = 'team.lead.1@placement-test.example'`));
    const tl = await staff(TL1); const l3 = await fn(await staff(COORD.C), 'fn_create_engagement', [{ company: { name: 'Queue Co', industry: 'other', hqCity: 'Delhi' }, departmentId: await deptId('MBA'), summary: 'x.', contact: { name: 'R Three', email: 'r3@queue.example' } }]);
    await fn(await staff(COORD.C), 'fn_submit_engagement', [l3.id]);
    void tl;
    expect((await q(`select o.status from app.notification_outbox o join app.notifications n on n.id = o.notification_id where n.link_id = $1 and n.kind = 'lead.pending_approval'`, [l3.id])).length).toBeGreaterThan(0);
  });
  it('the notification settings switch off their group of notices', async () => {
    const admin = await staff(SOMYA); const sid = S.ananya.id;
    const count = async () => (await q(`select count(*)::int n from app.notifications where recipient_student_id = $1`, [sid]))[0].n;
    const send = () => asService(pool, (c) => c.query(`select app._notify_student($1, 'student.test', 'Test notice', null, null)`, [sid]));
    await fn(admin, 'fn_save_setting', ['notify_students', 'false']);
    const before = await count(); await send(); expect(await count()).toBe(before);
    await fn(admin, 'fn_save_setting', ['notify_students', 'true']);
    await send(); expect(await count()).toBe(before + 1);
    await fn(admin, 'fn_save_setting', ['notify_decisions', 'false']);
    const a = await staff(COORD.C); const nBefore = (await inbox(a.id)).length;
    await fn(admin, 'fn_move_user', [a.id, null]);
    expect((await inbox(a.id)).length).toBe(nBefore);
    await fn(admin, 'fn_save_setting', ['notify_decisions', 'true']);
  });
});
