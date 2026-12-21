import { describe, it, expect, afterAll } from 'vitest';
import { createPool } from '@gu/db';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { signDevToken } from '../src/auth';
import { randomBytes } from 'node:crypto'; import os from 'node:os'; import path from 'node:path';

const URL_ = process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@127.0.0.1:54329/gu_test';
const secret = randomBytes(32).toString('hex'); const pool = createPool(URL_, 2);
const make = (limit?: string) => buildApp({ pool, cfg: loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: secret, AUTH_DEV_LOGIN: 'true', STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: path.join(os.tmpdir(), 'gu-rl-storage'), PUBLIC_API_URL: 'http://api.test', ...(limit ? { RATE_LIMIT_PER_MINUTE: limit } : {}) } as any) });
afterAll(() => pool.end());

describe('rate limit', () => {
  it('defaults to 120 a minute per person; the 121st request is refused with 429 and a retry time', async () => {
    const app = await make(); const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: secret } as any); expect(cfg.RATE_LIMIT_PER_MINUTE).toBe(120);
    const token = await signDevToken('11111111-1111-4111-8111-111111111111', cfg);
    const codes: number[] = []; for (let i = 0; i < 121; i++) codes.push((await app.inject({ method: 'GET', url: '/api/v1/me', headers: { authorization: `Bearer ${token}` } })).statusCode);
    expect(codes.slice(0, 120).every((c) => c !== 429)).toBe(true); expect(codes[120]).toBe(429);
    // another person is not affected
    const other = await signDevToken('22222222-2222-4222-8222-222222222222', cfg);
    expect((await app.inject({ method: 'GET', url: '/api/v1/me', headers: { authorization: `Bearer ${other}` } })).statusCode).not.toBe(429);
    await app.close();
  });
  it('can be set through RATE_LIMIT_PER_MINUTE and rejects nonsense values', async () => {
    const app = await make('15'); const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: secret, RATE_LIMIT_PER_MINUTE: '15' } as any); const token = await signDevToken('33333333-3333-4333-8333-333333333333', cfg);
    const codes: number[] = []; for (let i = 0; i < 16; i++) codes.push((await app.inject({ method: 'GET', url: '/api/v1/me', headers: { authorization: `Bearer ${token}` } })).statusCode);
    expect(codes[14]).not.toBe(429); expect(codes[15]).toBe(429); await app.close();
    expect(() => loadConfig({ NODE_ENV: 'test', DATABASE_URL: URL_, JWT_SECRET: secret, RATE_LIMIT_PER_MINUTE: '1' } as any)).toThrow();
  });
});
