import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';

// The local startup script must never be usable against a hosted database or in production mode.
const run = (env: Record<string, string>) => spawnSync('node', ['scripts/dev-all.mjs', '--check'], { env: { ...process.env, ...env }, encoding: 'utf8' });

describe('dev-all safety checks', () => {
  it('refuses a hosted database host', () => {
    const r = run({ DATABASE_URL: 'postgresql://postgres@db.abcdefgh.supabase.co:5432/postgres' });
    expect(r.status).toBe(1); expect(r.stderr).toContain('refusing non-local database host');
  });
  it('refuses production mode', () => {
    const r = run({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/gu_dev' });
    expect(r.status).toBe(1); expect(r.stderr).toContain('NODE_ENV=production');
  });
  it('explains when PostgreSQL is not running', () => {
    const r = run({ DATABASE_URL: 'postgresql://postgres@127.0.0.1:1/gu_dev' });
    expect(r.status).toBe(1); expect(r.stderr).toContain('cannot reach PostgreSQL');
  });
  it('passes the prerequisite check against the local test server', () => {
    const base = new URL(process.env.DATABASE_URL_TEST!); base.pathname = '/gu_test';
    const r = run({ DATABASE_URL: base.toString() });
    expect(r.status).toBe(0); expect(r.stdout).toContain('prerequisites ok');
  });
});
