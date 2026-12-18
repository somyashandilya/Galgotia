import { expect, type Page, type APIRequestContext } from '@playwright/test';
export const API = process.env.E2E_API ?? 'http://127.0.0.1:8787';
export const ADMIN = 'http://127.0.0.1:5174'; export const STUDENT = 'http://127.0.0.1:5173';
export const mail = (l: string) => `${l}@placement-test.example`;

const cache = new Map<string, string>();
export async function token(req: APIRequestContext, login: string): Promise<string> {
  if (cache.has(login)) return cache.get(login)!;
  const r = await req.post(`${API}/api/v1/dev/login`, { data: { email: mail(login) } }); expect(r.ok(), `login ${login}`).toBeTruthy(); const t = (await r.json()).accessToken as string; cache.set(login, t); return t;
}
export async function call(req: APIRequestContext, login: string, method: 'get' | 'post' | 'patch' | 'put', path: string, data?: unknown) {
  const t = await token(req, login);
  const r = await req[method](`${API}${path}`, { headers: { authorization: `Bearer ${t}`, ...(method !== 'get' ? { 'idempotency-key': crypto.randomUUID() } : {}) }, data });
  return { status: r.status(), body: await r.json().catch(() => null) };
}
/** Signs in through the real login form (dev account picker). */
export async function signIn(page: Page, base: string, login: string) {
  await page.goto(base); await page.getByLabel('Test account').selectOption(mail(login)); await page.getByRole('button', { name: 'Sign in' }).click();
}
