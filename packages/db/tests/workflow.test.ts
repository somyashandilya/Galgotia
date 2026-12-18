import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { errOf, resetDb, pool, staff, student, as, fn, codeOf, deptId, visibleLeads, asService, SOMYA, MANAGER, TL1, TL2, COORD } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

// One stateful journey: the EY scenario from the approved brief, followed by student application rules.
const S: Record<string, any> = {};

describe('EY Law journey (required scenario)', () => {
  it('Coordinator A registers EY / Law and sees it as a draft', async () => {
    const a = await staff(COORD.A); const law = await deptId('LAW');
    expect(await fn(a, 'fn_check_duplicate', ['EY', law])).toEqual({ exists: false, mine: false });
    S.ey = await fn(a, 'fn_create_engagement', [{ company: { name: 'EY', website: 'ey.com', industry: 'professional_services', hqCity: 'Gurugram' }, departmentId: law, source: 'alumni_referral',
      summary: 'Law associates for advisory.', contact: { name: 'Test Recruiter', title: 'Talent', email: 'recruiter@ey.example', phone: '+91 90000 00000' } }]);
    expect(S.ey.code).toBe('LD-1012');
    expect(S.ey.approval).toBe('draft');
    expect(await visibleLeads(a)).toContain('LD-1012');
  });
  it('the unpublished company does not appear to other coordinators', async () => {
    const b = await staff(COORD.B);
    const n = await as(b, async (c) => Number((await c.query(`select count(*) from app.companies where name = 'EY'`)).rows[0].count));
    expect(n).toBe(0);
  });
  it('the draft is visible to the owner team lead and leadership, never to Team 2 or other coordinators', async () => {
    expect(await visibleLeads(await staff(TL1))).toContain('LD-1012');
    expect(await visibleLeads(await staff(TL2))).not.toContain('LD-1012');
    expect(await visibleLeads(await staff(COORD.B))).not.toContain('LD-1012');
    expect(await visibleLeads(await staff(MANAGER))).toContain('LD-1012');
  });
  it('Coordinator B cannot open, update or submit it and gets the same NOT_FOUND as a missing record', async () => {
    const b = await staff(COORD.B);
    const missing = '00000000-0000-4000-8000-000000000999';
    for (const call of [() => fn(b, 'fn_submit_engagement', [S.ey.id]), () => fn(b, 'fn_update_engagement', [S.ey.id, { summary: 'x' }, 1]), () => fn(b, 'fn_add_note', [S.ey.id, 'hi'])]) {
      expect(await codeOf(call())).toBe('NOT_FOUND');
    }
    expect(await codeOf(fn(b, 'fn_submit_engagement', [missing]))).toBe('NOT_FOUND');
  });
  it('Coordinator B registering EY / Law gets only a generic duplicate result, never the other lead', async () => {
    const b = await staff(COORD.B); const law = await deptId('LAW');
    expect(await fn(b, 'fn_check_duplicate', ['E.Y.', law])).toEqual({ exists: true, mine: false });  // no id, no owner
    expect(await codeOf(fn(b, 'fn_create_engagement', [{ company: { name: 'EY' }, departmentId: law, contact: { name: 'x' } }]))).toBe('DUPLICATE_ENGAGEMENT');
  });
  it('the owner sees the existing id in a duplicate check', async () => {
    const r = await fn(await staff(COORD.A), 'fn_check_duplicate', ['EY Pvt Ltd', await deptId('LAW')]);
    expect(r).toMatchObject({ exists: true, mine: true, engagementId: S.ey.id });
  });
  it('submit needs a complete record, then moves to pending approval and notifies the Team Lead', async () => {
    const a = await staff(COORD.A);
    await fn(a, 'fn_submit_engagement', [S.ey.id]);
    const n = await as(await staff(TL1), async (c) => (await c.query(`select body from app.notifications where kind='lead.pending_approval' and link_id=$1`, [S.ey.id])).rows);
    expect(n).toHaveLength(1);
    expect(await codeOf(fn(a, 'fn_submit_engagement', [S.ey.id]))).toBe('INVALID_TRANSITION');
  });
  it('Coordinator A and Team Lead 2 cannot approve; Team Lead 1 can; approval publishes the company', async () => {
    expect(await codeOf(fn(await staff(COORD.A), 'fn_decide_engagement', [S.ey.id, 'approve']))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(TL2), 'fn_decide_engagement', [S.ey.id, 'approve']))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await staff(MANAGER), 'fn_decide_engagement', [S.ey.id, 'approve']))).toBe('FORBIDDEN');
    await fn(await staff(TL1), 'fn_decide_engagement', [S.ey.id, 'approve']);
    const vis = await as(await staff(COORD.B), async (c) => (await c.query(`select visibility from app.companies where name='EY'`)).rows);
    expect(vis).toEqual([{ visibility: 'published' }]);   // company master is shared, engagement still private
    expect(await visibleLeads(await staff(COORD.B))).not.toContain('LD-1012');
  });
  it('EY / MBA is an independent engagement for another team and department', async () => {
    const c = await staff(COORD.C); const mba = await deptId('MBA');
    const co = await as(c, async (x) => (await x.query(`select id from app.companies where name='EY'`)).rows[0].id);
    const mbaLead = await fn(c, 'fn_create_engagement', [{ company: { id: co }, departmentId: mba, summary: 'MBA analysts.', contact: { name: 'Another Recruiter', email: 'mba@ey.example' }, submit: false }]);
    expect(mbaLead.code).toMatch(/^LD-\d+$/);
    expect(await codeOf(fn(c, 'fn_set_engagement_status', [mbaLead.id, 'contacted']))).toBe('INVALID_TRANSITION'); // still a draft: unaffected by the Law lead
    S.mba = mbaLead;
  });
  it('status changes: only the owner, approved only, confirmation only via the confirmation function', async () => {
    const a = await staff(COORD.A);
    expect(await codeOf(fn(a, 'fn_set_engagement_status', [S.ey.id, 'participation_confirmed']))).toBe('INVALID_TRANSITION');
    expect(await codeOf(fn(a, 'fn_set_engagement_status', [S.ey.id, 'converted']))).toBe('INVALID_TRANSITION');
    expect(await codeOf(fn(await staff(TL1), 'fn_set_engagement_status', [S.ey.id, 'contacted']))).toBe('FORBIDDEN');
    await fn(a, 'fn_set_engagement_status', [S.ey.id, 'in_discussion']);
    await fn(a, 'fn_add_activity', [S.ey.id, 'call', 'Call with recruiter']);
    expect(await codeOf(fn(a, 'fn_add_activity', [S.ey.id, 'system', 'forged']))).toBe('VALIDATION_FAILED');
  });
  it('conversion cannot be requested before the confirmation exists', async () => {
    const a = await staff(COORD.A);
    expect(await codeOf(fn(a, 'fn_request_conversion', [S.ey.id, { roles: 'Associate', openings: 3 }]))).toBe('NOT_READY_FOR_CONVERSION');
  });
  it('recording the confirmation sets Participation Confirmed; the coordinator then requests conversion', async () => {
    const a = await staff(COORD.A);
    const contact = await as(a, async (c) => (await c.query('select id from app.engagement_contacts where engagement_id=$1', [S.ey.id])).rows[0].id);
    expect(await codeOf(fn(a, 'fn_record_confirmation', [S.ey.id, { confirmedOn: '2026-12-18' }]))).toBe('VALIDATION_FAILED'); // details required
    const r = await fn(a, 'fn_record_confirmation', [S.ey.id, { confirmedOn: '2026-12-18', contactId: contact, mode: 'Email', details: 'Written confirmation received.' }]);
    expect(r.status).toBe('participation_confirmed');
    const q = await fn(a, 'fn_request_conversion', [S.ey.id, { roles: 'Legal Associate', openings: 4, timeline: 'Feb 2027' }]);
    expect(q.conversion).toBe('requested');
    expect(await codeOf(fn(a, 'fn_set_engagement_status', [S.ey.id, 'on_hold']))).toBe('INVALID_TRANSITION'); // locked while requested
  });
  it('the Coordinator cannot convert, Team Lead 2 cannot even see the lead, Team Lead 1 converts', async () => {
    expect(await codeOf(fn(await staff(COORD.A), 'fn_convert_engagement', [S.ey.id, {}, false]))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(TL2), 'fn_convert_engagement', [S.ey.id, {}, false]))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await staff(MANAGER), 'fn_convert_engagement', [S.ey.id, {}, false]))).toBe('FORBIDDEN');
    S.opp = await fn(await staff(TL1), 'fn_convert_engagement', [S.ey.id, { title: 'Legal Associate' }, false]);
    expect(S.opp.status).toBe('draft');
    const e = await as(await staff(COORD.A), async (c) => (await c.query('select status, conversion, opportunity_id from app.engagements where id=$1', [S.ey.id])).rows[0]);
    expect(e).toMatchObject({ status: 'converted', conversion: 'converted', opportunity_id: S.opp.id });
  });
  it('an incomplete opportunity cannot be submitted and lists what is missing', async () => {
    const tl = await staff(TL1);
    const err: any = await errOf(fn(tl, 'fn_submit_opportunity', [S.opp.id]));
    expect(err.code).toBe('INCOMPLETE_OPPORTUNITY');
    expect(err.detail.missing).toEqual(expect.arrayContaining(['jd', 'location', 'compensationLabel', 'deadline', 'minCgpa', 'requiredSkills']));
  });
  it('draft and pending opportunities are invisible to students and to non-owning coordinators', async () => {
    const ananya = await student('GU23LAW101');
    expect((await fn<any[]>(ananya, 'fn_list_student_opportunities', [{}])).map((o) => o.code)).not.toContain(S.opp.code);
    expect(await codeOf(fn(ananya, 'fn_get_student_opportunity', [S.opp.id]))).toBe('NOT_FOUND');
    expect(await as(await staff(COORD.B), async (c) => Number((await c.query('select count(*) from app.opportunities where id=$1', [S.opp.id])).rows[0].count))).toBe(0);
  });
  it('Team Lead completes and submits; the Coordinator and Team Lead cannot review; the Manager publishes', async () => {
    const tl = await staff(TL1); const law = await deptId('LAW');
    const deadline = (await asService(pool, (c) => c.query(`select (app.today_ist()+20)::text d`))).rows[0].d;
    const lawCourses = (await asService(pool, (c) => c.query(`select id from app.courses where department_id=$1 and name in ('B.A. LL.B. (Hons)','BBA LL.B. (Hons)')`, [law]))).rows.map((r) => r.id);
    await fn(tl, 'fn_save_opportunity', [S.opp.id, { jd: 'Assist partners on research and drafting.', location: 'Gurugram', compensationLabel: '9.0 LPA', openings: 4, deadline,
      departmentIds: [law], courseIds: lawCourses, minCgpa: 7.0, class10Min: 70, class12Min: 70, maxActiveBacklogs: 0, maxHistoricalBacklogs: 1, graduationYear: 2027, requiredSkills: ['Legal Research'], additionalCriteria: 'Internship preferred' }, null]);
    const sub = await fn(tl, 'fn_submit_opportunity', [S.opp.id]);
    expect(sub.status).toBe('pending_review');
    expect(await codeOf(fn(await staff(COORD.A), 'fn_review_opportunity', [S.opp.id, 'approve']))).toBe('FORBIDDEN');
    expect(await codeOf(fn(tl, 'fn_review_opportunity', [S.opp.id, 'approve']))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(MANAGER), 'fn_review_opportunity', [S.opp.id, 'return', '']))).toBe('VALIDATION_FAILED');
    // return then resubmit, then publish
    await fn(await staff(MANAGER), 'fn_review_opportunity', [S.opp.id, 'return', 'Add the interview process to the JD.']);
    expect((await as(tl, async (c) => (await c.query('select status from app.opportunities where id=$1', [S.opp.id])).rows[0])).status).toBe('returned');
    await fn(tl, 'fn_save_opportunity', [S.opp.id, { jd: 'Assist partners on research and drafting. Two interview rounds.' }, null]);
    await fn(tl, 'fn_submit_opportunity', [S.opp.id]);
    const pub = await fn(await staff(SOMYA), 'fn_review_opportunity', [S.opp.id, 'approve']);
    expect(pub.status).toBe('published');
  });
  it('the published opportunity is visible to students with their eligibility; the engagement stays private', async () => {
    const ananya = await student('GU23LAW101');
    const list = await fn<any[]>(ananya, 'fn_list_student_opportunities', [{}]);
    const o = list.find((x) => x.code === S.opp.code);
    expect(o).toBeTruthy();
    expect(o.eligible).toBe(true);
    expect(Object.keys(o)).not.toEqual(expect.arrayContaining(['engagementId', 'ownerId', 'teamId']));
    const det = await fn<any>(ananya, 'fn_get_student_opportunity', [S.opp.id]);
    expect(det.checks.length).toBeGreaterThan(5);
  });
  it('an ineligible student sees the failing checks and cannot apply', async () => {
    const rohan = await student('GU23LAW102');
    const o = (await fn<any[]>(rohan, 'fn_list_student_opportunities', [{}])).find((x) => x.code === S.opp.code);
    expect(o.eligible).toBe(false);
    expect(o.failing).toEqual(expect.arrayContaining(['Minimum CGPA']));
    const err: any = await errOf(fn(rohan, 'fn_apply', [S.opp.id, null]));
    expect(err.code).toBe('NOT_ELIGIBLE');
  });
  it('an eligible student without a resume is blocked until one is uploaded', async () => {
    const ishita = await student('GU23LAW103');
    expect(await codeOf(fn(ishita, 'fn_apply', [S.opp.id, null]))).toBe('MISSING_DOCUMENTS');
    await fn(ishita, 'fn_register_document', ['resume', `${ishita.id}/resume/${Date.now()}.pdf`, 'Ishita Resume.pdf', 20000]);
    expect(await codeOf(fn(ishita, 'fn_apply', [S.opp.id, null]))).toBe('OK');
  });
  it('an eligible student applies once; a concurrent double submit yields exactly one application', async () => {
    const ananya = await student('GU23LAW101');
    const results = await Promise.all([codeOf(fn(ananya, 'fn_apply', [S.opp.id, null])), codeOf(fn(ananya, 'fn_apply', [S.opp.id, null]))]);
    expect(results.sort()).toEqual(['ALREADY_APPLIED', 'OK']);
    const n = await asService(pool, (c) => c.query('select count(*)::int n from app.applications where opportunity_id=$1', [S.opp.id]));
    expect(n.rows[0].n).toBe(2);   // Ananya and Ishita
  });
  it('a student cannot apply to a student-invisible opportunity or after the deadline', async () => {
    const ananya = await student('GU23LAW101');
    expect(await codeOf(fn(ananya, 'fn_apply', ['00000000-0000-4000-8000-000000000999', null]))).toBe('NOT_PUBLISHED');
    await asService(pool, (c) => c.query(`update app.opportunities set deadline = app.today_ist()-1 where id=$1`, [S.opp.id]));
    const ishita = await student('GU23LAW103');
    expect(await codeOf(fn(await student('GU23LAW104'), 'fn_apply', [S.opp.id, null]))).toBe('DEADLINE_PASSED');
    await asService(pool, (c) => c.query(`update app.opportunities set deadline = app.today_ist()+20 where id=$1`, [S.opp.id]));
    void ishita;
  });
  it('the owning coordinator, Team Lead 1 and Super Admin can advance applications; the Manager and Team Lead 2 cannot', async () => {
    const app = (await asService(pool, (c) => c.query(`select id from app.applications where opportunity_id=$1 limit 1`, [S.opp.id]))).rows[0].id;
    expect(await codeOf(fn(await staff(MANAGER), 'fn_advance_application', [app]))).toBe('FORBIDDEN');
    expect(await codeOf(fn(await staff(TL2), 'fn_advance_application', [app]))).toBe('NOT_FOUND');
    expect(await codeOf(fn(await staff(COORD.B), 'fn_advance_application', [app]))).toBe('NOT_FOUND');
    expect((await fn<any>(await staff(COORD.A), 'fn_advance_application', [app])).current_stage).toBe(1);
    expect((await fn<any>(await staff(TL1), 'fn_advance_application', [app])).current_stage).toBe(2);
    expect((await fn<any>(await staff(SOMYA), 'fn_reject_application', [app])).outcome).toBe('rejected');
    expect(await codeOf(fn(await staff(SOMYA), 'fn_advance_application', [app]))).toBe('INVALID_TRANSITION');
  });
});
