// Writes docs/openapi.json from the routes the API really registers. Needs no database connection.
import { writeFileSync } from 'node:fs';
import { createPool } from '@gu/db';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { buildOpenApi } from './openapi.js';

const cfg = loadConfig({ NODE_ENV: 'development', DATABASE_URL: 'postgresql://unused@127.0.0.1:1/unused', JWT_SECRET: 'x'.repeat(40), AUTH_DEV_LOGIN: 'true', SLACK_SERVICE_SECRET: 'y'.repeat(40), STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: '/tmp/openapi-unused' } as NodeJS.ProcessEnv);
const app = await buildApp({ pool: createPool(cfg.DATABASE_URL, 1), cfg });
const out = process.argv[2] ?? 'docs/openapi.json';
writeFileSync(out, JSON.stringify(buildOpenApi(app.routeTable), null, 2) + '\n');
console.log(`Wrote ${out}`);
await app.close();
process.exit(0);
