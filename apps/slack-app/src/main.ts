import pkg from '@slack/bolt';
import { loadSlackConfig } from './config.js';
import { PlacementApi } from './api.js';
import { registerHandlers } from './handlers.js';

const { App, LogLevel } = pkg as any;
const cfg = loadSlackConfig();
const socketMode = !!cfg.SLACK_APP_TOKEN;
const app = new App({
  token: cfg.SLACK_BOT_TOKEN, ...(socketMode ? { socketMode: true, appToken: cfg.SLACK_APP_TOKEN } : { signingSecret: cfg.SLACK_SIGNING_SECRET }),
  logLevel: LogLevel.INFO, port: cfg.PORT,
  customRoutes: [{ path: '/healthz', method: ['GET'], handler: (_req: any, res: any) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, commit: process.env.RENDER_GIT_COMMIT ?? null })); } }],
});
registerHandlers(app, { api: new PlacementApi(cfg.API_URL, cfg.SLACK_SERVICE_SECRET) });

// This app may only ever run in the Galgotias University workspace.
const auth = await app.client.auth.test({ token: cfg.SLACK_BOT_TOKEN });
if (String(auth.url) !== cfg.SLACK_WORKSPACE_URL) { console.error(`Refusing to start: bot belongs to ${auth.url}, expected ${cfg.SLACK_WORKSPACE_URL}`); process.exit(1); }
await app.start(cfg.PORT);   // Render and similar hosts assign the port through PORT
console.log(`Placement Slack app running (${socketMode ? 'Socket Mode' : 'HTTP'}) in ${auth.url}`);
