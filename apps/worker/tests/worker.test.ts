import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetDb, pool, staff, fn, asService, deptId, COORD, TL1 } from '../../../packages/db/tests/helpers';
import { drainOutbox, sendReminders } from '../src/worker';

const log = { info() {}, warn() {} };
const lead = (name: string, law: string) => ({ company: { name, industry: 'professional_services', hqCity: 'Gurugram' }, departmentId: law, summary: 'Associates', contact: { name: 'R', email: 'r@x.example' }, submit: true });
const q = (sql: string, v: unknown[] = []) => asService(pool, (c) => c.query(sql, v)).then((r) => r.rows);

beforeAll(() => { resetDb(); });
afterAll(async () => { await pool.end(); });

describe('Slack outbox', () => {
  it('stays pending and reports BLOCKED when no Slack token is configured', async () => {
    await q(`update app.app_users set slack_user_id = 'U0TEAMLD1' where email = 'team.lead.1@placement-test.example'`);
    const a = await staff(COORD.A); const law = await deptId('LAW');
    await fn(a, 'fn_create_engagement', [lead('EY', law)]);
    const pending = await q(`select count(*)::int n from app.notification_outbox where status = 'pending'`); expect(pending[0].n).toBeGreaterThan(0);
    const r = await drainOutbox(pool, null, log); expect(r.skipped).toBe(true);
    expect((await q(`select count(*)::int n from app.notification_outbox where status = 'pending'`))[0].n).toBe(pending[0].n);
  });
  it('delivers to the linked Slack member exactly once and marks it sent', async () => {
    const sent: [string, string][] = [];
    const r = await drainOutbox(pool, async (u, t) => { sent.push([u, t]); }, log);
    expect(r.sent).toBeGreaterThan(0); expect(sent.every(([u]) => u === 'U0TEAMLD1')).toBe(true); expect(sent[0]![1]).toMatch(/EY/);
    expect((await drainOutbox(pool, async () => { throw new Error('should not resend'); }, log)).sent).toBe(0);
  });
  it('retries failures with backoff and gives up after five attempts', async () => {
    const a = await staff(COORD.A); const law = await deptId('LAW');
    const e = await fn(a, 'fn_create_engagement', [lead('Zeta Advisory', law)]);
    void e;
    for (let i = 0; i < 5; i++) {
      await q(`update app.notification_outbox set next_attempt_at = now() where status = 'pending'`);
      await drainOutbox(pool, async () => { throw new Error('slack is down'); }, log);
    }
    const rows = await q(`select status, attempts, last_error from app.notification_outbox where last_error is not null order by created_at desc limit 1`);
    expect(rows[0].status).toBe('failed'); expect(rows[0].attempts).toBe(5); expect(rows[0].last_error).toContain('slack is down');
  });
  it('does not claim a message that another worker is already holding', async () => {
    const a = await staff(COORD.A); const law = await deptId('LAW');
    await fn(a, 'fn_create_engagement', [lead('Omega Legal', law)]);
    const first = await q(`select * from app.fn_claim_outbox(50)`); expect(first.length).toBeGreaterThan(0);
    expect((await q(`select * from app.fn_claim_outbox(50)`)).length).toBe(0);   // claimed rows are pushed back two minutes
  });
});

describe('deadline reminders', () => {
  it('reminds only eligible students who have not applied, once, N days before the deadline', async () => {
    await q(`update app.opportunities set deadline = app.today_ist() + 3 where code = 'OPP-102'`);
    const n1 = await sendReminders(pool, log); expect(n1).toBeGreaterThan(0);
    const rows = await q(`select s.university_id, n.body from app.notifications n join app.students s on s.id = n.recipient_student_id where n.kind = 'student.deadline_reminder'`);
    const eligible = await q(`select s.university_id from app.students s, app.opportunities o where o.code = 'OPP-102' and (app._eligibility(s.id, o.id) ->> 'eligible')::boolean and not exists (select 1 from app.applications a where a.student_id = s.id and a.opportunity_id = o.id)`);
    expect(rows.map((r) => r.university_id).sort()).toEqual(eligible.map((r) => r.university_id).sort());
    expect(await sendReminders(pool, log)).toBe(0);   // no duplicates
    await q(`update app.opportunities set deadline = app.today_ist() + 10 where code = 'OPP-102'`);
  });
  it('the worker functions are not callable by signed-in users', async () => {
    const { codeOf } = await import('../../../packages/db/tests/helpers');
    expect(await codeOf(fn(await staff(TL1), 'fn_send_deadline_reminders'))).not.toBe('OK');
    expect(await codeOf(fn(await staff(TL1), 'fn_claim_outbox'))).not.toBe('OK');
  });
});
