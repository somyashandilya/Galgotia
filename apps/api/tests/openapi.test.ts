import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import SwaggerParser from '@apidevtools/swagger-parser';
import { createPool } from '@gu/db';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { ROUTES, buildOpenApi } from '../src/openapi';
import type { FastifyInstance } from 'fastify';

const base = { DATABASE_URL: 'postgresql://unused@127.0.0.1:1/unused', JWT_SECRET: 'x'.repeat(40), AUTH_DEV_LOGIN: 'true', SLACK_SERVICE_SECRET: 'y'.repeat(40), STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: '/tmp/openapi-test', PUBLIC_API_URL: 'http://api.test' };
const pool = createPool(base.DATABASE_URL, 1);
let app: FastifyInstance;
beforeAll(async () => { app = await buildApp({ pool, cfg: loadConfig({ ...base, NODE_ENV: 'test' } as any) }); });
afterAll(async () => { await app.close(); await pool.end(); });

describe('OpenAPI description', () => {
  it('documents every route the API registers, and nothing that does not exist', () => {
    const real = new Set(app.routeTable.map((r) => `${r.method} ${r.url}`));
    expect([...real].filter((k) => !ROUTES[k]).sort()).toEqual([]);
    expect(Object.keys(ROUTES).filter((k) => !real.has(k)).sort()).toEqual([]);
  });
  it('every POST, PUT and PATCH declares its request body or says it takes none', () => {
    const missing = Object.entries(ROUTES).filter(([k, e]) => /^(POST|PUT|PATCH) /.test(k) && !e.body).map(([k]) => k);
    expect(missing).toEqual([]);
  });
  it('is a valid OpenAPI 3.1 document', async () => {
    const doc = buildOpenApi(app.routeTable);
    await expect(SwaggerParser.validate(structuredClone(doc) as any)).resolves.toBeTruthy();
    expect(Object.keys(doc.paths['/api/v1/rounds/{id}/results']!)).toEqual(['post']);
  });
  it('request bodies come from the contracts the handlers validate with', () => {
    const doc: any = buildOpenApi(app.routeTable);
    const body = doc.paths['/api/v1/engagements/{id}/return'].post.requestBody.content['application/json'].schema;
    expect(body.properties.reason.maxLength).toBe(2000);
    const rounds = doc.paths['/api/v1/rounds/{id}/results'].post.requestBody.content['application/json'].schema;
    expect(rounds.properties.entries.items.properties.result.enum).toEqual(['passed', 'failed']);
  });
  it('the committed docs/openapi.json is current (run pnpm openapi after changing routes)', () => {
    const committed = JSON.parse(readFileSync(path.resolve(__dirname, '../../../docs/openapi.json'), 'utf8'));
    expect(committed).toEqual(JSON.parse(JSON.stringify(buildOpenApi(app.routeTable))));
  });
  it('is served without sign-in outside production and not at all in production unless enabled', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/openapi.json' });
    expect(r.statusCode).toBe(200); expect(r.json().openapi).toBe('3.1.0');
    const prod = (extra: object = {}) => buildApp({ pool, cfg: loadConfig({ ...base, AUTH_DEV_LOGIN: 'false', NODE_ENV: 'production', STORAGE_DRIVER: 'supabase', SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'placeholder', ...extra } as any) });
    const p1 = await prod(); expect((await p1.inject({ method: 'GET', url: '/api/v1/openapi.json' })).statusCode).toBe(404); await p1.close();
    const p2 = await prod({ ENABLE_API_DOCS: 'true' }); expect((await p2.inject({ method: 'GET', url: '/api/v1/openapi.json' })).statusCode).toBe(200); await p2.close();
  });
});
