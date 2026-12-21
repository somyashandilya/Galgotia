import { createHmac, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose';
import type { FastifyRequest } from 'fastify';
import { asService, AppError, type Principal } from '@gu/db';
import type pg from 'pg';
import type { Config } from './config.js';

const enc = (s: string) => new TextEncoder().encode(s);

// One key set per URL for the life of the process: jose caches the signing keys inside it, so the identity provider is not
// contacted on every request.
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const keySetFor = (url: string) => { let k = keySets.get(url); if (!k) { k = createRemoteJWKSet(new URL(url)); keySets.set(url, k); } return k; };

export async function verifyBearer(token: string, cfg: Config): Promise<string> {
  try {
    const opts = { audience: cfg.JWT_AUDIENCE, ...(cfg.JWT_ISSUER ? { issuer: cfg.JWT_ISSUER } : {}) };
    const { payload } = cfg.JWKS_URL
      ? await jwtVerify(token, keySetFor(cfg.JWKS_URL), { ...opts, algorithms: ['ES256', 'RS256', 'EdDSA'] })
      : await jwtVerify(token, enc(cfg.JWT_SECRET), { ...opts, algorithms: ['HS256'] });
    if (!payload.sub) throw new Error('no sub');
    return payload.sub;
  } catch {
    throw new AppError('UNAUTHENTICATED');
  }
}

export async function signDevToken(sub: string, cfg: Config, ttl = '8h'): Promise<string> {
  return new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(sub)
    .setAudience(cfg.JWT_AUDIENCE).setIssuedAt().setExpirationTime(ttl).sign(enc(cfg.JWT_SECRET));
}

/** Service credential used only by the Slack app: `Service <unix-ts>.<hex hmac of "ts:actingUserId">`. */
export function signServiceCredential(secret: string, actingUser: string, ts = Math.floor(Date.now() / 1000)): string {
  const sig = createHmac('sha256', secret).update(`${ts}:${actingUser}`).digest('hex');
  return `Service ${ts}.${sig}`;
}
function verifyService(header: string, actingUser: string, secret: string): boolean {
  const m = /^Service (\d+)\.([0-9a-f]{64})$/.exec(header);
  if (!m) return false;
  if (Math.abs(Date.now() / 1000 - Number(m[1])) > 300) return false;
  const expect = createHmac('sha256', secret).update(`${m[1]}:${actingUser}`).digest();
  const got = Buffer.from(m[2]!, 'hex');
  return got.length === expect.length && timingSafeEqual(got, expect);
}

export const NIL_USER = '00000000-0000-0000-0000-000000000000';

/** Resolves the caller into a staff or student principal. Role and permissions are never taken from the token. */
export async function resolvePrincipal(req: FastifyRequest, pool: pg.Pool, cfg: Config): Promise<Principal> {
  const h = req.headers.authorization ?? '';
  let sub: string;
  let staffOnly = false;
  if (h.startsWith('Bearer ')) {
    sub = await verifyBearer(h.slice(7), cfg);
  } else if (h.startsWith('Service ')) {
    const acting = String(req.headers['x-acting-user'] ?? '');
    if (!cfg.SLACK_SERVICE_SECRET || !/^[0-9a-f-]{36}$/.test(acting) || !verifyService(h, acting, cfg.SLACK_SERVICE_SECRET)) {
      throw new AppError('UNAUTHENTICATED');
    }
    sub = acting; staffOnly = true;
    // The Slack gateway has no user id before a Slack member is linked. It may use the nil id on this one path only.
    if (acting === NIL_USER) {
      if (req.url.split('?')[0] !== '/api/v1/internal/slack/resolve-user') throw new AppError('UNAUTHENTICATED');
      return { kind: 'staff', id: NIL_USER, requestId: String(req.id) };
    }
  } else {
    throw new AppError('UNAUTHENTICATED');
  }
  if (!/^[0-9a-f-]{36}$/.test(sub)) throw new AppError('UNAUTHENTICATED');
  const found = await asService(pool, async (c) => {
    const u = await c.query(`select 1 from app.app_users where id = $1 and status = 'active'`, [sub]);
    if (u.rowCount) return 'staff' as const;
    if (staffOnly) return null;
    const s = await c.query(`select 1 from app.students where id = $1 and status = 'active'`, [sub]);
    return s.rowCount ? ('student' as const) : null;
  });
  if (!found) throw new AppError('UNAUTHENTICATED');
  return { kind: found, id: sub, requestId: String(req.id) };
}
