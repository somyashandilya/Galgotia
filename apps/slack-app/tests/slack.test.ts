import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto'; import os from 'node:os'; import path from 'node:path';
import { createPool } from '../../../packages/db/src/index';
import { buildApp } from '../../api/src/app';
import { loadConfig } from '../../api/src/config';
import { resetDb } from '../../../packages/db/tests/helpers';
import { PlacementApi } from '../src/api';
import { signDevToken } from '../../api/src/auth';
import { registerHandlers } from '../src/handlers';
import * as V from '../src/views';

const URL_ = process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test';
const SECRET = randomBytes(32).toString('hex');
const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: randomBytes(32).toString('hex'), AUTH_DEV_LOGIN: 'true', SLACK_SERVICE_SECRET: SECRET, STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: path.join(os.tmpdir(), 'gu-slack-storage') } as any);
const pool = createPool(URL_, 5);
let server: Awaited<ReturnType<typeof buildApp>>; let api: PlacementApi;

// A recording stand-in for Bolt's App and Slack's WebClient. Nothing here touches the Slack network.
const handlers: Record<string, any> = {};
const fakeApp: any = {
  event: (n: string, f: any) => (handlers['event:' + n] = f), action: (n: string, f: any) => (handlers['action:' + n] = f), view: (n: any, f: any) => (handlers[typeof n === 'string' ? 'view:' + n : 'view:closed:' + n.callback_id] = f),
  options: (n: string, f: any) => (handlers['options:' + n] = f), command: (n: string, f: any) => (handlers['command:' + n] = f),
};
const SLACK: Record<string, string | null> = { U0COORDA: 'coordinator.a', U0COORDB: 'coordinator.b', U0TEAMLD1: 'team.lead.1', U0MANAGER: 'manager.test', U0STRANGE: null };
const calls: { m: string; arg: any }[] = [];
const client: any = {
  users: { info: async ({ user }: any) => ({ user: { is_bot: false, profile: { email: SLACK[user] ? `${SLACK[user]}@placement-test.example` : 'nobody@elsewhere.example' } } }) },
  views: Object.fromEntries(['publish', 'open', 'push', 'update'].map((m) => [m, async (arg: any) => { calls.push({ m, arg }); return { ok: true }; }])),
};
const last = (m: string) => [...calls].reverse().find((c) => c.m === m)!.arg;
const text = (v: any) => JSON.stringify(v);
const fire = async (key: string, user: string, extra: any = {}) => { const acks: any[] = []; await handlers[key]({ ack: async (x?: any) => acks.push(x), client, body: { user: { id: user }, trigger_id: 'trig', container: { type: 'message' }, ...extra.body }, action: extra.action ?? {}, logger: console, event: extra.event }); return acks; };
const sv = (blocks: any[], values: any, meta?: unknown) => ({ blocks, state: { values }, private_metadata: meta ? JSON.stringify(meta) : '' });
const S: Record<string, any> = {};

beforeAll(async () => { resetDb(); server = await buildApp({ pool, cfg }); await server.listen({ port: 0, host: '127.0.0.1' }); api = new PlacementApi(`http://127.0.0.1:${(server.server.address() as any).port}`, SECRET); registerHandlers(fakeApp, { api }); });
afterAll(async () => { await server.close(); await pool.end(); });

describe('identity', () => {
  it('a Slack member without a matching staff account sees a not-linked message, never data', async () => {
    await fire('event:app_home_opened', 'U0STRANGE', { event: { user: 'U0STRANGE', tab: 'home' } });
    expect(text(last('publish'))).toContain('not linked'); expect(text(last('publish'))).not.toContain('Accenture');
    await fire('action:lead_create', 'U0STRANGE'); expect(text(last('open'))).toContain('Not linked');
  });
  it('links on first use and the Home tab follows the role', async () => {
    await fire('event:app_home_opened', 'U0COORDA', { event: { user: 'U0COORDA', tab: 'home' } });
    const h = text(last('publish')); expect(h).toContain('Create lead'); expect(h).not.toContain('Awaiting your approval');
    await fire('event:app_home_opened', 'U0TEAMLD1', { event: { user: 'U0TEAMLD1', tab: 'home' } });
    expect(text(last('publish'))).toContain('Awaiting your approval');
    await fire('event:app_home_opened', 'U0MANAGER', { event: { user: 'U0MANAGER', tab: 'home' } });
    expect(text(last('publish'))).toContain('Opportunities to review');
  });
  it('other tabs are ignored', async () => { const n = calls.length; await fire('event:app_home_opened', 'U0COORDA', { event: { user: 'U0COORDA', tab: 'messages' } }); expect(calls.length).toBe(n); });
});

