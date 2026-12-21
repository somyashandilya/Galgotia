/* global fetch, performance */
// Basic local load test. Simulated people, each with their own sign-in, use the app at a human pace (about one request a second,
// inside the API's per-user rate limit of 120 a minute) against a LOCAL API for a fixed time. Prints latency percentiles per endpoint. Exits non-zero when any request fails or the 95th percentile exceeds the limit.
//   node scripts/load-test.mjs [--students 3000] [--users 100] [--seconds 20] [--p95 500]
// Needs a local API started with AUTH_DEV_LOGIN=true on a scratch database. Refuses any non-local address.
import { URL } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? Number(process.argv[i + 1]) : d; };
const API = process.env.LOAD_API ?? 'http://127.0.0.1:8787';
const host = new URL(API).hostname;
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) { console.error(`Refusing to run against ${host}: the load test is for a local API only.`); process.exit(2); }
const EXTRA = arg('students', 0), USERS = arg('users', 50), SECS = arg('seconds', 20), P95 = arg('p95', 500);
const mail = (l) => `${l}@placement-test.example`;

const tokens = new Map();
async function token(login) {
  if (tokens.has(login)) return tokens.get(login);
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(`${API}/api/v1/dev/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail(login) }) });
    if (r.status === 429) { await new Promise((res) => globalThis.setTimeout(res, (Number(r.headers.get('retry-after')) || 10) * 1000)); continue; }   // the sign-in limit is per minute: wait it out
    if (!r.ok) throw new Error(`dev login failed for ${login}: ${r.status}. Start the API with AUTH_DEV_LOGIN=true.`);
    const t = (await r.json()).accessToken; tokens.set(login, t); return t;
  }
  throw new Error(`dev login for ${login} stayed rate limited`);
}
const get = async (login, path) => { const t0 = performance.now(); const r = await fetch(API + path, { headers: { authorization: `Bearer ${await token(login)}` } }); await r.arrayBuffer(); return { ms: performance.now() - t0, ok: r.ok, status: r.status }; };

// Optional extra synthetic students, so directory and eligibility queries run over a realistic table size.
if (EXTRA > 0) {
  const depts = (await (await fetch(`${API}/api/v1/admin/departments`, { headers: { authorization: `Bearer ${await token('somya.sharma')}` } })).json()).items;
  const pick = depts.find((d) => d.courses?.length) ?? depts[0];
  let done = 0;
  for (let from = 0; from < EXTRA; from += 500) {
    const rows = Array.from({ length: Math.min(500, EXTRA - from) }, (_, i) => { const n = from + i; return { universityId: `GU99LD${String(n).padStart(5, '0')}`, fullName: `Load Student ${n}`, email: `load.student.${n}@placement-test.example`, department: pick.code, course: pick.courses[0].name, graduationYear: 2027, cgpa: 6 + (n % 40) / 10, class10: 70 + (n % 25), class12: 70 + (n % 25) } });
    const r = await fetch(`${API}/api/v1/admin/students/import`, { method: 'POST', headers: { authorization: `Bearer ${await token('somya.sharma')}`, 'content-type': 'application/json' }, body: JSON.stringify({ rows }) });
    if (!r.ok) { console.error('import failed', r.status, await r.text()); process.exit(2); }
    done += (await r.json()).imported;
  }
  console.log(`Imported ${done} synthetic students.`);
}

const SEED_STUDENTS = ['ananya.verma', 'sneha.reddy', 'rahul.sharma', 'meera.joshi', 'priya.nair', 'aditya.singh', 'vikram.chauhan', 'neha.gupta'];
const STAFF = ['somya.sharma', 'manager.test', 'team.lead.1', 'coordinator.a', 'coordinator.e'];
const pickOf = (a) => a[Math.floor(Math.random() * a.length)];
// [weight, name, path]
const STUDENT_MIX = [[30, 'student dashboard', '/api/v1/student/dashboard'], [30, 'student opportunities', '/api/v1/student/opportunities'], [15, 'student applications', '/api/v1/student/applications'],
  [12, 'student drive rounds', '/api/v1/student/drive-rounds'], [8, 'student notifications', '/api/v1/student/notifications'], [5, 'student drives', '/api/v1/student/drives']];
const STAFF_MIX = [[25, 'staff leads list', () => '/api/v1/engagements?limit=50'], [15, 'staff opportunities list', () => '/api/v1/opportunities?limit=50'], [10, 'staff department report', () => '/api/v1/reports/department-progress', ['manager.test', 'somya.sharma', 'team.lead.1']],
  [15, 'staff student directory (search)', () => '/api/v1/admin/students?q=sharma', ['somya.sharma', 'manager.test']], [8, 'staff student directory (all)', () => '/api/v1/admin/students', ['somya.sharma']], [7, 'lead CSV export', () => '/api/v1/exports/leads'],
  [20, 'staff notifications', () => '/api/v1/notifications']];
const choose = (mix) => { const t = mix.reduce((a, m) => a + m[0], 0); let r = Math.random() * t; for (const m of mix) { if ((r -= m[0]) < 0) return m; } return mix[0]; };

const studentLogins = Array.from({ length: USERS }, (_, i) => (EXTRA >= USERS ? `load.student.${i}` : SEED_STUDENTS[i % SEED_STUDENTS.length]));
const people = [...studentLogins.map((l) => ({ login: l, kind: 'student' })), ...STAFF.map((l) => ({ login: l, kind: 'staff' }))];
// Sign everyone in once, outside the timed window, in small groups so the sign-in rate limit is respected.
const unique = [...new Set(people.map((x) => x.login))];
for (let i = 0; i < unique.length; i += 20) await Promise.all(unique.slice(i, i + 20).map((l) => token(l)));
if (EXTRA < USERS && USERS > SEED_STUDENTS.length) console.log(`Note: only ${SEED_STUDENTS.length} seeded students exist, so students share sign-ins; pass --students ${USERS} or more for one sign-in per person.`);

const stats = new Map(); const rec = (n) => { if (!stats.has(n)) stats.set(n, { ms: [], bad: 0, codes: {} }); return stats.get(n); };
const sleep = (ms) => new Promise((r) => globalThis.setTimeout(r, ms));
const end = Date.now() + SECS * 1000; const t0 = Date.now();
await Promise.all(people.map(async (u) => {
  await sleep(Math.random() * 1000);   // people do not all start in the same millisecond
  while (Date.now() < end) {
    let name, path, who = u.login;
    if (u.kind === 'student') { const m = choose(STUDENT_MIX); name = m[1]; path = m[2]; } else { const m = choose(STAFF_MIX); name = m[1]; path = m[2](); if (m[3]) who = pickOf(m[3]); }
    const s = rec(name);
    try { const r = await get(who, path); s.ms.push(r.ms); if (!r.ok) { s.bad++; s.codes[r.status] = (s.codes[r.status] ?? 0) + 1; } } catch { s.bad++; s.codes.error = (s.codes.error ?? 0) + 1; }
    await sleep(700 + Math.random() * 600);   // read the screen before the next click
  }
}));
const elapsed = (Date.now() - t0) / 1000;
const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : 0);
let reqs = 0, bad = 0, worst = 0; const lines = [];
for (const [name, s] of [...stats].sort()) {
  s.ms.sort((a, b) => a - b); reqs += s.ms.length; bad += s.bad; const p95 = q(s.ms, 95); worst = Math.max(worst, p95);
  lines.push(`${name.padEnd(34)} n=${String(s.ms.length).padStart(6)}  p50=${q(s.ms, 50).toFixed(0).padStart(4)}ms  p95=${p95.toFixed(0).padStart(4)}ms  p99=${q(s.ms, 99).toFixed(0).padStart(4)}ms  failed=${s.bad}${s.bad ? ' ' + JSON.stringify(s.codes) : ''}`);
}
console.log(`\n${people.length} simulated people (${studentLogins.length} students, ${STAFF.length} staff), ${elapsed.toFixed(0)} s, ${reqs} requests, ${(reqs / elapsed).toFixed(0)} requests/s, ${bad} failed\n` + lines.join('\n'));
if (bad > 0 || worst > P95) { console.error(`\nFAILED: ${bad} failed requests, worst p95 ${worst.toFixed(0)} ms (limit ${P95} ms)`); process.exit(1); }
console.log(`\nPASSED: no failures, worst p95 ${worst.toFixed(0)} ms (limit ${P95} ms)`);
