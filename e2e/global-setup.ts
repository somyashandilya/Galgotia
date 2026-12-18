import { execFileSync } from 'node:child_process';
export default async function setup() {
  execFileSync('bash', ['scripts/db-reset.sh', '--seed'], { env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL! }, stdio: 'pipe' });
}
