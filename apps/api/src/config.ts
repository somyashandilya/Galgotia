import { z } from 'zod';

const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(8787),
  DATABASE_URL: z.string().min(1),
  /** HS256 secret shared with Supabase Auth (Project Settings, JWT secret) or the local dev signer. */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWKS_URL: z.string().url().optional(),
  JWT_AUDIENCE: z.string().default('authenticated'),
  /** When set, tokens must carry this issuer. For Supabase: https://<project-ref>.supabase.co/auth/v1 */
  JWT_ISSUER: z.string().url().optional(),
  /** Local sign-in without Supabase. Refused when NODE_ENV=production. */
  AUTH_DEV_LOGIN: bool,
  /** HMAC secret that only the Slack app and the API know. */
  SLACK_SERVICE_SECRET: z.string().min(32).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:5174'),
  STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('.data/storage'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('student-documents'),
  /** Serve /api/v1/openapi.json. Always on outside production; set true to publish it in production. */
  ENABLE_API_DOCS: bool,
  PUBLIC_API_URL: z.string().default('http://localhost:8787'),
  /** Requests allowed per signed-in person per minute. 120 suits people; automated test runs that act as one person all day need more. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).max(10000).default(120),
});
export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = schema.parse(env);
  if (c.NODE_ENV === 'production') {
    if (c.AUTH_DEV_LOGIN) throw new Error('AUTH_DEV_LOGIN must be false in production');
    if (c.STORAGE_DRIVER === 'local') throw new Error('STORAGE_DRIVER=supabase is required in production');
    if (!c.JWKS_URL && !c.JWT_SECRET) throw new Error('JWT verification is not configured');
  }
  if (c.STORAGE_DRIVER === 'supabase' && (!c.SUPABASE_URL || !c.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for the supabase storage driver');
  }
  return c;
}
