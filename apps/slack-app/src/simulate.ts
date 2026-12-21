// Interactive local Slack simulator: pnpm slack:sim
// Needs the local API running (pnpm dev:api) with SLACK_SERVICE_SECRET set the same here. Nothing touches Slack.
import { readFileSync } from 'node:fs';
import readline from 'node:readline';
import { PlacementApi } from './api.js';
import { SlackSimulator } from './simulator.js';

if (process.env.NODE_ENV === 'production') throw new Error('The Slack simulator must not run in production');
const base = process.env.API_URL ?? 'http://127.0.0.1:8787';
// pnpm dev:all keeps its generated secret in .data/dev-secrets.json (git-ignored); use it when the variable is not set.
const fromDevAll = (): string | undefined => { try { return (JSON.parse(readFileSync(new URL('../../../.data/dev-secrets.json', import.meta.url), 'utf8')) as { SLACK_SERVICE_SECRET?: string }).SLACK_SERVICE_SECRET; } catch { return undefined; } };
const secret = process.env.SLACK_SERVICE_SECRET || fromDevAll();
if (!secret) { console.error('SLACK_SERVICE_SECRET is required (use the same value as the local API), or start the stack with pnpm dev:all first.'); process.exit(1); }
const members: Record<string, string> = {};
for (const pair of (process.env.SIM_MEMBERS ?? 'U0COORDA=coordinator.a,U0COORDB=coordinator.b,U0TEAMLD1=team.lead.1,U0TEAMLD2=team.lead.2,U0COORDC=coordinator.c,U0COORDD=coordinator.d,U0COORDE=coordinator.e,U0MANAGER=manager.test,U0ADMIN=somya.sharma').split(',')) {
  const [id, who] = pair.split('='); if (id && who) members[id] = who.includes('@') ? who : `${who}@placement-test.example`;
}
const sim = new SlackSimulator(new PlacementApi(base, secret), members);
let me = Object.keys(members)[0]!;
const help = `Commands:
  as <slackId>            switch member (${Object.keys(members).join(', ')})
  home                    open the App Home
  click <action> [value]  press a button; the action and value are shown in brackets on screen
  fill k=v k=v ...        fill input blocks of the open modal (by block id) and submit it; "submit" alone submits as is
  close                   close the open modal
  cmd <text>              run /placement <text>
  screen                  show what the member sees now
  quit`;
console.log(`Slack simulator as ${me} (${members[me]}). ${help}`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: `${me}> ` });
rl.prompt();
// Lines are handled one at a time, so piped input behaves the same as typing.
for await (const line of rl) {
  const [cmd, ...rest] = line.trim().split(/\s+/);
  try {
    if (cmd === 'quit' || cmd === 'exit') break;
    else if (cmd === 'as') { if (!members[rest[0]!]) throw new Error('unknown member'); me = rest[0]!; }
    else if (cmd === 'home') console.log(await sim.openHome(me));
    else if (cmd === 'click') console.log(await sim.click(me, rest[0]!, rest.slice(1).join(' ') || undefined));
    else if (cmd === 'fill' || cmd === 'submit') {
      const values: Record<string, string> = {}; for (const kv of rest) { const i = kv.indexOf('='); if (i > 0) values[kv.slice(0, i)] = kv.slice(i + 1).replace(/_/g, ' '); }
      const r = await sim.submit(me, values); console.log(r.ok ? r.screen : `Errors: ${JSON.stringify(r.errors)}`);
    } else if (cmd === 'close') { await sim.close(me); console.log(sim.screen(me)); }
    else if (cmd === 'cmd') console.log(await sim.command(me, rest.join(' ')));
    else if (cmd === 'screen') console.log(sim.screen(me));
    else if (cmd) console.log(help);
  } catch (e) { console.log(`Error: ${(e as Error).message}`); }
  rl.setPrompt(`${me}> `); rl.prompt();
}
rl.close();
