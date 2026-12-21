import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createPool } from '@gu/db';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { signDevToken, signServiceCredential } from '../src/auth';
import { resetDb } from '../../../packages/db/tests/helpers';
import { randomBytes } from 'node:crypto'; import os from 'node:os'; import path from 'node:path';
import type { FastifyInstance } from 'fastify';

const URL_ = process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test';
const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: randomBytes(32).toString('hex'), AUTH_DEV_LOGIN: 'true',
  SLACK_SERVICE_SECRET: randomBytes(32).toString('hex'), STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: path.join(os.tmpdir(), 'gu-test-storage'), PUBLIC_API_URL: 'http://api.test' } as any);
const pool = createPool(URL_, 5);
let app: FastifyInstance;
const ids: Record<string, string> = {};

async function tokenFor(email: string) {
  const r = await pool.query(`select id from app.app_users where email = $1 union all select id from app.students where email = $1`, [`${email}@placement-test.example`]);
  ids[email] = r.rows[0].id; return `Bearer ${await signDevToken(r.rows[0].id, cfg)}`;
}
const call = async (who: string | null, method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) => {
  const h: Record<string, string> = { ...headers }; if (who) h.authorization = await tokenFor(who);
  const r = await app.inject({ method: method as any, url, payload: payload as any, headers: h });
  let body: any; try { body = r.json(); } catch { body = r.body; }
  return { status: r.statusCode, body, headers: r.headers };
};

beforeAll(async () => { resetDb(); app = await buildApp({ pool, cfg }); });
afterAll(async () => { await app.close(); await pool.end(); });

describe('authentication', () => {
  it('rejects missing, malformed, forged and unknown-subject tokens with 401', async () => {
    expect((await call(null, 'GET', '/api/v1/me')).status).toBe(401);
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: 'Bearer abc' })).status).toBe(401);
    const forged = await (await import('jose')).SignJWT.prototype.constructor; void forged;
    const { SignJWT } = await import('jose');
    const bad = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(ids.x ?? '00000000-0000-4000-8000-000000000001').setAudience('authenticated').setExpirationTime('1h').sign(new TextEncoder().encode('wrong-secret-wrong-secret-wrong-secret-0'));
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: `Bearer ${bad}` })).status).toBe(401);
    const unknown = await signDevToken('00000000-0000-4000-8000-000000000001', cfg);
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: `Bearer ${unknown}` })).status).toBe(401);
    const expired = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject('00000000-0000-4000-8000-000000000001').setAudience('authenticated').setExpirationTime('-1h').sign(new TextEncoder().encode(cfg.JWT_SECRET));
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: `Bearer ${expired}` })).status).toBe(401);
  });
  it('errors never leak internals', async () => {
    const r = await call(null, 'GET', '/api/v1/me');
    expect(JSON.stringify(r.body)).not.toMatch(/postgres|stack|select |at .*\.ts/i);
  });
  it('service credential works only with a matching acting user and signature', async () => {
    const somya = (await call('somya.sharma', 'GET', '/api/v1/me')).body.id;
    const good = signServiceCredential(cfg.SLACK_SERVICE_SECRET!, somya);
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: good, 'x-acting-user': somya })).status).toBe(200);
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: good, 'x-acting-user': ids['team.lead.1'] ?? '11111111-1111-4111-8111-111111111111' })).status).toBe(401);
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: signServiceCredential('x'.repeat(40), somya), 'x-acting-user': somya })).status).toBe(401);
    expect((await call(null, 'GET', '/api/v1/me', undefined, { authorization: signServiceCredential(cfg.SLACK_SERVICE_SECRET!, somya, 1000), 'x-acting-user': somya })).status).toBe(401);
  });
  it('the dev login is available locally and returns a token that works', async () => {
    const r = await call(null, 'POST', '/api/v1/dev/login', { email: 'coordinator.a@placement-test.example' });
    expect(r.status).toBe(200);
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers: { authorization: `Bearer ${r.body.accessToken}` } });
    expect(me.json().role).toBe('coordinator');
  });
});

