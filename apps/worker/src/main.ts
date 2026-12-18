import pg from 'pg';
import { WebClient } from '@slack/web-api';
import { drainOutbox, sendReminders, type Sender } from './worker.js';

const url = process.env.DATABASE_URL; if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: url, max: 3 });
const log = { info: (m: string) => console.log(new Date().toISOString(), m), warn: (m: string) => console.warn(new Date().toISOString(), m) };
const token = process.env.SLACK_BOT_TOKEN;
const slack = token ? new WebClient(token) : null;
const send: Sender | null = slack ? async (user, text) => { await slack.chat.postMessage({ channel: user, text }); } : null;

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
