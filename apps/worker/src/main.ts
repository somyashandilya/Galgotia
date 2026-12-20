import pg from 'pg';
import { WebClient } from '@slack/web-api';
import { drainOutbox, sendReminders, type Sender } from './worker.js';

const url = process.env.DATABASE_URL; if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: url, max: 3 });
const log = { info: (m: string) => console.log(new Date().toISOString(), m), warn: (m: string) => console.warn(new Date().toISOString(), m) };
const token = process.env.SLACK_BOT_TOKEN;
const slack = token ? new WebClient(token) : null;
let send: Sender | null = slack ? async (user, text) => { await slack.chat.postMessage({ channel: user, text }); } : null;
// Local development only: with no bot token, SLACK_SINK=file appends each direct message to a file instead of sending it.
// Delivery to the real Slack workspace is still unverified until a bot token is configured. Refused in production.
if (!send && process.env.SLACK_SINK === 'file') {
  if (process.env.NODE_ENV === 'production') throw new Error('SLACK_SINK must not be used in production');
  const file = process.env.SLACK_SINK_FILE ?? '.data/slack-sink.jsonl';
  const { mkdirSync, appendFileSync } = await import('node:fs'); const { dirname } = await import('node:path');
  mkdirSync(dirname(file), { recursive: true });
  send = async (user, text) => { appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), user, text }) + '\n'); };
  log.info(`Slack sink enabled: messages are written to ${file}, not sent to Slack`);
}

let stopping = false;
const stop = () => { stopping = true; }; process.on('SIGTERM', stop); process.on('SIGINT', stop);
let lastReminder = 0;
while (!stopping) {
  try {
    await drainOutbox(pool, send, log);
    if (Date.now() - lastReminder > 15 * 60_000) { await sendReminders(pool, log); lastReminder = Date.now(); }
  } catch (e) { log.warn(`cycle failed: ${(e as Error).message}`); }
  await new Promise((r) => setTimeout(r, 10_000));
}
await pool.end();
