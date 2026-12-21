#!/usr/bin/env node
// One-command local startup: database check, migrate and seed when the database is new, then API, worker,
// Student Portal and Admin Console. Local only: it refuses non-local databases and production mode.
//
//   pnpm dev:all              start everything (creates and seeds gu_dev if it does not exist)
//   pnpm dev:all --reset      drop and recreate the local database from migrations and seed first
//   pnpm dev:all --check      verify prerequisites and exit
//   pnpm dev:all --background start everything detached (log: .data/dev-all.log), return when it is ready
//   pnpm dev:stop             stop a running instance (same as Ctrl-C in the foreground)
//
// Environment: DATABASE_URL (default postgresql://postgres@127.0.0.1:5432/gu_dev), API_PORT, STUDENT_PORT, ADMIN_PORT.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { setTimeout } from 'node:timers';
import pg from 'pg';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:5432/gu_dev';
const API_PORT = process.env.API_PORT ?? '8787';
const STUDENT_PORT = process.env.STUDENT_PORT ?? '5173';
const ADMIN_PORT = process.env.ADMIN_PORT ?? '5174';
const PID_FILE = join(ROOT, '.data', 'dev-all.pid'); const LOG_FILE = join(ROOT, '.data', 'dev-all.log');
const fail = (m) => { console.error(`dev:all: ${m}`); process.exit(1); };

if (process.env.NODE_ENV === 'production') fail('refusing to run with NODE_ENV=production; this script is for local development only.');
const u = new URL(DATABASE_URL);
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname)) fail(`refusing non-local database host "${u.hostname}". Hosted databases use scripts/migrate.sh.`);
const dbName = u.pathname.slice(1);
const adminUrl = new URL(DATABASE_URL); adminUrl.pathname = '/postgres';

// Secrets are generated once per checkout, kept under .data (git-ignored) and never printed.
mkdirSync(join(ROOT, '.data'), { recursive: true });
const secretsFile = join(ROOT, '.data', 'dev-secrets.json');
if (!existsSync(secretsFile)) writeFileSync(secretsFile, JSON.stringify({ JWT_SECRET: randomBytes(32).toString('hex'), SLACK_SERVICE_SECRET: randomBytes(32).toString('hex') }), { mode: 0o600 });
const secrets = JSON.parse(readFileSync(secretsFile, 'utf8'));

async function probe(url) {
  const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000 });
  try { await c.connect(); return c; } catch (e) { return { error: e }; }
}

if (args.has('--stop')) {
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const pid = existsSync(PID_FILE) ? Number(readFileSync(PID_FILE, 'utf8')) : 0;
  if (!pid || !alive(pid)) { console.log('dev:all: nothing is running (no live instance recorded).'); try { unlinkSync(PID_FILE); } catch { /* none */ } process.exit(0); }
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 40 && alive(pid); i++) await new Promise((r) => setTimeout(r, 250));
  if (alive(pid)) fail(`instance ${pid} did not stop within 10 seconds`);
  console.log('dev:all: stopped.'); process.exit(0);
}
if (args.has('--background')) {
  if (existsSync(PID_FILE)) { try { process.kill(Number(readFileSync(PID_FILE, 'utf8')), 0); fail('already running. Stop it with: pnpm dev:stop'); } catch (e) { if (e.code !== 'ESRCH' && e.code !== 'EPERM') throw e; } }
  const out = openSync(LOG_FILE, 'w');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2).filter((a) => a !== '--background')], { cwd: ROOT, env: process.env, detached: true, stdio: ['ignore', out, out] });
  child.unref();
  const end = Date.now() + 180_000; let ready = false;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 1000));
    if (existsSync(LOG_FILE) && readFileSync(LOG_FILE, 'utf8').includes('Everything is running')) { ready = true; break; }
    try { process.kill(child.pid, 0); } catch { break; }
  }
  const log = readFileSync(LOG_FILE, 'utf8');
  console.log(ready ? log.slice(log.indexOf('Everything is running')) : `dev:all: did not become ready. Last log lines:\n${log.split('\n').slice(-25).join('\n')}`);
  process.exit(ready ? 0 : 1);
}

const server = await probe(adminUrl.toString());
if (server.error) fail(`cannot reach PostgreSQL at ${u.hostname}:${u.port || 5432} (${server.error.code ?? server.error.message}).\nStart a local PostgreSQL 16 first; README.md has the commands.`);
const exists = (await server.query('select 1 from pg_database where datname=$1', [dbName])).rowCount > 0;
await server.end();

let needsReset = args.has('--reset') || !exists;
if (exists && !needsReset) {
  const db = await probe(DATABASE_URL);
  if (db.error) fail(`cannot open database ${dbName}: ${db.error.message}`);
  const has = (await db.query("select 1 from information_schema.schemata where schema_name='app'")).rowCount > 0;
  await db.end();
  if (!has) fail(`database ${dbName} exists but has no "app" schema. Re-run with --reset to rebuild it (this drops ${dbName}).`);
}
for (const bin of ['psql']) if (spawnSync(bin, ['--version']).status !== 0) fail(`${bin} is required on PATH`);
if (args.has('--check')) { console.log(`dev:all: prerequisites ok (database ${dbName} ${exists ? 'exists' : 'will be created'}).`); process.exit(0); }