describe('create lead', () => {
  it('opens a modal within Slack Block Kit limits and serves company options', async () => {
    await fire('action:lead_create', 'U0COORDA');
    const v = last('open').view; expect(v.title.text.length).toBeLessThanOrEqual(24); expect(v.blocks.length).toBeLessThanOrEqual(100);
    expect(JSON.stringify(v).length).toBeLessThan(250_000);
    const acks: any[] = []; await handlers['options:company_search']({ options: { value: 'Acc' }, body: { user: { id: 'U0COORDA' } }, client, ack: async (x: any) => acks.push(x) });
    expect(acks[0].options.map((o: any) => o.text.text)).toContain('Accenture');
  });
  it('validates input before calling the API', async () => {
    const view = V.createLeadView({ departments: [{ id: 'x', name: 'Law', active: true }] });
    const res: any[] = []; const before = (await api.as((await api.resolveUser('U0COORDA', 'coordinator.a@placement-test.example')).userId).get('/api/v1/engagements')).items.length;
    await handlers['view:lead_create_modal']({ ack: async (x?: any) => res.push(x), view: sv(view.blocks, { company_pick: { v: {} }, company_new: { v: { value: '' } }, department: { v: { selected_option: { value: 'x' } } }, contact_name: { v: { value: 'R' } } }), body: { user: { id: 'U0COORDA' } }, client });
    expect(res[0].response_action).toBe('errors'); expect(res[0].errors.company_new).toBeTruthy();
    const both: any[] = []; await handlers['view:lead_create_modal']({ ack: async (x?: any) => both.push(x), view: sv(view.blocks, { company_pick: { v: { selected_option: { value: 'z', text: { text: 'Z' } } } }, company_new: { v: { value: 'Other' } }, department: { v: { selected_option: { value: 'x' } } }, contact_name: { v: { value: 'R' } } }), body: { user: { id: 'U0COORDA' } }, client });
    expect(both[0].errors.company_new).toBeTruthy();
    expect((await api.as((await api.resolveUser('U0COORDA', 'coordinator.a@placement-test.example')).userId).get('/api/v1/engagements')).items.length).toBe(before);
  });
  it('creates and submits an EY Law lead; a duplicate from another coordinator is refused without leaking the owner', async () => {
    const lk = await api.as((await api.resolveUser('U0COORDA', 'coordinator.a@placement-test.example')).userId).get('/api/v1/lookups'); S.law = lk.departments.find((d: any) => d.code === 'LAW').id;
    const view = V.createLeadView(lk);
    const values = { company_pick: { company_search: undefined, v: {} }, company_new: { v: { value: 'EY' } }, department: { v: { selected_option: { value: S.law } } }, industry: { v: { selected_option: { value: 'professional_services' } } },
      hq_city: { v: { value: 'Gurugram' } }, source: { v: {} }, summary: { v: { value: 'Law associates' } }, contact_name: { v: { value: 'Recruiter One' } }, contact_title: { v: {} }, contact_email: { v: { value: 'r@ey.example' } }, contact_phone: { v: {} }, submit_now: { v: { selected_options: [{ value: 'yes' }] } } };
    const results: any[] = []; await handlers['view:lead_create_modal']({ ack: async (x?: any) => results.push(x), view: sv(view.blocks, values), body: { user: { id: 'U0COORDA' } }, client });
    expect(results[0]).toBeUndefined();   // accepted
    const me = api.as((await api.resolveUser('U0COORDA', 'coordinator.a@placement-test.example')).userId);
    const mine = (await me.get('/api/v1/engagements')).items.find((l: any) => l.company === 'EY'); S.ey = mine; expect(mine.approval).toBe('pending_approval');
    const dup: any[] = []; await handlers['view:lead_create_modal']({ ack: async (x?: any) => dup.push(x), view: sv(view.blocks, values), body: { user: { id: 'U0COORDB' } }, client });
    expect(dup[0].response_action).toBe('errors'); expect(JSON.stringify(dup[0])).toMatch(/already has an active lead/); expect(JSON.stringify(dup[0])).not.toContain('Coordinator A');
  });
});

