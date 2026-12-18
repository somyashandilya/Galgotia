// Fails the build when a secret-looking value is committed, or when server-only names reach frontend code.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const SELF = 'scripts/secret-scan.mjs';
const PATTERNS = [
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/], ['Slack app token', /\bxapp-\d-[A-Za-z0-9-]{10,}/], ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/], ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['Supabase token', /\bsbp_[a-f0-9]{30,}/], ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{10,}/],
  ['Hard-coded secret assignment', /\b(JWT_SECRET|SLACK_SIGNING_SECRET|SLACK_SERVICE_SECRET|SERVICE_ROLE_KEY|SLACK_BOT_TOKEN|SLACK_APP_TOKEN)\s*[:=]\s*['"]?[A-Za-z0-9+/_-]{24,}/],
];
const FRONTEND = ['apps/admin-console/', 'apps/student-portal/', 'packages/ui/'];
const SERVER_ONLY = /service[_-]?role|SERVICE_ROLE|SLACK_[A-Z_]*(TOKEN|SECRET)|JWT_SECRET|SLACK_SERVICE_SECRET/i;
const problems = [];

for (const f of tracked) {
  if (f === SELF || /\.(png|jpg|ico|woff2?|zip|pdf)$/i.test(f) || f.startsWith('pnpm-lock')) continue;
  if (/(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.env.example')) { problems.push(`${f}: environment file is not ignored by git`); continue; }
  let text; try { text = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
  for (const [name, re] of PATTERNS) { const m = re.exec(text); if (m) problems.push(`${f}: looks like a ${name}`); }
  if (FRONTEND.some((p) => f.startsWith(p)) && /\.(ts|tsx|js|jsx|html|css|json)$/.test(f) && !f.endsWith('package.json') && SERVER_ONLY.test(text)) problems.push(`${f}: server-only secret name referenced in frontend code`);
}
// Built bundles must not carry server-only names either.
for (const app of ['admin-console', 'student-portal']) {
  const dist = path.join(root, 'apps', app, 'dist', 'assets');
  if (!fs.existsSync(dist)) continue;
  for (const f of fs.readdirSync(dist)) if (SERVER_ONLY.test(fs.readFileSync(path.join(dist, f), 'utf8'))) problems.push(`apps/${app}/dist/assets/${f}: server-only secret name in built bundle`);
}
if (problems.length) { console.error('Secret scan failed:\n' + problems.map((p) => ' - ' + p).join('\n')); process.exit(1); }
console.log(`Secret scan passed (${tracked.length} files checked).`);