describe('principals are kept apart', () => {
  it('students cannot call staff endpoints and staff cannot call student endpoints', async () => {
    for (const u of ['/api/v1/me', '/api/v1/engagements', '/api/v1/opportunities', '/api/v1/admin/users', '/api/v1/reports/summary']) {
      const r = await call('rahul.sharma', 'GET', u); expect(r.status, u).toBe(403);
    }
    for (const u of ['/api/v1/student/me', '/api/v1/student/opportunities', '/api/v1/student/dashboard']) {
      const r = await call('coordinator.a', 'GET', u); expect(r.status, u).toBe(403);
    }
  });
  it('/me returns the resolved permission map and the role from the database', async () => {
    const r = await call('team.lead.1', 'GET', '/api/v1/me');
    expect(r.body).toMatchObject({ role: 'teamlead', teamName: 'Team 1', permissions: { approveLead: true, convertLead: true, createLead: false } });
  });
});

describe('visibility over HTTP', () => {
  it('lists are scoped by role', async () => {
    const count = async (u: string) => (await call(u, 'GET', '/api/v1/engagements?limit=100')).body.items.length;
    expect(await count('somya.sharma')).toBe(11); expect(await count('manager.test')).toBe(11);
    expect(await count('team.lead.1')).toBe(6); expect(await count('team.lead.2')).toBe(5);
    expect(await count('coordinator.a')).toBe(2); expect(await count('coordinator.d')).toBe(3);
  });
  it('a hidden record and a missing record return the identical 404 body', async () => {
    const a = (await call('coordinator.a', 'GET', '/api/v1/engagements?limit=100')).body.items[0].id;
    const hidden = await call('coordinator.b', 'GET', `/api/v1/engagements/${a}`);
    const missing = await call('coordinator.b', 'GET', `/api/v1/engagements/00000000-0000-4000-8000-000000000999`);
    expect(hidden.status).toBe(404); expect(missing.status).toBe(404);
    const strip = (b: any) => ({ ...b, requestId: undefined });
    expect(strip(hidden.body)).toEqual(strip(missing.body));
    for (const [m, u, body] of [['POST', `/api/v1/engagements/${a}/submit`], ['POST', `/api/v1/engagements/${a}/approve`], ['POST', `/api/v1/engagements/${a}/notes`, { body: 'x' }]] as const) {
      const r = await call('coordinator.b', m, u, body); expect([403, 404]).toContain(r.status);
      if (u.endsWith('/submit') || u.endsWith('/notes')) expect(r.status).toBe(404);
    }
  });
  it('search, company and opportunity endpoints respect scope', async () => {
    const s = await call('coordinator.b', 'GET', '/api/v1/search?q=Accenture');
    expect(s.body.engagements).toHaveLength(0);                       // Accenture is Coordinator A's lead
    const sm = await call('manager.test', 'GET', '/api/v1/search?q=Accenture');
    expect(sm.body.engagements).toHaveLength(1);
    const opps = await call('coordinator.b', 'GET', '/api/v1/opportunities');
    expect(opps.body.items.map((o: any) => o.code).sort()).toEqual(['OPP-102'].filter(() => false));   // B owns no converted lead
  });
  it('a company typeahead never returns engagement data', async () => {
    const r = await call('coordinator.b', 'GET', '/api/v1/companies?query=Acc');
    expect(r.status).toBe(200);
    for (const i of r.body.items) expect(Object.keys(i).sort()).toEqual(['hqCity', 'id', 'industry', 'name', 'website']);
  });
});