describe('approval', () => {
  it('the Team Lead sees the lead in the queue; a coordinator cannot approve', async () => {
    await fire('event:app_home_opened', 'U0TEAMLD1', { event: { user: 'U0TEAMLD1', tab: 'home' } }); expect(text(last('publish'))).toContain('EY');
    await fire('action:lead_approve', 'U0COORDA', { action: { value: S.ey.id } }); expect(text(last('open'))).toContain('permission');
    const tl = api.as((await api.resolveUser('U0TEAMLD1', 'team.lead.1@placement-test.example')).userId);
    expect((await tl.get(`/api/v1/engagements/${S.ey.id}`)).approval).toBe('pending_approval');
  });
  it('a return needs a reason; then the Team Lead approves from Home', async () => {
    await fire('action:lead_return', 'U0TEAMLD1', { action: { value: S.ey.id } }); const rv = last('open').view; expect(rv.callback_id).toBe('lead_reason_modal');
    const empty: any[] = []; await handlers['view:lead_reason_modal']({ ack: async (x?: any) => empty.push(x), view: sv(rv.blocks, { reason: { v: { value: '  ' } } }, JSON.parse(rv.private_metadata)), body: { user: { id: 'U0TEAMLD1' } }, client });
    expect(empty[0].errors.reason).toBeTruthy();
    await fire('action:lead_approve', 'U0TEAMLD1', { action: { value: S.ey.id } });
    const tl = api.as((await api.resolveUser('U0TEAMLD1', 'team.lead.1@placement-test.example')).userId);
    expect((await tl.get(`/api/v1/engagements/${S.ey.id}`)).approval).toBe('approved');
  });
});

