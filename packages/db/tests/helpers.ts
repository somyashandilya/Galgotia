import { createPool, withPrincipal, callFn, asService, AppError, type Principal } from '../src/index';
import type pg from 'pg';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** Each test file starts from a freshly migrated and seeded database. */
export function resetDb() {
  execFileSync(path.resolve(__dirname, '../../../scripts/db-reset.sh'), ['--seed'], { env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test' }, stdio: 'pipe' });
}

export const pool = createPool(process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test', 5);
const cache = new Map<string, string>();

export async function staff(local: string): Promise<Principal> {
  const email = `${local}@placement-test.example`;
  if (!cache.has(email)) {
    const r = await asService(pool, (c) => c.query('select id from app.app_users where email = $1', [email]));
    if (!r.rows[0]) throw new Error('unknown staff ' + email);
    cache.set(email, r.rows[0].id);
  }
  return { kind: 'staff', id: cache.get(email)! };
}
export async function student(universityId: string): Promise<Principal> {
  const r = await asService(pool, (c) => c.query('select id from app.students where university_id = $1', [universityId]));
  return { kind: 'student', id: r.rows[0].id };
}
export const SOMYA = 'somya.sharma', MANAGER = 'manager.test', TL1 = 'team.lead.1', TL2 = 'team.lead.2';
export const COORD = { A: 'coordinator.a', B: 'coordinator.b', C: 'coordinator.c', D: 'coordinator.d', E: 'coordinator.e' };

export async function as<T>(p: Principal, fn: (c: pg.PoolClient) => Promise<T>) { return withPrincipal(pool, p, fn); }
export async function fn<T = any>(p: Principal, name: string, args: unknown[] = []): Promise<T> {
  return withPrincipal(pool, p, (c) => callFn<T>(c, name, args));
}
export async function codeOf(promise: Promise<unknown>): Promise<string> {
  try { await promise; return 'OK'; } catch (e) { return e instanceof AppError ? e.code : 'ERR:' + String(e); }
}
export async function deptId(code: string) {
  return (await asService(pool, (c) => c.query('select id from app.departments where code = $1', [code]))).rows[0].id as string;
}
export async function visibleLeads(p: Principal): Promise<string[]> {
  return as(p, async (c) => (await c.query('select code from app.engagements order by code')).rows.map((r) => r.code));
}
export { AppError, asService, callFn };

export async function errOf(promise: Promise<unknown>): Promise<AppError> {
  try { await promise; } catch (e) { return e as AppError; }
  throw new Error('expected an error');
}
