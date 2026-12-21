import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import { z, ZodError, type ZodTypeAny } from 'zod';
import type pg from 'pg';
import { AppError, asService, callFn, withPrincipal, type Principal } from '@gu/db';
import { resolvePrincipal, signDevToken } from './auth.js';
import type { Config } from './config.js';
import { makeStorage, type Storage } from './storage.js';
import { registerEngagementRoutes } from './routes/engagements.js';
import { registerOpportunityRoutes } from './routes/opportunities.js';
import { registerStudentRoutes } from './routes/student.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerMiscRoutes } from './routes/misc.js';
import { registerExportRoutes } from './routes/exports.js';
import { buildOpenApi, type RouteInfo } from './openapi.js';

declare module 'fastify' {
  interface FastifyRequest { principal: Principal }
  interface FastifyInstance { routeTable: { method: string; url: string }[] }
}

export interface Ctx {
  app: FastifyInstance; pool: pg.Pool; cfg: Config; storage: Storage;
  /** Runs `fn` as the caller inside one transaction with RLS applied. */
  db<T>(req: FastifyRequest, fn: (c: pg.PoolClient) => Promise<T>): Promise<T>;
  call<T = any>(req: FastifyRequest, name: string, args?: unknown[]): Promise<T>;
  parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S>;
  /** Mutating endpoint wrapper: honours Idempotency-Key for 24 hours. */
  mutate(req: FastifyRequest, reply: FastifyReply, exec: () => Promise<{ status?: number; body: unknown }>): Promise<unknown>;
  staffOnly(req: FastifyRequest): void;
  studentOnly(req: FastifyRequest): void;
}

/** Bucket key only. It is not trusted for authorization: the token is verified later in preHandler. */
function subjectHint(auth?: string, acting?: string | string[]): string {
  if (typeof acting === 'string') return acting.slice(0, 40);
  try { return String(JSON.parse(Buffer.from((auth ?? '').split('.')[1] ?? '', 'base64url').toString()).sub ?? 'anon').slice(0, 40); } catch { return 'anon'; }
}

