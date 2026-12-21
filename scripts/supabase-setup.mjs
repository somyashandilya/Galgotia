/* global fetch, URL */
// Idempotent Supabase setup: private student-documents bucket and synthetic auth users whose ids equal the app user ids.
// Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL in the environment. Never prints keys or passwords.
// Never deletes or modifies an existing user or bucket. Refuses to touch anything that is not a synthetic *.example identity.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: KEY, DATABASE_URL, EXPECTED_PROJECT_REF } = process.env;
for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: KEY, ...(process.argv.includes('--bucket-only') ? {} : { DATABASE_URL }) })) if (!v) { console.error(`missing ${k}`); process.exit(2); }
const url = new URL(SUPABASE_URL);
const ref = url.hostname.endsWith('.supabase.co') ? url.hostname.split('.')[0] : null;
if (EXPECTED_PROJECT_REF && ref !== EXPECTED_PROJECT_REF) { console.error(`project ref mismatch: expected ${EXPECTED_PROJECT_REF}, got ${ref}`); process.exit(2); }
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'student-documents';
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const call = (path, init = {}) => fetch(`${url.origin}${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
const sql = (q) => execFileSync('psql', [DATABASE_URL, '-At', '-F', '|', '-c', q], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map((l) => l.split('|'));

// 1. private bucket
let r = await call(`/storage/v1/bucket/${BUCKET}`);
if (r.status === 200) {
  const b = await r.json();
  if (b.public) { console.error(`bucket ${BUCKET} exists and is PUBLIC; refusing to continue. Make it private in the dashboard.`); process.exit(3); }
  console.log(`bucket ${BUCKET}: exists, private`);
} else {
  r = await call('/storage/v1/bucket', { method: 'POST', body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 5 * 1024 * 1024, allowed_mime_types: ['application/pdf'] }) });
  if (!r.ok) { console.error(`bucket create failed: ${r.status}`); process.exit(3); }
  console.log(`bucket ${BUCKET}: created, private, PDF only, 5 MB`);
}

// --bucket-only: production. The bucket is created, no users are created, no identity is read from the database.
if (process.argv.includes('--bucket-only')) { console.log('auth users: skipped (--bucket-only)'); process.exit(0); }

// 2. synthetic auth users (ids equal app ids)
const rows = [...sql(`select id, email from app.app_users`), ...sql(`select id, email from app.students`)];
let created = 0, existing = 0;
for (const [id, email] of rows) {
  if (!email.endsWith('.example')) { console.log(`skip non-synthetic identity ${id}`); continue; }
  const g = await call(`/auth/v1/admin/users/${id}`);
  if (g.status === 200) { existing++; continue; }
  const c = await call('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ id, email, email_confirm: true, password: randomBytes(24).toString('base64url'), user_metadata: { synthetic: true } }) });
  if (!c.ok) { console.error(`create user ${id} failed: ${c.status}`); process.exit(4); }
  created++;
}
console.log(`auth users: ${created} created, ${existing} already present, ${rows.length} total synthetic identities`);
