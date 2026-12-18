import { createPool } from '@gu/db';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import fs from 'node:fs';

// Loads .env for local development only. Deployed environments inject variables directly.
const envFile = new URL('../../../.env', import.meta.url);
if (process.env.NODE_ENV !== 'production' && fs.existsSync(envFile)) process.loadEnvFile(envFile);

const cfg = loadConfig();
const pool = createPool(cfg.DATABASE_URL);
const app = await buildApp({ pool, cfg });
await app.listen({ port: cfg.PORT, host: '0.0.0.0' });
