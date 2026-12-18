import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Resets the TEST database (never the dev or a hosted one) before the suite runs.
export default function setup() {
  const url = process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test';
  if (/supabase\.(co|com)|pooler/.test(url)) throw new Error('Refusing to run tests against a hosted database');
  process.env.DATABASE_URL_TEST = url;
  execFileSync(path.resolve(__dirname, 'db-reset.sh'), ['--seed'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
  });
}
