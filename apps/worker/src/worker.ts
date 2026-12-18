import type pg from 'pg';

export type Sender = (slackUserId: string, text: string) => Promise<void>;
export type Log = { info(m: string): void; warn(m: string): void };

/** Sends one batch of pending Slack direct messages. Failures back off exponentially and stop after five attempts. */
export async function drainOutbox(pool: pg.Pool, send: Sender | null, log: Log, limit = 20): Promise<{ sent: number; failed: number; skipped: boolean }> {
  if (!send) { log.warn('BLOCKED: no Slack bot token configured. Slack direct messages stay pending.'); return { sent: 0, failed: 0, skipped: true }; }
  const { rows } = await pool.query('select * from app.fn_claim_outbox($1)', [limit]);
  let sent = 0, failed = 0;
  for (const r of rows) {
    try {
      if (!r.slack_user_id) throw new Error('recipient is not linked to Slack');
      await send(r.slack_user_id, r.body); await pool.query('select app.fn_outbox_result($1, true)', [r.id]); sent++;
    } catch (e) {
      await pool.query('select app.fn_outbox_result($1, false, $2)', [r.id, String((e as Error).message ?? e)]); failed++;
    }
  }
  if (rows.length) log.info(`outbox: ${sent} sent, ${failed} failed`);
  return { sent, failed, skipped: false };
}

export async function sendReminders(pool: pg.Pool, log: Log): Promise<number> {
  const { rows } = await pool.query('select app.fn_send_deadline_reminders() as n'); const n = rows[0].n as number;
  if (n) log.info(`deadline reminders: ${n} created`); return n;
}