if (needsReset) {
  console.log(`dev:all: ${exists ? 'resetting' : 'creating'} ${dbName} and seeding synthetic data`);
  const r = spawnSync('bash', ['scripts/db-reset.sh', '--seed'], { cwd: ROOT, env: { ...process.env, DATABASE_URL }, stdio: 'inherit' });
  if (r.status !== 0) fail('database reset failed');
}

const base = { ...process.env, DATABASE_URL, NODE_ENV: 'development', JWT_SECRET: secrets.JWT_SECRET, SLACK_SERVICE_SECRET: secrets.SLACK_SERVICE_SECRET };
const apiUrl = `http://127.0.0.1:${API_PORT}`;
const procs = [
  ['api', 'pnpm', ['--filter', '@gu/api', 'start'], { ...base, AUTH_DEV_LOGIN: 'true', PORT: API_PORT, STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: '.data/storage', PUBLIC_API_URL: apiUrl, CORS_ORIGINS: `http://127.0.0.1:${STUDENT_PORT},http://127.0.0.1:${ADMIN_PORT},http://localhost:${STUDENT_PORT},http://localhost:${ADMIN_PORT}` }],
  ['worker', 'pnpm', ['exec', 'tsx', 'apps/worker/src/main.ts'], { ...base, SLACK_SINK: 'file' }],
  ['student', 'pnpm', ['--filter', '@gu/student-portal', 'exec', 'vite', '--host', '127.0.0.1', '--port', STUDENT_PORT, '--strictPort'], { ...base, VITE_API_URL: apiUrl, VITE_AUTH_MODE: 'dev' }],
  ['admin', 'pnpm', ['--filter', '@gu/admin-console', 'exec', 'vite', '--host', '127.0.0.1', '--port', ADMIN_PORT, '--strictPort'], { ...base, VITE_API_URL: apiUrl, VITE_AUTH_MODE: 'dev' }],
];
const children = [];
writeFileSync(PID_FILE, String(process.pid));
let stopping = false;
const stop = (code = 0) => { if (stopping) return; stopping = true; try { unlinkSync(PID_FILE); } catch { /* none */ } for (const c of children) { try { process.kill(-c.pid, 'SIGTERM'); } catch { /* already gone */ } } setTimeout(() => process.exit(code), 1500).unref(); };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(0));

for (const [name, cmd, a, env] of procs) {
  const c = spawn(cmd, a, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const tag = `[${name}]`.padEnd(9);
  for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { for (const l of String(d).split('\n')) if (l.trim()) console.log(`${tag}${l}`); });
  c.on('exit', (code) => { if (!stopping) { console.error(`dev:all: ${name} exited with code ${code}; stopping the rest`); stop(1); } });
  children.push(c);
}

const wait = async (url, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const r = await globalThis.fetch(url); if (r.ok) return true; } catch { /* retry */ } await new Promise((r) => setTimeout(r, 500)); } return false; };
const ok = (await Promise.all([wait(`${apiUrl}/healthz`), wait(`http://127.0.0.1:${STUDENT_PORT}`), wait(`http://127.0.0.1:${ADMIN_PORT}`)])).every(Boolean);
if (!ok) { console.error('dev:all: services did not become ready within 60 seconds'); stop(1); }
else console.log(`
Everything is running (local, synthetic data, development sign-in enabled).
  Student Portal   http://127.0.0.1:${STUDENT_PORT}
  Admin Console    http://127.0.0.1:${ADMIN_PORT}
  API              ${apiUrl}      health: ${apiUrl}/healthz      docs: ${apiUrl}/api/v1/openapi.json
  Slack simulator  pnpm slack:sim   (text screens; same API and database; members U0ADMIN, U0MANAGER, U0TEAMLD1/2, U0COORDA to U0COORDE)
  Queued DMs       .data/slack-sink.jsonl (written by the worker, not sent to Slack)

Sign-in: development login, no passwords. Pick the account on the sign-in screen (all addresses end @placement-test.example).
  Admin Console    somya.sharma (Super Admin), manager.test (Placement Manager), team.lead.1, team.lead.2, coordinator.a to coordinator.e
  Student Portal   eligible: rahul.sharma, meera.joshi (OPP-101, OPP-102), priya.nair (OPP-103)
                   not eligible: ananya.verma, rohan.kapoor, kabir.sethi, aditya.singh, pooja.yadav
                   others: vikram.chauhan, sneha.reddy, arjun.malhotra, neha.gupta, siddharth.rao, ishita.bansal
Stop with Ctrl-C, or from another terminal: pnpm dev:stop.`);