export async function buildApp(opts: { pool: pg.Pool; cfg: Config; storage?: Storage }): Promise<FastifyInstance> {
  const { pool, cfg } = opts;
  const app = Fastify({ logger: cfg.NODE_ENV === 'test' ? false : { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] }, genReqId: () => crypto.randomUUID(), bodyLimit: 1_048_576 });
  const storage = opts.storage ?? makeStorage(cfg);
  const registered: RouteInfo[] = [];
  app.addHook('onRoute', (r) => { for (const m of [r.method].flat()) if (m !== 'HEAD' && m !== 'OPTIONS') registered.push({ method: m, url: r.url }); });
  app.decorate('routeTable', registered);

  await app.register(helmet, { global: true });
  await app.register(cors, { origin: cfg.CORS_ORIGINS.split(',').map((s) => s.trim()), credentials: false, allowedHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-acting-user'] });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  await app.register(rateLimit, {
    global: true, max: cfg.RATE_LIMIT_PER_MINUTE, timeWindow: '1 minute',
    keyGenerator: (req) => `${req.ip}:${subjectHint(req.headers.authorization, req.headers['x-acting-user'])}`,
    errorResponseBuilder: () => Object.assign(new Error('RATE_LIMITED'), { statusCode: 429 }),
  });

  app.setErrorHandler((err, req, reply) => {
    let e: AppError;
    if (err instanceof AppError) e = err;
    else if (err instanceof ZodError) e = new AppError('VALIDATION_FAILED', { fields: err.issues.map((i) => i.path.join('.') || '(body)') });
    else if ((err as { statusCode?: number }).statusCode === 429) e = new AppError('RATE_LIMITED', null, 429);
    else if ((err as { statusCode?: number }).statusCode && (err as { statusCode: number }).statusCode < 500) e = new AppError('VALIDATION_FAILED', null, 422);
    else { req.log.error({ err }, 'unhandled'); e = new AppError('INTERNAL', null, 500); }
    // A hidden record and a missing record must be indistinguishable.
    const detail = e.code === 'NOT_FOUND' || e.code === 'INTERNAL' ? undefined : e.detail ?? undefined;
    const message = e.code === 'NOT_FOUND' ? 'Not found' : e.code === 'INTERNAL' ? 'Something went wrong' : e.code;
    return reply.status(e.status).send({ error: { code: e.code, message, ...(detail !== undefined ? { detail } : {}) }, requestId: req.id });
  });
  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' }, requestId: req.id }));

  const publicPaths = [/^\/healthz$/, /^\/api\/v1\/openapi\.json$/, /^\/api\/v1\/auth\/providers$/, /^\/api\/v1\/dev\/login$/, /^\/api\/v1\/storage\/local/];
  app.addHook('preHandler', async (req) => {
    const url = req.url.split('?')[0]!;
    if (publicPaths.some((r) => r.test(url))) return;
    req.principal = await resolvePrincipal(req, pool, cfg);
  });

  const ctx: Ctx = {
    app, pool, cfg, storage,
    db: (req, fn) => withPrincipal(pool, req.principal, fn),
    call: (req, name, args = []) => withPrincipal(pool, req.principal, (c) => callFn(c, name, args)),
    parse: (schema, data) => schema.parse(data ?? {}),
    staffOnly(req) { if (req.principal.kind !== 'staff') throw new AppError('FORBIDDEN'); },
    studentOnly(req) { if (req.principal.kind !== 'student') throw new AppError('FORBIDDEN'); },
    async mutate(req, reply, exec) {
      const key = req.headers['idempotency-key'];
      if (typeof key !== 'string' || key.length < 8 || key.length > 100) {
        const r = await exec(); return reply.status(r.status ?? 200).send(r.body);
      }
      const hit = await asService(pool, (c) => c.query(`select response from app.idempotency_keys where key = $1 and principal_id = $2 and created_at > now() - interval '24 hours'`, [key, req.principal.id]));
      if (hit.rows[0]) { reply.header('Idempotent-Replay', 'true'); return reply.status(hit.rows[0].response.status).send(hit.rows[0].response.body); }
      const r = await exec();
      const status = r.status ?? 200;
      await asService(pool, (c) => c.query(`insert into app.idempotency_keys(key, principal_id, response) values ($1,$2,$3) on conflict do nothing`, [key, req.principal.id, JSON.stringify({ status, body: r.body })]));
      return reply.status(status).send(r.body);
    },
  };

  // RENDER_GIT_COMMIT is set by Render; the release workflow compares it with the commit it deployed. null when run elsewhere.
  app.get('/healthz', async () => ({ ok: true, commit: process.env.RENDER_GIT_COMMIT ?? null }));
  app.get('/api/v1/auth/providers', async () => ({
    providers: [
      { id: 'password', label: 'Email and password', enabled: true },
      { id: 'university_sso', label: 'University single sign-on', enabled: false, note: 'Placeholder. Needs the university identity provider details before it can be enabled.' },
    ],
  }));

  if (cfg.AUTH_DEV_LOGIN && cfg.NODE_ENV !== 'production') {
    // Local development only: stands in for Supabase Auth so the apps run without any hosted account.
    app.post('/api/v1/dev/login', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, async (req) => {
      const { email } = ctx.parse(z.object({ email: z.string().email() }), req.body);
      const r = await asService(pool, async (c) => {
        const u = await c.query(`select id, 'staff' as kind from app.app_users where email = $1 and status = 'active'`, [email.toLowerCase()]);
        if (u.rows[0]) return u.rows[0];
        const s = await c.query(`select id, 'student' as kind from app.students where email = $1 and status = 'active'`, [email.toLowerCase()]);
        return s.rows[0];
      });
      if (!r) throw new AppError('UNAUTHENTICATED');
      return { accessToken: await signDevToken(r.id, cfg), kind: r.kind };
    });
  }

  registerMiscRoutes(ctx);
  registerExportRoutes(ctx);
  registerEngagementRoutes(ctx);
  registerOpportunityRoutes(ctx);
  registerStudentRoutes(ctx);
  registerAdminRoutes(ctx);
  if (cfg.NODE_ENV !== 'production' || cfg.ENABLE_API_DOCS) app.get('/api/v1/openapi.json', async () => buildOpenApi(app.routeTable));
  return app;
}
