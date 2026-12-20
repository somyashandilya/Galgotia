import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { resetDb, pool, asService } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

// Functions that change state but deliberately write no audit event. Each needs a reason. Adding a new mutating
// function without an audit call makes the test below fail until it is audited or listed here with a reason.
const NOT_AUDITED: Record<string, string> = {
  fn_claim_outbox: 'worker: claims queued Slack messages; no business state changes',
  fn_outbox_result: 'worker: records delivery success or failure of a queued message',
  fn_send_deadline_reminders: 'worker: creates reminder notifications only',
  fn_mark_notifications_read: 'a user marking their own notifications read',
};

describe('audit completeness', () => {
  it('every function that can change data writes an audit event, or is listed with a reason', async () => {
    const r = await asService(pool, (c) => c.query(`select p.proname as name, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app' and p.provolatile = 'v'`));
    const bySrc = new Map<string, string>(r.rows.map((x) => [x.name, x.src]));
    const audits = (name: string, seen = new Set<string>()): boolean => {
      const src = bySrc.get(name); if (!src || seen.has(name)) return false; seen.add(name);
      if (/app\._audit\(/.test(src)) return true;
      return [...src.matchAll(/app\.(_[a-z_]+)\(/g)].some((m) => audits(m[1]!, seen));   // a function may delegate to an audited core
    };
    const mutating = [...bySrc.keys()].filter((n) => n.startsWith('fn_'));
    expect(mutating.length).toBeGreaterThan(40);
    const unaudited = mutating.filter((n) => !audits(n) && !(n in NOT_AUDITED)).sort();
    expect(unaudited).toEqual([]);
    // A reason that no longer applies must be removed.
    expect(Object.keys(NOT_AUDITED).filter((n) => audits(n))).toEqual([]);
    expect(Object.keys(NOT_AUDITED).filter((n) => !bySrc.has(n))).toEqual([]);
  });
  it('audit events cannot be changed or removed, even by a caller who somehow reaches the table', async () => {
    await expect(asService(pool, (c) => c.query(`update app.audit_events set action = 'x'`))).rejects.toMatchObject({ message: 'AUDIT_IMMUTABLE' });
    await expect(asService(pool, (c) => c.query(`delete from app.audit_events`))).rejects.toMatchObject({ message: 'AUDIT_IMMUTABLE' });
  });
});