describe('workflow over HTTP', () => {
  const S: Record<string, any> = {};
  it('validates input at the boundary', async () => {
    const dept = (await call('coordinator.a', 'GET', '/api/v1/lookups')).body.departments.find((d: any) => d.code === 'LAW');
    S.law = dept.id;
    expect((await call('coordinator.a', 'POST', '/api/v1/engagements', { company: { name: 'EY' } })).status).toBe(422);
    expect((await call('coordinator.a', 'POST', '/api/v1/engagements', { company: { name: 'EY' }, departmentId: 'nope', contact: { name: 'x' } })).status).toBe(422);
    expect((await call('coordinator.a', 'POST', '/api/v1/engagements', { company: { name: 'EY' }, departmentId: dept.id, contact: { name: 'x', email: 'bad' } })).status).toBe(422);
  });
  it('only a holder of createLead can create; creation is idempotent with a key', async () => {
    const body = { company: { name: 'EY', industry: 'professional_services', hqCity: 'Gurugram' }, departmentId: S.law, summary: 'Law associates', contact: { name: 'Recruiter', email: 'r@ey.example' } };
    expect((await call('team.lead.1', 'POST', '/api/v1/engagements', body)).status).toBe(403);
    const k = { 'idempotency-key': 'key-ey-0001-abcdef' };
    const r1 = await call('coordinator.a', 'POST', '/api/v1/engagements', body, k);
    const r2 = await call('coordinator.a', 'POST', '/api/v1/engagements', body, k);
    expect(r1.status).toBe(201); expect(r2.status).toBe(201); expect(r2.body.id).toBe(r1.body.id); expect(r2.headers['idempotent-replay']).toBe('true');
    S.ey = r1.body;
    const dup = await call('coordinator.b', 'POST', '/api/v1/engagements', body);
    expect(dup.status).toBe(409); expect(dup.body.error.code).toBe('DUPLICATE_ENGAGEMENT');
    expect(JSON.stringify(dup.body)).not.toContain(S.ey.id);
  });
  it('submit, approve, confirm, request, convert, complete, review and publish', async () => {
    const id = S.ey.id;
    expect((await call('coordinator.a', 'POST', `/api/v1/engagements/${id}/submit`)).status).toBe(200);
    expect((await call('coordinator.a', 'POST', `/api/v1/engagements/${id}/approve`)).status).toBe(403);
    expect((await call('team.lead.1', 'POST', `/api/v1/engagements/${id}/return`, {})).status).toBe(422);
    expect((await call('team.lead.1', 'POST', `/api/v1/engagements/${id}/approve`)).status).toBe(200);
    expect((await call('coordinator.a', 'POST', `/api/v1/engagements/${id}/conversion-request`, { roles: 'Associate', openings: 2 })).status).toBe(409);
    const det = (await call('coordinator.a', 'GET', `/api/v1/engagements/${id}`)).body;
    expect(det.approvals.map((a: any) => a.action)).toEqual(['submit', 'approve']);
    expect((await call('coordinator.a', 'POST', `/api/v1/engagements/${id}/confirmation`, { confirmedOn: '2026-12-18', contactId: det.contacts[0].id, mode: 'Email', details: 'Confirmed in writing.' })).status).toBe(200);
    expect((await call('coordinator.a', 'POST', `/api/v1/engagements/${id}/conversion-request`, { roles: 'Associate', openings: 2 })).status).toBe(200);
    expect((await call('coordinator.a', 'POST', `/api/v1/engagements/${id}/convert`, {})).status).toBe(403);
    const opp = await call('team.lead.1', 'POST', `/api/v1/engagements/${id}/convert`, { opportunity: { title: 'Legal Associate' } });
    expect(opp.status).toBe(201); S.opp = opp.body;
    const sub = await call('team.lead.1', 'POST', `/api/v1/opportunities/${S.opp.id}/submit`);
    expect(sub.status).toBe(422); expect(sub.body.error.detail.missing).toContain('jd');
    const deadline = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const courses = (await call('team.lead.1', 'GET', '/api/v1/lookups')).body.departments.find((d: any) => d.code === 'LAW').courses.map((c: any) => c.id);
    expect((await call('team.lead.1', 'PATCH', `/api/v1/opportunities/${S.opp.id}`, { jd: 'JD text', location: 'Gurugram', compensationLabel: '9 LPA', openings: 2, deadline, departmentIds: [S.law], courseIds: courses, minCgpa: 7, class10Min: 70, class12Min: 70, maxActiveBacklogs: 0, maxHistoricalBacklogs: 1, graduationYear: 2027, requiredSkills: ['Legal Research'] })).status).toBe(200);
    expect((await call('team.lead.1', 'POST', `/api/v1/opportunities/${S.opp.id}/submit`)).status).toBe(200);
    expect((await call('team.lead.1', 'POST', `/api/v1/opportunities/${S.opp.id}/review`, { action: 'approve' })).status).toBe(403);
    expect((await call('manager.test', 'POST', `/api/v1/opportunities/${S.opp.id}/review`, { action: 'approve' })).status).toBe(200);
  });
  it('students see only published opportunities with a whitelisted shape; apply rules hold', async () => {
    const list = (await call('ananya.verma', 'GET', '/api/v1/student/opportunities')).body.items;
    const o = list.find((x: any) => x.id === S.opp.id);
    expect(o.eligible).toBe(true);
    expect(JSON.stringify(list)).not.toMatch(/engagement|ownerId|owner_id|teamId/i);
    expect((await call('rohan.kapoor', 'POST', `/api/v1/student/opportunities/${S.opp.id}/apply`, {})).status).toBe(409);
    expect((await call('rohan.kapoor', 'POST', `/api/v1/student/opportunities/${S.opp.id}/apply`, {})).body.error.code).toBe('NOT_ELIGIBLE');
    expect((await call('ishita.bansal', 'POST', `/api/v1/student/opportunities/${S.opp.id}/apply`, {})).body.error.code).toBe('MISSING_DOCUMENTS');
    const [a, b] = await Promise.all([call('ananya.verma', 'POST', `/api/v1/student/opportunities/${S.opp.id}/apply`, {}), call('ananya.verma', 'POST', `/api/v1/student/opportunities/${S.opp.id}/apply`, {})]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const draftOpp = await call('ananya.verma', 'GET', `/api/v1/student/opportunities/00000000-0000-4000-8000-000000000999`);
    expect(draftOpp.status).toBe(404);
  });
});

describe('documents', () => {
  const multipart = (name: string, type: string, content: Buffer, docType = 'resume') => {
    const b = '----b' + Date.now();
    const parts = [Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="docType"\r\n\r\n${docType}\r\n`), Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`), content, Buffer.from(`\r\n--${b}--\r\n`)];
    return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
  };
  it('rejects non-PDF content even when labelled as PDF, and oversized files', async () => {
    const tok = await tokenFor('neha.gupta');
    const bad = multipart('x.pdf', 'application/pdf', Buffer.from('MZ not a pdf at all'));
    expect((await app.inject({ method: 'POST', url: '/api/v1/student/documents', payload: bad.payload, headers: { ...bad.headers, authorization: tok } })).statusCode).toBe(422);
    const big = multipart('big.pdf', 'application/pdf', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 10)]));
    expect([413, 422]).toContain((await app.inject({ method: 'POST', url: '/api/v1/student/documents', payload: big.payload, headers: { ...big.headers, authorization: tok } })).statusCode);
  });
  it('stores a PDF privately and returns a 60 second signed URL only to the owner', async () => {
    const tok = await tokenFor('neha.gupta');
    const ok = multipart('Neha Resume.pdf', 'application/pdf', Buffer.from('%PDF-1.4\n%synthetic\n%%EOF'));
    const up = await app.inject({ method: 'POST', url: '/api/v1/student/documents', payload: ok.payload, headers: { ...ok.headers, authorization: tok } });
    expect(up.statusCode).toBe(201);
    const url = await app.inject({ method: 'GET', url: `/api/v1/student/documents/${up.json().id}/url`, headers: { authorization: tok } });
    expect(url.json().expiresInSeconds).toBe(60);
    const u = new URL(url.json().url);
    expect((await app.inject({ method: 'GET', url: u.pathname + u.search })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: u.pathname + u.search.replace(/sig=(.)/, (_m, c) => `sig=${c === '0' ? '1' : '0'}`) })).statusCode).toBe(403);
    expect((await call('aditya.singh', 'GET', `/api/v1/student/documents/${up.json().id}/url`)).status).toBe(404);
  });
});

