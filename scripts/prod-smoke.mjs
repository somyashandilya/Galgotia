/* global fetch */
// Production smoke checks: read-only requests against the deployed URLs. Creates nothing, signs in as nobody.
//   node scripts/prod-smoke.mjs --api https://api.example.com --student https://student.example.com --admin https://admin.example.com
// --allow-dev-login is for testing this script against a local development API only.
import { URL } from 'node:url';
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : undefined; };
const API = arg('api'), STUDENT = arg('student'), ADMIN = arg('admin'); const DEV = process.argv.includes('--allow-dev-login');
if (!API) { console.error('usage: --api <url> [--student <url>] [--admin <url>]'); process.exit(2); }
const results = [];
const check = async (name, fn) => { try { const msg = await fn(); results.push({ name, ok: true, msg }); } catch (e) { results.push({ name, ok: false, msg: e.message }); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const get = (u, init) => fetch(u, { redirect: 'manual', ...init });
const origins = [STUDENT, ADMIN].filter(Boolean).map((u) => new URL(u).origin);

await check('API health check answers ok', async () => { const r = await get(`${API}/healthz`); must(r.status === 200, `status ${r.status}`); must((await r.json()).ok === true, 'body is not {ok:true}'); return '200'; });
await check('API sends hardening headers', async () => { const r = await get(`${API}/healthz`); must(r.headers.get('x-content-type-options') === 'nosniff', 'missing x-content-type-options'); must(!r.headers.get('x-powered-by'), 'x-powered-by is exposed'); return 'ok'; });
await check('a request with no token is refused', async () => { const r = await get(`${API}/api/v1/me`); must(r.status === 401, `status ${r.status}`); return '401'; });
await check('a forged token is refused', async () => { const r = await get(`${API}/api/v1/me`, { headers: { authorization: 'Bearer not.a.token' } }); must(r.status === 401, `status ${r.status}`); return '401'; });
await check(DEV ? 'dev sign-in exists (local test only)' : 'dev sign-in is switched off', async () => {
  const r = await get(`${API}/api/v1/dev/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'somya.sharma@placement-test.example' }) });
  if (DEV) { must(r.status === 200 || r.status === 404, `status ${r.status}`); return String(r.status); }
  must(r.status !== 200, 'DEV LOGIN ANSWERED 200 IN PRODUCTION'); return String(r.status);
});
await check('Slack-only endpoints refuse requests without the service credential', async () => {
  const r = await get(`${API}/api/v1/internal/slack/resolve-user`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slackUserId: 'U0000000', email: 'x@example.com' }) });
  must(r.status === 401 || r.status === 403 || r.status === 404, `status ${r.status}`); return String(r.status);
});
await check('staff and student endpoints refuse anonymous callers', async () => {
  for (const p of ['/api/v1/admin/students', '/api/v1/exports/leads', '/api/v1/student/dashboard', '/api/v1/engagements']) { const r = await get(`${API}${p}`); must(r.status === 401, `${p} answered ${r.status}`); }
  return '401 on 4 paths';
});
for (const o of origins) {
  await check(`CORS allows ${o}`, async () => { const r = await get(`${API}/api/v1/me`, { method: 'OPTIONS', headers: { origin: o, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } }); must(r.headers.get('access-control-allow-origin') === o, `allow-origin was ${r.headers.get('access-control-allow-origin')}`); return 'ok'; });
}
if (origins.length) await check('CORS does not allow an unknown origin', async () => { const r = await get(`${API}/api/v1/me`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } }); must(r.headers.get('access-control-allow-origin') !== 'https://evil.example' && r.headers.get('access-control-allow-origin') !== '*', 'unknown origin was allowed'); return 'refused'; });
for (const [label, url] of [['Student Portal', STUDENT], ['Admin Console', ADMIN]]) {
  if (!url) continue;
  await check(`${label} serves its page`, async () => { const r = await get(url); must(r.status === 200, `status ${r.status}`); must((r.headers.get('content-type') ?? '').includes('text/html'), 'not html'); return '200'; });
  await check(`${label} sends hardening headers`, async () => { const r = await get(url); must(r.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff'); must(/deny/i.test(r.headers.get('x-frame-options') ?? ''), 'missing x-frame-options DENY'); return 'ok'; });
  await check(`${label} deep links fall back to the app`, async () => { const r = await get(`${url}/some/deep/link`); must(r.status === 200, `status ${r.status}`); return '200'; });
  await check(`${label} bundle holds no service-role key`, async () => {
    const html = await (await get(url)).text(); const js = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => new URL(m[1], url).href);
    for (const j of js) { const t = await (await get(j)).text(); must(!/service_role|SUPABASE_SERVICE_ROLE_KEY/i.test(t), `${j} mentions a service role`); }
    return `${js.length} script(s) checked`;
  });
}
const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.msg ? `  (${r.msg})` : ''}`);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
process.exit(failed.length ? 1 : 0);
