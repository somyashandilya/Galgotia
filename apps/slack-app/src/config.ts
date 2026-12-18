import { z } from 'zod';
const schema = z.object({
  SLACK_BOT_TOKEN: z.string().min(1),
  SLACK_SIGNING_SECRET: z.string().min(1).optional(),
  SLACK_APP_TOKEN: z.string().min(1).optional(),
  SLACK_SERVICE_SECRET: z.string().min(32),
  API_URL: z.string().url().default('http://localhost:8787'),
  /** The only workspace this app may run in. */
  SLACK_WORKSPACE_URL: z.string().url().default('https://galgotias1.slack.com/'),
  PORT: z.coerce.number().default(3000),
});
export type SlackConfig = z.infer<typeof schema>;
export function loadSlackConfig(env: NodeJS.ProcessEnv = process.env): SlackConfig {
  const c = schema.parse(env);
  if (!c.SLACK_APP_TOKEN && !c.SLACK_SIGNING_SECRET) throw new Error('Set SLACK_SIGNING_SECRET (HTTP mode) or SLACK_APP_TOKEN (Socket Mode)');
  return c;
}