describe('admin and rate limits', () => {
  it('admin endpoints require the matching permission', async () => {
    for (const who of ['manager.test', 'team.lead.1', 'coordinator.a']) expect((await call(who, 'GET', '/api/v1/admin/users')).status, who).toBe(403);
    expect((await call('somya.sharma', 'GET', '/api/v1/admin/users')).body.items).toHaveLength(9);
    expect((await call('manager.test', 'GET', '/api/v1/admin/audit')).status).toBe(200);          // viewManagement
    expect((await call('coordinator.a', 'GET', '/api/v1/admin/audit')).status).toBe(403);
    expect((await call('manager.test', 'PUT', '/api/v1/admin/permissions', { role: 'coordinator', key: 'createLead', allowed: false })).status).toBe(403);
    expect((await call('somya.sharma', 'PUT', '/api/v1/admin/permissions', { role: 'superadmin', key: 'manageUsers', allowed: false })).status).toBe(409);
  });
  it('audit export is CSV, escapes formula cells, and is itself audited', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/admin/audit/export', headers: { authorization: await tokenFor('somya.sharma') } });
    expect(r.headers['content-type']).toContain('text/csv');
    const log = (await call('somya.sharma', 'GET', '/api/v1/admin/audit?action=audit.export')).body.items;
    expect(log.length).toBeGreaterThan(0);
  });
  it('the duplicate check is rate limited to slow existence probing', async () => {
    const law = (await call('coordinator.c', 'GET', '/api/v1/lookups')).body.departments[0].id;
    let limited = 0;
    for (let i = 0; i < 25; i++) { const r = await call('coordinator.c', 'POST', '/api/v1/companies/duplicate-check', { companyName: 'Probe ' + i, departmentId: law }); if (r.status === 429) limited++; }
    expect(limited).toBeGreaterThan(0);
  });
  it('slack resolve-user links by email and refuses a second Slack identity', async () => {
    const somya = (await call('somya.sharma', 'GET', '/api/v1/me')).body.id;
    const auth = { authorization: signServiceCredential(cfg.SLACK_SERVICE_SECRET!, somya), 'x-acting-user': somya };
    const ok = await call(null, 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId: 'U0TEST001', email: 'coordinator.a@placement-test.example' }, auth);
    expect(ok.status).toBe(200); expect(ok.body.role).toBe('coordinator');
    expect((await call(null, 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId: 'U0TEST002', email: 'coordinator.a@placement-test.example' }, auth)).status).toBe(404);
    expect((await call('somya.sharma', 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId: 'U0TEST003', email: 'x@y.example' })).status).toBe(403);
    // The gateway (nil) identity works for resolve-user only, never for data routes, and never without a valid signature.
    const NIL = '00000000-0000-0000-0000-000000000000';
    const gw = { authorization: signServiceCredential(cfg.SLACK_SERVICE_SECRET!, NIL), 'x-acting-user': NIL };
    expect((await call(null, 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId: 'U0TEST004', email: 'coordinator.b@placement-test.example' }, gw)).status).toBe(200);
    expect((await call(null, 'GET', '/api/v1/engagements', undefined, gw)).status).toBe(401);
    expect((await call(null, 'GET', '/api/v1/me', undefined, gw)).status).toBe(401);
    expect((await call(null, 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId: 'U0TEST005', email: 'coordinator.d@placement-test.example' }, { authorization: 'Service 1.' + 'a'.repeat(64), 'x-acting-user': NIL })).status).toBe(401);
  });
});

