import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto'; import os from 'node:os'; import path from 'node:path';
import { createPool } from '../../../packages/db/src/index';
import { buildApp } from '../../api/src/app';
import { loadConfig } from '../../api/src/config';
import { resetDb } from '../../../packages/db/tests/helpers';
import { PlacementApi } from '../src/api';
import { SlackSimulator } from '../src/simulator';

/**
 * The whole placement lifecycle, with every staff step done through the real Slack handlers (driven by the local
 * simulator) and every student step done through the student API that the Student Portal uses.
 * Slack itself is not involved: this proves our handlers and the shared backend, not delivery by Slack.
 */
const URL_ = process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test';
const SECRET = randomBytes(32).toString('hex');
const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: randomBytes(32).toString('hex'), AUTH_DEV_LOGIN: 'true', SLACK_SERVICE_SECRET: SECRET, STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: path.join(os.tmpdir(), 'gu-life-storage') });
const pool = createPool(URL_, 5);
let server: Awaited<ReturnType<typeof buildApp>>; let sim: SlackSimulator; let base = '';
const COORD = 'U0COORDA', COORD_B = 'U0COORDB', TL = 'U0TEAMLD1', ADMIN = 'U0SUPERAD', MGR = 'U0MANAGER';
const members: Record<string, string> = { [COORD]: 'coordinator.a@placement-test.example', [COORD_B]: 'coordinator.b@placement-test.example', [TL]: 'team.lead.1@placement-test.example', [ADMIN]: 'somya.sharma@placement-test.example', [MGR]: 'manager.test@placement-test.example' };
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const S: Record<string, string> = {};

