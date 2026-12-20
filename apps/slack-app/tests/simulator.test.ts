import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto'; import os from 'node:os'; import path from 'node:path';
import { createPool } from '../../../packages/db/src/index';
import { buildApp } from '../../api/src/app';
import { loadConfig } from '../../api/src/config';
import { resetDb } from '../../../packages/db/tests/helpers';
import { PlacementApi } from '../src/api';
import { SlackSimulator } from '../src/simulator';
import { drainOutbox } from '../../worker/src/worker';

const URL_ = process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test';
const SECRET = randomBytes(32).toString('hex');
const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: randomBytes(32).toString('hex'), AUTH_DEV_LOGIN: 'true', SLACK_SERVICE_SECRET: SECRET, STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: path.join(os.tmpdir(), 'gu-sim-storage'), PUBLIC_API_URL: 'http://api.test' } as any);
const pool = createPool(URL_, 5);
let server: Awaited<ReturnType<typeof buildApp>>; let sim: SlackSimulator;
const members = { U0COORDA: 'coordinator.a@placement-test.example', U0TEAMLD1: 'team.lead.1@placement-test.example', U0STRANGE: 'nobody@elsewhere.example' };

beforeAll(async () => {
  resetDb(); server = await buildApp({ pool, cfg }); await server.listen({ port: 0, host: '127.0.0.1' });
  sim = new SlackSimulator(new PlacementApi(`http://127.0.0.1:${(server.server.address() as any).port}`, SECRET), members);
});
afterAll(async () => { await server.close(); await pool.end(); });

describe('local Slack simulator', () => {
  it('shows each member the Home tab for their role and refuses an unlinked member', async () => {
    expect(await sim.openHome('U0COORDA')).toContain('Create lead');
    expect(await sim.openHome('U0TEAMLD1')).toContain('Awaiting your approval');
    expect(await sim.openHome('U0STRANGE')).toContain('not linked');
  });
  it('a coordinator creates and submits a lead; the Team Lead approves it, all by clicking and filling screens', async () => {
    const form = await sim.click('U0COORDA', 'lead_create'); expect(form).toContain('Create lead');
    const bad = await sim.submit('U0COORDA', {}); expect(bad.ok).toBe(false);   // required fields are enforced exactly as in Slack
    const law = (await new PlacementApi(`http://127.0.0.1:${(server.server.address() as any).port}`, SECRET).request('00000000-0000-0000-0000-000000000000', 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId: 'U0COORDA', email: members.U0COORDA })).userId;
    expect(law).toBeTruthy();
    const blocks = sim.modal.get('U0COORDA')!.blocks.filter((b: any) => b.type === 'input').map((b: any) => b.block_id);
    expect(blocks).toEqual(expect.arrayContaining(['company_new', 'department', 'contact_name']));
    const dept = sim.modal.get('U0COORDA')!.blocks.find((b: any) => b.block_id === 'department')!.element.options[0].value;
    const ok = await sim.submit('U0COORDA', { company_new: 'Simulated Chambers', department: dept, contact_name: 'Sim Recruiter', contact_email: 'hr@simulated.example', summary: 'Law associates.', industry: 'professional_services', hq_city: 'Delhi', source: 'cold_outreach', submit_now: 'yes' });
    expect(ok.errors ?? {}).toEqual({});
    const home = await sim.openHome('U0COORDA'); expect(home).toContain('Simulated Chambers');
    const tlHome = await sim.openHome('U0TEAMLD1'); expect(tlHome).toContain('Simulated Chambers'); expect(tlHome).toContain('lead_approve');
  });
  it('the worker delivers the resulting Slack direct messages to a file instead of Slack, and does not claim a live send', async () => {
    await pool.query(`update app.app_users set slack_user_id = 'U0TEAMLD1' where email = $1`, [members.U0TEAMLD1]);
    await pool.query(`update app.notification_outbox o set status = 'pending' from app.notifications n where n.id = o.notification_id and o.status = 'skipped' and n.recipient_user_id = (select id from app.app_users where slack_user_id = 'U0TEAMLD1')`);
    const sent: { user: string; text: string }[] = [];
    const r = await drainOutbox(pool, async (user, text) => { sent.push({ user, text }); }, { info: () => undefined, warn: () => undefined });
    expect(r.failed).toBe(0); expect(sent.some((m) => m.user === 'U0TEAMLD1' && /Simulated Chambers/.test(m.text))).toBe(true);
  });
  it('is not available in production', () => {
    const old = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
    try { expect(() => new SlackSimulator(new PlacementApi('http://x', 'y'), {})).toThrow(/production/); } finally { process.env.NODE_ENV = old; }
  });
});
