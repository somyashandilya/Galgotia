import { describe, it, expect, afterAll } from 'vitest';
import http from 'node:http';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { loadConfig } from '../src/config';
import { verifyBearer } from '../src/auth';

const SECRET = 'x'.repeat(40); const base = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://unused', JWT_SECRET: SECRET };
const hs = (claims: Record<string, unknown> = {}, aud = 'authenticated') => { const t = new SignJWT({ role: 'authenticated', ...claims }).setProtectedHeader({ alg: 'HS256' }).setSubject('u-1').setAudience(aud).setExpirationTime('5m'); return t; };
const key = new TextEncoder().encode(SECRET);

describe('token verification', () => {
  it('accepts a valid token and refuses a wrong audience, an expired token and a different secret', async () => {
    const cfg = loadConfig(base as any);
    expect(await verifyBearer(await hs().sign(key), cfg)).toBe('u-1');
    await expect(verifyBearer(await hs({}, 'someone-else').sign(key), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(verifyBearer(await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject('u-1').setAudience('authenticated').setExpirationTime('-1m').sign(key), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(verifyBearer(await hs().sign(new TextEncoder().encode('y'.repeat(40))), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
  it('checks the issuer when JWT_ISSUER is set', async () => {
    const cfg = loadConfig({ ...base, JWT_ISSUER: 'https://proj.supabase.co/auth/v1' } as any);
    expect(await verifyBearer(await hs().setIssuer('https://proj.supabase.co/auth/v1').sign(key), cfg)).toBe('u-1');
    await expect(verifyBearer(await hs().sign(key), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(verifyBearer(await hs().setIssuer('https://other.supabase.co/auth/v1').sign(key), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});

describe('token verification with a remote key set (JWKS)', () => {
  let hits = 0; let server: http.Server; let url = '';
  afterAll(() => new Promise<void>((r) => server?.close(() => r())));
  it('fetches the signing keys once and not on every request; refuses tokens from another key and the legacy HS256 algorithm', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256'); const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
    server = http.createServer((_q, res) => { hits++; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${(server.address() as any).port}/jwks.json`;
    const cfg = loadConfig({ ...base, JWKS_URL: url } as any);
    const sign = (k: any) => new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: 'k1' }).setSubject('u-2').setAudience('authenticated').setExpirationTime('5m').sign(k);
    for (let i = 0; i < 5; i++) expect(await verifyBearer(await sign(privateKey), cfg)).toBe('u-2');
    expect(hits).toBe(1);
    const other = await generateKeyPair('ES256');
    await expect(verifyBearer(await sign(other.privateKey), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(verifyBearer(await hs().setProtectedHeader({ alg: 'HS256', kid: 'k1' }).sign(key), cfg)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});
