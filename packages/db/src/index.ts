import pg from 'pg';

export type Principal = { kind: 'staff' | 'student'; id: string; requestId?: string };

const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION_FAILED: 422, INCOMPLETE_OPPORTUNITY: 422,
  VERSION_CONFLICT: 409, DUPLICATE_ENGAGEMENT: 409, INVALID_TRANSITION: 409, NOT_READY_FOR_CONVERSION: 409,
  NOT_PUBLISHED: 409, DEADLINE_PASSED: 409, NOT_ELIGIBLE: 409, MISSING_DOCUMENTS: 409, ALREADY_APPLIED: 409,
  NO_TEAM_LEAD: 409, DOCUMENT_IN_USE: 409, HAS_OPEN_ENGAGEMENTS: 409, LEADS_TEAM: 409, IS_TEAM_LEAD: 409,
  LAST_ACTIVE_DEPARTMENT: 409, PERMISSION_LOCKED: 409, TEAM_LEAD_INVALID: 409, AUDIT_IMMUTABLE: 409, RESULTS_PENDING: 409,
};

/** An error with a stable code that maps to an HTTP status. The same body is used for hidden and missing rows. */
export class AppError extends Error {
  constructor(public code: string, public detail: unknown = null, public status = STATUS[code] ?? 500) {
    super(code);
  }
}

export function mapPgError(e: unknown): AppError {
  const err = e as { code?: string; message?: string; detail?: string; constraint?: string };
  if (err && err.code === 'P0001' && err.message && /^[A-Z_]+$/.test(err.message)) {
    let detail: unknown = null;
    if (err.detail) { try { detail = JSON.parse(err.detail); } catch { detail = null; } }
    return new AppError(err.message, detail);
  }
  if (err?.code === '42501') return new AppError('FORBIDDEN');
  if (err?.code === '23514' || err?.code === '22P02' || err?.code === '22007' || err?.code === '22008') {
    return new AppError('VALIDATION_FAILED', { constraint: err.constraint ?? null });
  }
  if (err?.code === '23505') return new AppError('VALIDATION_FAILED', { constraint: err.constraint ?? null });
  return e instanceof AppError ? e : new AppError('INTERNAL', null, 500);
}

export function createPool(connectionString: string, max = 10): pg.Pool {
  return new pg.Pool({ connectionString, max });
}

/**
 * Runs `fn` in one transaction as the `authenticated` role with the caller's identity in the JWT claims.
 * Row Level Security therefore applies to every statement. The claims name the caller only. Role, team and
 * permissions are re-read from the tables inside the database on every statement.
 */
export async function withPrincipal<T>(pool: pg.Pool, p: Principal, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: p.id, principal: p.kind, request_id: p.requestId ?? null }),
    ]);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    try { await c.query('rollback'); } catch { /* ignore */ }
    throw mapPgError(e);
  } finally {
    c.release();
  }
}

/** Privileged access for plumbing that has no user (idempotency keys, Slack event dedupe, outbox, identity lookup). */
export async function asService<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { return await fn(c); } finally { c.release(); }
}

/** Calls a workflow function and returns its single jsonb result. */
export async function callFn<T = unknown>(c: pg.PoolClient, name: string, args: unknown[] = []): Promise<T> {
  if (!/^fn_[a-z_]+$/.test(name)) throw new Error('bad function name');
  const ph = args.map((_, i) => `$${i + 1}`).join(',');
  const r = await c.query(`select app.${name}(${ph}) as r`, args.map((a) => (a !== null && typeof a === 'object' && !Array.isArray(a) ? JSON.stringify(a) : a)));
  return r.rows[0].r as T;
}