/** Clicks a button only if the screen the member is looking at really shows it, as a person would. */
const press = async (user: string, action: string, value?: string) => {
  const shown = sim.screen(user); const token = value ? `(${action} ${value})` : `(${action})`;
  expect(shown, `${action} should be visible to ${user}`).toContain(token);
  return sim.click(user, action, value);
};
/** Closes every open window for the member, as a person does before moving on. */
const leave = async (user: string) => { for (let i = 0; i < 6 && sim.modal.get(user); i++) await sim.close(user); };
const one = async (sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows[0];
const studentToken = async (email: string) => (await (await fetch(`${base}/api/v1/dev/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })).json() as any).accessToken as string;
const asStudent = async (email: string, method: string, url: string, body?: unknown) => {
  const r = await fetch(base + url, { method, headers: { authorization: `Bearer ${await studentToken(email)}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
};
/** Uploads a small synthetic PDF as the student's resume, as the Student Portal does. */
const uploadResume = async (email: string) => {
  const f = new FormData(); f.append('docType', 'resume'); f.append('file', new Blob(['%PDF-1.4\n% synthetic resume for tests\n%%EOF\n'], { type: 'application/pdf' }), 'resume.pdf');
  const r = await fetch(`${base}/api/v1/student/documents`, { method: 'POST', headers: { authorization: `Bearer ${await studentToken(email)}` }, body: f });
  expect(r.status, await r.clone().text()).toBe(201);
};
const ST = { ananya: 'ananya.verma@placement-test.example', ishita: 'ishita.bansal@placement-test.example', kabir: 'kabir.sethi@placement-test.example' };

beforeAll(async () => {
  resetDb(); server = await buildApp({ pool, cfg }); await server.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(server.server.address() as any).port}`;
  sim = new SlackSimulator(new PlacementApi(base, SECRET), members);
});
afterAll(async () => { await server.close(); await pool.end(); });

describe('placement lifecycle driven through Slack', () => {
  it('coordinator A registers a company and submits it; Team Lead 1 approves it; other coordinators cannot see it', async () => {
    await sim.openHome(COORD); await sim.click(COORD, 'lead_create');
    const law = sim.modal.get(COORD)!.blocks.find((b: any) => b.block_id === 'department')!.element.options.find((o: any) => /law/i.test(o.text.text));
    S.law = law.value;
    const r = await sim.submit(COORD, { company_new: 'Slackline Associates', department: law.value, contact_name: 'Rhea Kapoor', contact_email: 'hr@slackline.example', summary: 'Law associates.', industry: 'professional_services', hq_city: 'Delhi', source: 'cold_outreach', submit_now: 'yes' });
    expect(r.errors ?? {}).toEqual({});
    S.lead = (await one(`select e.id from app.engagements e join app.companies c on c.id = e.company_id where c.name = 'Slackline Associates'`)).id;
    const tl = await sim.openHome(TL); expect(tl).toContain('Slackline Associates');
    await press(TL, 'lead_approve', S.lead);
    expect((await one(`select approval from app.engagements where id = $1`, [S.lead])).approval).toBe('approved');
    expect(await sim.openHome(COORD_B)).not.toContain('Slackline Associates');
  });

  it('the owner records the company confirmation and requests conversion', async () => {
    await leave(COORD); await sim.openHome(COORD); await press(COORD, 'lead_open', S.lead);
    await press(COORD, 'lead_confirm', S.lead);
    expect((await sim.submit(COORD, { date: day(-1), mode: 'Email', details: 'Written confirmation received.' })).errors ?? {}).toEqual({});
    await leave(COORD); await sim.openHome(COORD); await press(COORD, 'lead_open', S.lead);
    await press(COORD, 'lead_request_conv', S.lead);
    expect((await sim.submit(COORD, { roles: 'Litigation Associate', openings: 2, timeline: 'Joining July' })).errors ?? {}).toEqual({});
    expect((await one(`select conversion from app.engagements where id = $1`, [S.lead])).conversion).toBe('requested');
  });

  it('the Team Lead converts it and completes the opportunity in the three-step editor, then submits for review', async () => {
    await leave(TL); expect(await sim.openHome(TL)).toContain('Conversion requests');
    await press(TL, 'lead_convert', S.lead);
    S.opp = (await one(`select id from app.opportunities where engagement_id = $1`, [S.lead])).id;
    expect(sim.screen(TL)).toContain('Edit details');
    await press(TL, 'opp_edit', S.opp);
    let r = await sim.submit(TL, { title: 'Litigation Associate', jd: 'Assist on litigation matters.', location: 'Delhi', compensation: '8 LPA', openings: 2, deadline: day(21) });
    expect(r.errors ?? {}).toEqual({});
    r = await sim.submit(TL, { departments: [S.law], cgpa: 7, c10: 70, c12: 70, active_backlogs: 0, hist_backlogs: 1, grad_year: 2027 });
    expect(r.errors ?? {}).toEqual({});
    r = await sim.submit(TL, { skills: 'Litigation, Drafting' });
    expect(r.errors ?? {}).toEqual({});
    await press(TL, 'opp_submit', S.opp);
    expect((await one(`select status from app.opportunities where id = $1`, [S.opp])).status).toBe('pending_review');
  });

  it('leadership returns it with a note, the Team Lead resubmits, the Super Admin publishes; the Team Lead cannot', async () => {
    await leave(TL); await leave(MGR); expect(await sim.openHome(MGR)).toContain('Opportunities to review');
    await press(MGR, 'opp_return', S.opp);
    expect((await sim.submit(MGR, { note: 'Add the deadline and eligibility details to the description.' })).errors ?? {}).toEqual({});
    expect((await one(`select status from app.opportunities where id = $1`, [S.opp])).status).toBe('returned');
    await leave(MGR); const tl = await sim.openHome(TL); expect(tl).toContain('Draft and returned opportunities');
    await press(TL, 'opp_open', S.opp); expect(sim.screen(TL)).toContain('Add the deadline');
    await press(TL, 'opp_submit', S.opp);
    expect(sim.screen(TL)).not.toContain('opp_approve');   // a Team Lead is offered no approval button
    await leave(TL); expect(await sim.openHome(ADMIN)).toContain('Opportunities to review');
    await press(ADMIN, 'opp_approve', S.opp);
    expect((await one(`select status from app.opportunities where id = $1`, [S.opp])).status).toBe('published');
  });

  it('students: eligible students apply, an ineligible student is refused (Student Portal API)', async () => {
    for (const k of ['ananya', 'ishita'] as const) {
      if (k === 'ishita') {   // Ishita has no resume yet, so the required document is enforced
        const none = await asStudent(ST[k], 'POST', `/api/v1/student/opportunities/${S.opp}/apply`, {});
        expect(none.status).toBe(409); expect(JSON.stringify(none.body)).toContain('MISSING_DOCUMENTS');
        await uploadResume(ST[k]);
      }
      const lst = await asStudent(ST[k], 'GET', '/api/v1/student/opportunities'); expect(lst.status).toBe(200);
      expect(JSON.stringify(lst.body)).toContain(S.opp);
      const r = await asStudent(ST[k], 'POST', `/api/v1/student/opportunities/${S.opp}/apply`, {}); expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    const no = await asStudent(ST.kabir, 'POST', `/api/v1/student/opportunities/${S.opp}/apply`, {}); expect(no.status).toBeGreaterThanOrEqual(400); expect(no.status).toBeLessThan(500);
    expect(Number((await one(`select count(*)::int n from app.applications where opportunity_id = $1`, [S.opp])).n)).toBe(2);
  });

  it('published opportunities are on Home for those in scope only, and applicants can be seen', async () => {
    await leave(ADMIN); await leave(COORD); expect(await sim.openHome(COORD)).toContain('Published opportunities');
    expect(await sim.openHome(COORD_B)).not.toContain('Published opportunities');
    const scr = await press(COORD, 'opp_applicants', S.opp); expect(scr).toContain('Ananya Verma'); expect(scr).toContain('Ishita Bansal'); expect(scr).not.toContain('Kabir');
    await sim.close(COORD);
  });

  it('rounds: add, open, attendance, results, complete, final selection, all in Slack', async () => {
    await leave(COORD); await sim.openHome(COORD); await press(COORD, 'opp_rounds', S.opp);
    await press(COORD, 'round_add', S.opp);
    let r = await sim.submit(COORD, { name: 'Written test', kind: 'aptitude', date: day(7), time: '10:30', venue: 'Block A, Room 101' });
    expect(r.errors ?? {}).toEqual({});
    expect(sim.screen(COORD)).toContain('Round 1: Written test');   // the underlying screen refreshed after the form closed
    await press(COORD, 'round_add', S.opp);
    r = await sim.submit(COORD, { name: 'HR interview', kind: 'hr', date: day(9) }); expect(r.errors ?? {}).toEqual({});
    S.r1 = (await one(`select id from app.drive_rounds where name = 'Written test'`)).id; S.r2 = (await one(`select id from app.drive_rounds where name = 'HR interview'`)).id;

    // order is enforced: round 2 cannot open before round 1 is complete
    expect(sim.screen(COORD)).toContain(`(round_open ${S.r1})`);
    await press(COORD, 'round_open', S.r1);
    expect((await one(`select status from app.drive_rounds where id = $1`, [S.r1])).status).toBe('open');
    expect(sim.screen(COORD)).toContain(`(round_attendance ${S.r1})`);
    // students see the round only after it opened
    const seen = await asStudent(ST.ananya, 'GET', '/api/v1/student/drive-rounds'); expect(JSON.stringify(seen.body)).toContain('Written test'); expect(JSON.stringify(seen.body)).not.toContain('HR interview');

    // results before attendance are refused with an explanation
    await press(COORD, 'round_results', S.r1); expect(sim.screen(COORD)).toContain('Record attendance first'); await sim.close(COORD);
    // attendance: Ananya present, Ishita absent
    const ananyaApp = (await one(`select a.id from app.applications a join app.students s on s.id = a.student_id where s.email = $1 and a.opportunity_id = $2`, [ST.ananya, S.opp])).id;
    const ishitaApp = (await one(`select a.id from app.applications a join app.students s on s.id = a.student_id where s.email = $1 and a.opportunity_id = $2`, [ST.ishita, S.opp])).id;
    await press(COORD, 'round_attendance', S.r1);
    expect((await sim.submit(COORD, { present: [ananyaApp] })).errors ?? {}).toEqual({});
    expect(sim.screen(COORD)).toContain('1 present');
    // results: Ananya cleared
    await press(COORD, 'round_results', S.r1);
    expect(sim.screen(COORD)).toContain('Ananya Verma'); expect(sim.screen(COORD)).not.toContain('Ishita');   // only those present can be given a result
    expect((await sim.submit(COORD, { passed: [ananyaApp] })).errors ?? {}).toEqual({});
    await press(COORD, 'round_complete', S.r1);
    expect((await one(`select outcome from app.applications where id = $1`, [ishitaApp])).outcome).toBe('rejected');   // absentees do not continue
    expect(sim.screen(COORD)).not.toContain('Final selection');   // not before every round is complete

    await press(COORD, 'round_open', S.r2);
    await press(COORD, 'round_attendance', S.r2); expect(sim.screen(COORD)).toContain('Ananya Verma'); expect(sim.screen(COORD)).not.toContain('Ishita');
    expect((await sim.submit(COORD, { present: [ananyaApp] })).errors ?? {}).toEqual({});
    await press(COORD, 'round_results', S.r2); expect((await sim.submit(COORD, { passed: [ananyaApp] })).errors ?? {}).toEqual({});
    await press(COORD, 'round_complete', S.r2);

    await press(COORD, 'round_finalize', S.opp); expect(sim.screen(COORD)).toContain('Ananya Verma');
    expect((await sim.submit(COORD, { selected: [ananyaApp] })).errors ?? {}).toEqual({});
    expect(sim.screen(COORD)).toContain('final selection recorded');
    expect(sim.screen(COORD)).not.toContain('round_add');   // a finalized drive is closed to changes
  });

  it('the result is consistent everywhere: database, student view and Team Lead view', async () => {
    const st = async (email: string) => (await one(`select a.outcome, a.current_stage from app.applications a join app.students s on s.id = a.student_id where s.email = $1 and a.opportunity_id = $2`, [email, S.opp]));
    expect(await st(ST.ananya)).toMatchObject({ outcome: 'active', current_stage: 5 });
    expect((await st(ST.ishita)).outcome).toBe('rejected');
    const mine = await asStudent(ST.ananya, 'GET', '/api/v1/student/applications'); expect(JSON.stringify(mine.body)).toMatch(/selected/i);
    await sim.close(COORD);
    await leave(COORD); await leave(TL); await sim.openHome(TL); await press(TL, 'opp_applicants', S.opp); expect(sim.screen(TL)).toMatch(/Ananya Verma[\s\S]*Selected/);
    expect(Number((await one(`select count(*)::int n from app.audit_events where action ilike '%round%' or action ilike '%final%'`)).n)).toBeGreaterThan(0);
  });

  it('a Manager can read the drive but is offered no controls, and the API refuses if forced', async () => {
    await leave(TL); await leave(MGR); await sim.openHome(MGR); expect(sim.screen(MGR)).toContain('Published opportunities');
    await press(MGR, 'opp_rounds', S.opp); const scr = sim.screen(MGR);
    expect(scr).toContain('Written test'); expect(scr).not.toContain('round_open'); expect(scr).not.toContain('round_add'); expect(scr).not.toContain('round_finalize');
    // forcing the action anyway is refused by the API, not just hidden by the screen
    await sim.click(MGR, 'round_add', S.opp);
    const forced = await sim.submit(MGR, { name: 'Unauthorised round', kind: 'other' }); expect(forced.ok).toBe(false);
    expect(Number((await one(`select count(*)::int n from app.drive_rounds where name = 'Unauthorised round'`)).n)).toBe(0);
    await leave(MGR);
  });
});
