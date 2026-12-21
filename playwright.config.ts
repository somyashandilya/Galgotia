import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';

/** Browser end-to-end tests. Local only: a throwaway database and a random signing secret per run. */
const DB = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:54329/gu_e2e';
const secret = randomBytes(32).toString('hex');
const api = 'http://127.0.0.1:8787';
const slackSecret = process.env.E2E_SLACK_SECRET ?? randomBytes(32).toString('hex');   // shared by the API and the Slack simulator inside the combined test
process.env.E2E_DATABASE_URL = DB; process.env.E2E_API = api; process.env.E2E_SLACK_SECRET = slackSecret;

export default defineConfig({
  testDir: 'e2e', timeout: 60_000, fullyParallel: false, workers: 1, retries: 0, reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: { channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'pnpm --filter @gu/api start', url: `${api}/healthz`, reuseExistingServer: false, timeout: 60_000,
      env: { DATABASE_URL: DB, JWT_SECRET: secret, AUTH_DEV_LOGIN: 'true', RATE_LIMIT_PER_MINUTE: '600', SLACK_SERVICE_SECRET: slackSecret, NODE_ENV: 'development', PORT: '8787', STORAGE_LOCAL_DIR: '.data/e2e-storage', CORS_ORIGINS: 'http://127.0.0.1:5173,http://127.0.0.1:5174', PUBLIC_API_URL: api } },
    { command: 'pnpm --filter @gu/student-portal exec vite --host 127.0.0.1 --port 5173', url: 'http://127.0.0.1:5173', reuseExistingServer: false, env: { VITE_API_URL: api, VITE_AUTH_MODE: 'dev' } },
    { command: 'pnpm --filter @gu/admin-console exec vite --host 127.0.0.1 --port 5174', url: 'http://127.0.0.1:5174', reuseExistingServer: false, env: { VITE_API_URL: api, VITE_AUTH_MODE: 'dev' } },
  ],
});