describe('placement drive rounds over HTTP', () => {
  it('runs a two-round drive from setup to final selection; students see only their own rounds', async () => {
    const opp = (await pool.query(`select id from app.opportunities where code = 'OPP-101'`)).rows[0].id;
    const emails = (await pool.query(`select s.email from app.applications a join app.students s on s.id = a.student_id where a.opportunity_id = $1 and a.outcome = 'active' order by s.university_id`, [opp])).rows.map((r) => String(r.email).replace('@placement-test.example', ''));
    expect((await call('manager.test', 'POST', `/api/v1/opportunities/${opp}/rounds`, { name: 'Test' })).status).toBe(403);
    expect((await call('ananya.verma', 'POST', `/api/v1/opportunities/${opp}/rounds`, { name: 'Test' })).status).toBe(403);
    expect((await call('coordinator.a', 'POST', `/api/v1/opportunities/${opp}/rounds`, { name: '' })).status).toBe(422);
    const r1 = (await call('coordinator.a', 'POST', `/api/v1/opportunities/${opp}/rounds`, { name: 'Aptitude', kind: 'aptitude', scheduledAt: '2027-02-01T04:30:00Z', venue: 'Hall A' })).body;
    const r2 = (await call('coordinator.a', 'POST', `/api/v1/opportunities/${opp}/rounds`, { name: 'Interview', kind: 'hr' })).body;
    expect((await call(emails[0], 'GET', '/api/v1/student/drive-rounds')).body.items).toEqual([]);
    expect((await call('coordinator.a', 'POST', `/api/v1/rounds/${r1.id}/open`)).body.participants).toBe(emails.length);
    const seen = (await call(emails[0], 'GET', '/api/v1/student/drive-rounds')).body.items;
    expect(seen[0].rounds).toHaveLength(1);
    const view = (await call('coordinator.a', 'GET', `/api/v1/opportunities/${opp}/rounds`)).body;
    const ids_ = view.rounds[0].participants.map((p: any) => p.applicationId);
    const winner = ids_[0];
    await call('coordinator.a', 'POST', `/api/v1/rounds/${r1.id}/attendance`, { entries: ids_.map((i: string) => ({ applicationId: i, attended: true })) });
    expect((await call('coordinator.a', 'POST', `/api/v1/rounds/${r1.id}/complete`)).body.error.code).toBe('RESULTS_PENDING');
    await call('coordinator.a', 'POST', `/api/v1/rounds/${r1.id}/results`, { entries: ids_.map((i: string) => ({ applicationId: i, result: i === winner ? 'passed' : 'failed' })) });
    expect((await call('coordinator.a', 'POST', `/api/v1/rounds/${r1.id}/complete`)).body).toMatchObject({ passed: 1 });
    await call('coordinator.a', 'POST', `/api/v1/rounds/${r2.id}/open`);
    await call('coordinator.a', 'POST', `/api/v1/rounds/${r2.id}/attendance`, { entries: [{ applicationId: winner, attended: true }] });
    await call('coordinator.a', 'POST', `/api/v1/rounds/${r2.id}/results`, { entries: [{ applicationId: winner, result: 'passed' }] });
    await call('coordinator.a', 'POST', `/api/v1/rounds/${r2.id}/complete`);
    expect((await call('manager.test', 'POST', `/api/v1/opportunities/${opp}/finalize`, { applicationIds: [winner] })).status).toBe(403);
    expect((await call('coordinator.a', 'POST', `/api/v1/opportunities/${opp}/finalize`, { applicationIds: [winner] })).body).toEqual({ selected: 1, notSelected: 0 });
    const stage = (await pool.query(`select current_stage from app.applications where id = $1`, [winner])).rows[0].current_stage;
    expect(stage).toBe(5);
  });
});