describe('conversion and publication', () => {
  it('confirmation, conversion request, conversion, opportunity edit and publication', async () => {
    const co = api.as((await api.resolveUser('U0COORDA', 'coordinator.a@placement-test.example')).userId);
    const conf: any[] = []; await handlers['view:lead_confirm_modal']({ ack: async (x?: any) => conf.push(x), view: sv(V.confirmView(S.ey.id).blocks, { date: { v: { selected_date: new Date().toISOString().slice(0, 10) } }, mode: { v: { selected_option: { value: 'Email' } } }, details: { v: { value: 'Confirmed in writing' } } }, { id: S.ey.id }), body: { user: { id: 'U0COORDA' } }, client });
    expect(conf[0]).toBeUndefined();
    const rq: any[] = []; await handlers['view:lead_conv_modal']({ ack: async (x?: any) => rq.push(x), view: sv(V.conversionView(S.ey.id).blocks, { roles: { v: { value: 'Associate' } }, openings: { v: { value: '2' } }, timeline: { v: {} }, note: { v: {} } }, { id: S.ey.id }), body: { user: { id: 'U0COORDA' } }, client });
    expect(rq[0]).toBeUndefined(); expect((await co.get(`/api/v1/engagements/${S.ey.id}`)).conversion).toBe('requested');
    await fire('action:lead_convert', 'U0COORDA', { action: { value: S.ey.id } }); expect(text(last('open'))).toContain('permission');
    await fire('action:lead_convert', 'U0TEAMLD1', { action: { value: S.ey.id } });
    const detail = last('open').view; expect(detail.callback_id).toBe('opp_detail_modal'); expect(text(detail)).toContain('Edit details');
    const tl = api.as((await api.resolveUser('U0TEAMLD1', 'team.lead.1@placement-test.example')).userId);
    const opp = (await tl.get('/api/v1/opportunities?status=draft')).items[0]; S.opp = opp;
    await fire('action:opp_submit', 'U0TEAMLD1', { action: { value: opp.id } }); expect(text(last('open'))).toContain('incomplete');   // required fields enforced
    await fire('action:opp_edit', 'U0TEAMLD1', { action: { value: opp.id } }); const s1 = last('open').view; expect(s1.callback_id).toBe('opp_wizard_modal'); expect(s1.title.text).toContain('Step 1 of 3'); expect(s1.notify_on_close).toBe(true);
    const deadline = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const v1 = { title: { v: { value: 'Legal Associate' } }, employment: { v: { selected_option: { value: 'full_time' } } }, jd: { v: { value: 'Contracts and compliance' } }, location: { v: { value: 'Gurugram' } }, compensation: { v: { value: '9 LPA' } }, openings: { v: { value: '2' } }, deadline: { v: { selected_date: deadline } } };
    const wiz = (view: any, values: any, acks: any[]) => handlers['view:opp_wizard_modal']({ ack: async (x?: any) => acks.push(x), body: { user: { id: 'U0TEAMLD1' } }, client, view: sv(view.blocks, values, JSON.parse(view.private_metadata)) });
    // validation: a past deadline and an empty title are reported and nothing is saved
    const bad: any[] = []; await wiz(s1, { ...v1, deadline: { v: { selected_date: '2020-01-01' } } }, bad); expect(bad[0].errors.deadline).toBeTruthy();
    const noTitle: any[] = []; await wiz(s1, { ...v1, title: { v: {} } }, noTitle); expect(noTitle[0].errors.title).toBeTruthy();
    // step 1 -> step 2 saves the role fields and shows the eligibility step
    const n1: any[] = []; await wiz(s1, v1, n1); const s2 = n1[0].view; expect(n1[0].response_action).toBe('update'); expect(s2.title.text).toContain('Step 2 of 3'); expect(s2.blocks.length).toBeLessThanOrEqual(100);
    expect((await tl.get(`/api/v1/opportunities/${opp.id}`)).title).toBe('Legal Associate');
    // closing in the middle of step 2 keeps what was typed (a past deadline is not part of step 2, so only valid fields are saved)
    const closed: any[] = []; await handlers['view:closed:opp_wizard_modal']({ ack: async (x?: any) => closed.push(x), body: { user: { id: 'U0TEAMLD1' } }, client, view: sv(s2.blocks, { departments: { v: { selected_options: [{ value: S.law }] } }, cgpa: { v: { value: '7' } }, c10: { v: { value: '70' } }, c12: { v: {} }, active_backlogs: { v: {} }, hist_backlogs: { v: {} }, grad_year: { v: {} } }, JSON.parse(s2.private_metadata)) });
    const afterClose = await tl.get(`/api/v1/opportunities/${opp.id}`); expect(Number(afterClose.criteria.minCgpa)).toBe(7); expect(afterClose.jd).toBe('Contracts and compliance');
    // Back from step 2 saves and re-renders step 1 with the saved values; the stale view version is tolerated by re-reading
    const reopened = (await tl.get(`/api/v1/opportunities/${opp.id}`)); const s2b = V.oppStepView(reopened, await tl.get('/api/v1/lookups'), 2);
    const v2 = { departments: { v: { selected_options: [{ value: S.law }] } }, cgpa: { v: { value: '7' } }, c10: { v: { value: '70' } }, c12: { v: { value: '70' } }, active_backlogs: { v: { value: '0' } }, hist_backlogs: { v: { value: '1' } }, grad_year: { v: { value: '2027' } } };
    await handlers['action:opp_wizard_back']({ ack: async () => undefined, client, body: { user: { id: 'U0TEAMLD1' }, trigger_id: 'back1', view: { id: 'V1', private_metadata: s2b.private_metadata, state: { values: v2 } } } });
    expect(last('update').view.title.text).toContain('Step 1 of 3'); expect(text(last('update').view)).toContain('Legal Associate');
    const back1 = last('update').view; const toS2: any[] = []; await wiz(back1, v1, toS2); const s2c = toS2[0].view;   // after Back the metadata carries the new version
    const stale: any[] = []; await wiz(s2b, v2, stale); expect(stale[0].errors).toBeTruthy();   // a stale view is refused, not silently merged
    const n2: any[] = []; await wiz(s2c, v2, n2); const s3 = n2[0].view; expect(s3.title.text).toContain('Step 3 of 3'); expect(s3.submit.text).toBe('Save draft'); expect(text(s3)).toContain('Still needed');
    const done: any[] = []; await wiz(s3, { skills: { v: { value: 'Legal Research' } }, additional: { v: {} } }, done); expect(done[0]).toBeUndefined();
    const saved = await tl.get(`/api/v1/opportunities/${opp.id}`); expect(saved.criteria.requiredSkills).toEqual(['Legal Research']); expect(Number(saved.criteria.minCgpa)).toBe(7); expect(saved.title).toBe('Legal Associate');
    await fire('action:opp_submit', 'U0TEAMLD1', { action: { value: opp.id } });
    expect((await tl.get(`/api/v1/opportunities/${opp.id}`)).status).toBe('pending_review');
    await fire('action:opp_approve', 'U0TEAMLD1', { action: { value: opp.id } }); expect(text(last('open'))).toContain('permission');
    await fire('action:opp_approve', 'U0MANAGER', { action: { value: opp.id } });
    expect((await tl.get(`/api/v1/opportunities/${opp.id}`)).status).toBe('published');
  });
});

