/* global fetch */
// Read-only Slack check: confirms the tokens belong to galgotias1 and the app has the scopes it needs. Posts nothing.
const { SLACK_BOT_TOKEN, SLACK_APP_TOKEN, SLACK_WORKSPACE_URL = 'https://galgotias1.slack.com/' } = process.env;
if (!SLACK_BOT_TOKEN || !SLACK_APP_TOKEN) { console.error('missing SLACK_BOT_TOKEN or SLACK_APP_TOKEN'); process.exit(2); }
const need = ['chat:write', 'commands', 'users:read', 'users:read.email'];
const a = await fetch('https://slack.com/api/auth.test', { method: 'POST', headers: { Authorization: `Bearer ${SLACK_BOT_TOKEN}` } });
const j = await a.json();
if (!j.ok) { console.error(`auth.test failed: ${j.error}`); process.exit(3); }
if (j.url !== SLACK_WORKSPACE_URL) { console.error(`WRONG WORKSPACE: ${j.url}`); process.exit(3); }
const scopes = (a.headers.get('x-oauth-scopes') || '').split(',').map((s) => s.trim());
const missing = need.filter((s) => !scopes.includes(s));
console.log(`bot ok in ${j.url} as ${j.user}; scopes missing: ${missing.join(',') || 'none'}`);
const s = await (await fetch('https://slack.com/api/apps.connections.open', { method: 'POST', headers: { Authorization: `Bearer ${SLACK_APP_TOKEN}` } })).json();
console.log(`socket mode app token: ${s.ok ? 'valid' : 'FAILED ' + s.error}`);
if (missing.length || !s.ok) process.exit(4);