describe('student administration and CSV exports', () => {
  it('the directory is limited to the Super Admin and the Manager; coordinators, Team Leads and students are refused', async () => {
    const all = await call('somya.sharma', 'GET', '/api/v1/admin/students');
    expect(all.status).toBe(200); expect(all.body.items).toHaveLength(14);
    expect((await call('manager.test', 'GET', '/api/v1/admin/students?q=law')).body.items.length).toBeGreaterThan(0);
    expect((await call('coordinator.a', 'GET', '/api/v1/admin/students')).status).toBe(403);
    expect((await call('team.lead.1', 'GET', '/api/v1/admin/students')).status).toBe(403);
    expect((await call('ananya.verma', 'GET', '/api/v1/admin/students')).status).toBe(403);
    expect((await call('somya.sharma', 'GET', '/api/v1/admin/students?status=banana')).status).toBe(422);
    expect((await call('somya.sharma', 'GET', '/api/v1/admin/students/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
  it('a deactivated student cannot use the API; reactivating restores access; the Manager cannot change status', async () => {
    const id = (await call('somya.sharma', 'GET', '/api/v1/admin/students?q=pooja')).body.items[0].id;
    expect((await call('manager.test', 'POST', `/api/v1/admin/students/${id}/status`, { status: 'inactive' })).status).toBe(403);
    expect((await call('pooja.yadav', 'GET', '/api/v1/student/dashboard')).status).toBe(200);
    expect((await call('somya.sharma', 'POST', `/api/v1/admin/students/${id}/status`, { status: 'inactive' })).status).toBe(200);
    expect((await call('pooja.yadav', 'GET', '/api/v1/student/dashboard')).status).toBe(401);
    expect((await call('somya.sharma', 'POST', `/api/v1/admin/students/${id}/status`, { status: 'active' })).status).toBe(200);
    expect((await call('pooja.yadav', 'GET', '/api/v1/student/dashboard')).status).toBe(200);
    expect((await call('somya.sharma', 'POST', `/api/v1/admin/students/${id}/status`, { status: 'sleeping' })).status).toBe(422);
  });
  it('exports are CSV with the caller\'s own scope, are audited, and neutralise spreadsheet formulas', async () => {
    const mine = await call('coordinator.a', 'GET', '/api/v1/exports/leads');
    expect(mine.status).toBe(200); expect(mine.headers['content-type']).toMatch(/text\/csv/); expect(mine.headers['content-disposition']).toMatch(/attachment; filename="leads-\d{4}-\d{2}-\d{2}\.csv"/);
    const everyone = await call('manager.test', 'GET', '/api/v1/exports/leads');
    const lines = (t: string) => t.trim().split('\r\n').length - 1;
    expect(lines(mine.body)).toBeGreaterThan(0); expect(lines(mine.body)).toBeLessThan(lines(everyone.body));
    expect(mine.body.split('\r\n')[0]).toBe('"Lead","Company","Department","Owner","Team","Approval","Status","Conversion","Source","Primary recruiter","Submitted","Created"');
    const stu = await call('somya.sharma', 'GET', '/api/v1/exports/students?q=tec');
    expect(stu.status).toBe(200); expect(lines(stu.body)).toBe(6); expect(stu.body).not.toMatch(/storage|resume/i);
    expect((await call('coordinator.a', 'GET', '/api/v1/exports/students')).status).toBe(403);
    expect((await call('ananya.verma', 'GET', '/api/v1/exports/leads')).status).toBe(403);
    const { toCsv } = await import('../src/csv');
    expect(toCsv([{ key: 'a', label: 'A' }], [{ a: '=HYPERLINK("x")' }, { a: '+1' }, { a: '-1' }, { a: '@x' }, { a: 'say "hi", ok' }])).toBe('"A"\r\n"\'=HYPERLINK(""x"")"\r\n"\'+1"\r\n"\'-1"\r\n"\'@x"\r\n"say ""hi"", ok"\r\n');
    const audit = await call('somya.sharma', 'GET', '/api/v1/admin/audit?q=export.&limit=50');
    const actions = (audit.body.items as any[]).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['export.leads', 'export.students']));
  });
  it('applicant exports respect opportunity scope and give identical answers for missing and hidden opportunities', async () => {
    const opp = (await pool.query(`select id from app.opportunities where code = 'OPP-101'`)).rows[0].id;
    const ok = await call('coordinator.a', 'GET', `/api/v1/exports/applicants?opportunityId=${opp}`);
    const n = Number((await pool.query(`select count(*)::int n from app.applications where opportunity_id = $1`, [opp])).rows[0].n);
    expect(ok.status).toBe(200); expect(ok.body.trim().split('\r\n').length).toBe(n + 1);   // header plus one row per application
    const hidden = await call('coordinator.b', 'GET', `/api/v1/exports/applicants?opportunityId=${opp}`);
    const missing = await call('coordinator.b', 'GET', `/api/v1/exports/applicants?opportunityId=00000000-0000-4000-8000-000000000000`);
    expect(hidden.status).toBe(404); expect(hidden.body.error).toEqual(missing.body.error);
    expect((await call('coordinator.a', 'GET', '/api/v1/exports/applicants')).status).toBe(422);
  });
  it('drive round exports list attendance and results, respect scope, and are audited', async () => {
    const opp = (await pool.query(`select id from app.opportunities where code = 'OPP-101'`)).rows[0].id;
    const n = Number((await pool.query(`select count(*)::int n from app.drive_round_participants p join app.drive_rounds r on r.id = p.round_id join app.drives d on d.id = r.drive_id where d.opportunity_id = $1`, [opp])).rows[0].n);
    const ok = await call('coordinator.a', 'GET', `/api/v1/exports/drive-rounds?opportunityId=${opp}`);
    expect(ok.status).toBe(200); expect(ok.body.trim().split('\r\n').length).toBe(n + 1);
    expect(ok.body.split('\r\n')[0]).toBe('"Round","Round name","Kind","Scheduled","Venue","Round status","University ID","Student","Attended","Result"');
    expect((await call('manager.test', 'GET', `/api/v1/exports/drive-rounds?opportunityId=${opp}`)).status).toBe(200);
    const hidden = await call('coordinator.b', 'GET', `/api/v1/exports/drive-rounds?opportunityId=${opp}`);
    expect(hidden.status).toBe(404);
    expect((await call('ananya.verma', 'GET', `/api/v1/exports/drive-rounds?opportunityId=${opp}`)).status).toBe(403);
    expect(((await call('somya.sharma', 'GET', '/api/v1/admin/audit?q=export.drive-rounds')).body.items as any[]).length).toBe(2);
  });
});

describe('concurrent writes', () => {
  it('ten simultaneous applications by one student create exactly one application', async () => {
    let who = '', opp: any;
    for (const c of ['vikram.chauhan', 'sneha.reddy', 'aditya.singh', 'pooja.yadav', 'arjun.malhotra', 'neha.gupta']) { opp = (await call(c, 'GET', '/api/v1/student/dashboard')).body.eligibleOpportunities?.[0]; if (opp) { who = c; break; } }
    expect(opp, 'seed should leave some student with an eligible, unapplied opportunity').toBeTruthy();
    const results = await Promise.all(Array.from({ length: 10 }, () => call(who, 'POST', `/api/v1/student/opportunities/${opp.id}/apply`, {})));
    expect(results.filter((r) => r.status < 300)).toHaveLength(1);
    expect(results.filter((r) => r.status >= 300).every((r) => r.status === 409)).toBe(true);
    const n = (await pool.query(`select count(*)::int n from app.applications a join app.students s on s.id = a.student_id where s.email = $1 and a.opportunity_id = $2`, [`${who}@placement-test.example`, opp.id])).rows[0].n;
    expect(n).toBe(1);
  });
  it('simultaneous approvals of one lead by the Team Lead and the Super Admin record a single decision', async () => {
    const lead = (await pool.query(`select e.id from app.engagements e where e.approval = 'pending_approval' limit 1`)).rows[0];
    expect(lead, 'seed should hold a lead awaiting approval').toBeTruthy();
    const rs = await Promise.all([call('team.lead.1', 'POST', `/api/v1/engagements/${lead.id}/approve`), call('team.lead.2', 'POST', `/api/v1/engagements/${lead.id}/approve`), call('somya.sharma', 'POST', `/api/v1/engagements/${lead.id}/approve`), call('team.lead.1', 'POST', `/api/v1/engagements/${lead.id}/approve`)]);
    expect(rs.filter((r) => r.status < 300).length).toBeGreaterThanOrEqual(1);
    expect(rs.every((r) => [200, 201, 204, 404, 409].includes(r.status)), JSON.stringify(rs.map((r) => r.status))).toBe(true);
    const n = (await pool.query(`select count(*)::int n from app.audit_events where action = 'lead.approve' and target_id = $1`, [lead.id])).rows[0].n;
    expect(n).toBe(1);
  });
});