describe('views stay inside Slack limits', () => {
  it('home view never exceeds 100 blocks even with many leads', () => {
    const row = { id: 'a', code: 'LD-1', company: 'C'.repeat(300), department: 'D', owner: 'O', approval: 'pending_approval', status: 'identified', conversion: 'none' };
    const me: V.Me = { id: 'u', fullName: 'X', role: 'superadmin', teamName: null, unread: 0, permissions: { createLead: true, approveLead: true, convertLead: true, reviewOpportunity: true, viewManagement: true } };
    const opps = Array.from({ length: 30 }, (_, i) => ({ id: 'o' + i, code: 'OPP-' + i, company: 'C', title: 'T', status: 'draft', deadline: null }));
    const h = V.homeView({ me, mine: Array(30).fill(row), approvals: Array(30).fill(row), conversions: { requested: Array(30).fill(row), confirmed: [] }, review: opps, drafts: opps });
    expect(h.blocks.length).toBeLessThanOrEqual(100);
    for (const b of h.blocks) if (b.type === 'actions') expect(b.elements.length).toBeLessThanOrEqual(25);
    for (const b of h.blocks) if (b.type === 'section') expect(b.text.text.length).toBeLessThanOrEqual(3000);
  });
});

describe('lead owner actions, applications and search', () => {
  it('the owner logs an activity, adds a contact and records an outcome from Slack; other roles never see the buttons', async () => {
    const co = api.as((await api.resolveUser('U0COORDA', 'coordinator.a@placement-test.example')).userId);
    const tl = api.as((await api.resolveUser('U0TEAMLD1', 'team.lead.1@placement-test.example')).userId);
    const lk = await co.get('/api/v1/lookups'); const law = lk.departments.find((d: any) => d.code === 'LAW');
    const lead = await co.post('/api/v1/engagements', { company: { name: 'Zeta Legal Partners', industry: 'professional_services', hqCity: 'Pune' }, departmentId: law.id, summary: 'Law associates', contact: { name: 'First Recruiter', email: 'first@zeta.example' } });
    await co.post(`/api/v1/engagements/${lead.id}/submit`); await tl.post(`/api/v1/engagements/${lead.id}/approve`, {});
    await fire('action:lead_open', 'U0COORDA', { action: { value: lead.id } }); expect(text(last('open'))).toContain('Log activity');
    await fire('action:lead_open', 'U0TEAMLD1', { action: { value: lead.id } }); expect(text(last('open'))).not.toContain('Log activity');   // not the owner
    const meta = { id: lead.id };
    const a1: any[] = []; await handlers['view:lead_activity_modal']({ ack: async (x?: any) => a1.push(x), body: { user: { id: 'U0COORDA' }, trigger_id: 't1' }, client, view: sv(V.activityView(lead.id).blocks, { type: { v: { selected_option: { value: 'call' } } }, text: { v: { value: 'Called about the law drive.' } } }, meta) });
    const c1: any[] = []; await handlers['view:lead_contact_modal']({ ack: async (x?: any) => c1.push(x), body: { user: { id: 'U0COORDA' }, trigger_id: 't2' }, client, view: sv(V.contactView(lead.id).blocks, { name: { v: { value: 'Second Recruiter' } }, title: { v: {} }, email: { v: { value: 'second@zeta.example' } }, phone: { v: {} } }, meta) });
    const o1: any[] = []; await handlers['view:lead_outcome_modal']({ ack: async (x?: any) => o1.push(x), body: { user: { id: 'U0COORDA' }, trigger_id: 't3' }, client, view: sv(V.outcomeView(lead.id).blocks, { date: { v: {} }, text: { v: { value: 'Asked for the placement brochure.' } } }, meta) });
    expect([a1[0], c1[0], o1[0]]).toEqual([undefined, undefined, undefined]);
    const d = await co.get(`/api/v1/engagements/${lead.id}`);
    expect(d.activities.map((a: any) => a.text).join()).toContain('Called about the law drive.'); expect(d.contacts.map((c: any) => c.name)).toContain('Second Recruiter'); expect(d.outcomes[0].text).toBe('Asked for the placement brochure.');
    const empty: any[] = []; await handlers['view:lead_contact_modal']({ ack: async (x?: any) => empty.push(x), body: { user: { id: 'U0COORDA' }, trigger_id: 't4' }, client, view: sv(V.contactView(lead.id).blocks, { name: { v: { value: '  ' } }, title: { v: {} }, email: { v: {} }, phone: { v: {} } }, meta) });
    expect(empty[0].errors.name).toBeTruthy();   // a recruiter needs a name
  });

  it('a Team Lead sees applications for a published opportunity and advances one; the student record changes', async () => {
    const [stu] = (await pool.query(`select id from app.students where full_name ilike 'Ananya%'`)).rows;
    const token = await signDevToken(stu.id, cfg); const base = `http://127.0.0.1:${(server.server.address() as any).port}`;
    const applied = await fetch(`${base}/api/v1/student/opportunities/${S.opp.id}/apply`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': 'slack-test-apply' }, body: '{}' });
    expect(applied.status).toBeLessThan(300);
    await fire('action:opp_open', 'U0TEAMLD1', { action: { value: S.opp.id } }); expect(text(last('open'))).toContain('Applications');
    await fire('action:opp_applicants', 'U0TEAMLD1', { action: { value: S.opp.id } });
    const v = last('open').view; expect(v.callback_id).toBe('applicants_modal'); expect(text(v)).toContain('Ananya'); expect(text(v)).toContain('Move to Resume Screening'); expect(v.blocks.length).toBeLessThanOrEqual(100);
    const list = (await api.as((await api.resolveUser('U0TEAMLD1', 'team.lead.1@placement-test.example')).userId).get(`/api/v1/opportunities/${S.opp.id}/applicants`)).items;
    await fire('action:app_advance', 'U0TEAMLD1', { action: { value: list[0].id }, body: { view: { id: 'V1', type: 'modal', callback_id: 'applicants_modal', private_metadata: v.private_metadata }, container: { type: 'view' } } });
    expect(text(last('update').view)).toContain('Resume Screening');
    const after = (await api.as((await api.resolveUser('U0TEAMLD1', 'team.lead.1@placement-test.example')).userId).get(`/api/v1/opportunities/${S.opp.id}/applicants`)).items;
    expect(after[0].currentStage).toBe(1);
  });

  it('/placement search returns only what the requester can see', async () => {
    const run = async (user: string, q: string) => { const out: any[] = []; await handlers['command:/placement']({ command: { text: `search ${q}`, user_id: user, trigger_id: 'ts' }, ack: async () => undefined, client, respond: async (x: any) => out.push(x) }); return out[0].text as string; };
    expect(await run('U0COORDA', 'Zeta')).toContain('Zeta Legal Partners');
    expect(await run('U0COORDB', 'Zeta')).toContain('No results');   // another coordinator's private lead
    expect(await run('U0TEAMLD1', 'Zeta')).toContain('Zeta Legal Partners');
  });
});
