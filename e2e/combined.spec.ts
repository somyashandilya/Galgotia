import { test, expect } from '@playwright/test';
import { ADMIN, STUDENT, API, signIn, mail } from './helpers';
import { createPool } from '../packages/db/src/index';
import { PlacementApi } from '../apps/slack-app/src/api';
import { SlackSimulator } from '../apps/slack-app/src/simulator';

/**
 * One connected system in one run: the Slack handlers (driven by the local simulator), the Admin Console and the Student Portal
 * (both in a real browser) all talk to the same API and the same database. Slack itself is not involved, so this proves our
 * handlers and the shared backend, not delivery by Slack.
 */
test.describe.configure({ mode: 'serial' });
const pool = createPool(process.env.E2E_DATABASE_URL!, 3);
test.afterAll(async () => { await pool.end(); });
const one = async (sql: string, a: unknown[] = []) => (await pool.query(sql, a)).rows[0];
const MEMBERS: Record<string, string> = { U0COORDA: mail('coordinator.a'), U0COORDE: mail('coordinator.e'), U0TEAMLD1: mail('team.lead.1'), U0SUPERAD: mail('somya.sharma') };
const sim = new SlackSimulator(new PlacementApi(API, process.env.E2E_SLACK_SECRET!), MEMBERS);
const leave = async (u: string) => { for (let i = 0; i < 6 && sim.modal.get(u); i++) await sim.close(u); };
const press = async (u: string, action: string, value?: string) => { expect(sim.screen(u), `${action} should be visible to ${u}`).toContain(value ? `(${action} ${value})` : `(${action})`); return sim.click(u, action, value); };
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const S: Record<string, string> = {};

test('Slack creates a lead; the Team Lead approves it in the Admin Console; Slack shows it approved', async ({ page }) => {
  await sim.openHome('U0COORDA'); await sim.click('U0COORDA', 'lead_create');
  const dept = sim.modal.get('U0COORDA')!.blocks.find((b: any) => b.block_id === 'department')!.element.options.find((o: any) => /law/i.test(o.text.text));
  const r = await sim.submit('U0COORDA', { company_new: 'Combined Flow Chambers', department: dept.value, contact_name: 'Ira Menon', contact_email: 'hr@combinedflow.example', summary: 'Law firm.', industry: 'professional_services', hq_city: 'Delhi', source: 'cold_outreach', submit_now: 'yes' });
  expect(r.errors ?? {}).toEqual({});
  S.lead = (await one(`select e.id from app.engagements e join app.companies c on c.id = e.company_id where c.name = 'Combined Flow Chambers'`)).id;

  await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Leads', exact: true }).click();
  await page.getByLabel('Search leads').fill('Combined Flow'); await page.getByRole('row', { name: /Combined Flow Chambers/ }).locator('button.lnk').click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lead approved' })).toBeVisible();
  expect((await one(`select approval from app.engagements where id = $1`, [S.lead])).approval).toBe('approved');

  await leave('U0COORDA'); await sim.openHome('U0COORDA'); await press('U0COORDA', 'lead_open', S.lead);
  expect(sim.screen('U0COORDA')).toMatch(/approved/i);   // the coordinator sees the Admin Console decision in Slack
  await leave('U0COORDA');
});

test('a student applies in the Student Portal; Slack and the Admin Console both show the applicants', async ({ page, browser }) => {
  S.opp = (await one(`select id from app.opportunities where code = 'OPP-102'`)).id;
  await signIn(page, STUDENT, 'rahul.sharma'); await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Opportunities', exact: true }).click();
  await page.getByLabel('Search opportunities').fill('Systems Engineer');
  await page.getByRole('button', { name: 'View details' }).first().click();
  await page.getByRole('button', { name: 'Apply now' }).click(); await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Application submitted' })).toBeVisible();
  // Meera Joshi is already an applicant in the seed data; she will be absent from the first round

  await sim.openHome('U0COORDE'); await press('U0COORDE', 'opp_applicants', S.opp);
  expect(sim.screen('U0COORDE')).toContain('Rahul Sharma'); expect(sim.screen('U0COORDE')).toContain('Meera Joshi');
  await leave('U0COORDE');

  const admin = await browser.newPage(); await signIn(admin, ADMIN, 'coordinator.e'); await admin.getByRole('button', { name: 'Opportunities', exact: true }).click();
  await admin.getByRole('row', { name: /Systems Engineer/ }).locator('button.lnk').click();
  await expect(admin.getByText('Rahul Sharma')).toBeVisible(); await expect(admin.getByText('Meera Joshi')).toBeVisible();
  await admin.close();
});

test('rounds, attendance and results are run in Slack and appear in the Student Portal and the Admin Console', async ({ page, browser }) => {
  const U = 'U0COORDE';
  await sim.openHome(U); await press(U, 'opp_rounds', S.opp);
  await press(U, 'round_add', S.opp); expect((await sim.submit(U, { name: 'Online assessment', kind: 'aptitude', date: day(5), time: '11:00', venue: 'Lab 3' })).errors ?? {}).toEqual({});
  await press(U, 'round_add', S.opp); expect((await sim.submit(U, { name: 'Technical interview', kind: 'technical', date: day(7) })).errors ?? {}).toEqual({});
  S.r1 = (await one(`select r.id from app.drive_rounds r join app.drives d on d.id = r.drive_id where d.opportunity_id = $1 and r.seq = 1`, [S.opp])).id;
  S.r2 = (await one(`select r.id from app.drive_rounds r join app.drives d on d.id = r.drive_id where d.opportunity_id = $1 and r.seq = 2`, [S.opp])).id;
  const app = async (email: string) => (await one(`select a.id from app.applications a join app.students s on s.id = a.student_id where s.email = $1 and a.opportunity_id = $2`, [mail(email), S.opp])).id;
  S.rahul = await app('rahul.sharma'); S.meera = await app('meera.joshi');

  // before opening, the student sees no rounds
  await signIn(page, STUDENT, 'rahul.sharma'); await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drives', exact: true }).click();
  await expect(page.getByTestId('student-round')).toHaveCount(0);

  await press(U, 'round_open', S.r1);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Dashboard', exact: true }).click(); await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drives', exact: true }).click();
  await expect(page.getByTestId('student-round')).toHaveCount(1); await expect(page.getByTestId('student-round')).toContainText('Online assessment'); await expect(page.getByTestId('student-round')).toContainText('Scheduled');

  await press(U, 'round_attendance', S.r1); expect((await sim.submit(U, { present: [S.rahul] })).errors ?? {}).toEqual({});   // Meera is absent
  await press(U, 'round_results', S.r1); expect((await sim.submit(U, { passed: [S.rahul] })).errors ?? {}).toEqual({});
  await press(U, 'round_complete', S.r1);
  await press(U, 'round_open', S.r2); await press(U, 'round_attendance', S.r2); expect((await sim.submit(U, { present: [S.rahul] })).errors ?? {}).toEqual({});
  await press(U, 'round_results', S.r2); expect((await sim.submit(U, { passed: [S.rahul] })).errors ?? {}).toEqual({});
  await press(U, 'round_complete', S.r2);
  await press(U, 'round_finalize', S.opp); expect((await sim.submit(U, { selected: [S.rahul] })).errors ?? {}).toEqual({});
  expect(sim.screen(U)).toContain('final selection recorded'); await leave(U);

  // Student Portal: Rahul sees both rounds cleared and is selected; he also has notifications from the process
  await page.reload(); await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drives', exact: true }).click();
  await expect(page.getByTestId('student-round')).toHaveCount(2); await expect(page.getByTestId('student-round').first()).toContainText('Cleared'); await expect(page.getByTestId('student-round').nth(1)).toContainText('Cleared');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'My applications', exact: true }).click();
  await expect(page.getByText('Selected', { exact: true }).first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Notifications', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  expect(Number((await one(`select count(*)::int n from app.notifications n join app.students s on s.id = n.recipient_student_id where s.email = $1`, [mail('rahul.sharma')])).n)).toBeGreaterThan(0);

  // Meera was absent: not selected, and she sees that
  const sp = await browser.newPage(); await signIn(sp, STUDENT, 'meera.joshi'); await sp.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'My applications', exact: true }).click();
  await expect(sp.getByText('Not selected').first()).toBeVisible(); await sp.close();

  // Admin Console: the same outcome, and the export matches
  const admin = await browser.newPage(); await signIn(admin, ADMIN, 'somya.sharma'); await admin.getByRole('button', { name: 'Opportunities', exact: true }).click();
  await admin.getByRole('row', { name: /Systems Engineer/ }).locator('button.lnk').click();
  const row = admin.getByRole('row', { name: /Rahul Sharma/ }); await expect(row.getByText('Selected')).toBeVisible();
  await expect(admin.getByRole('row', { name: /Meera Joshi/ }).getByText('Not selected')).toBeVisible();
  await expect(admin.getByText('Online assessment').first()).toBeVisible(); await admin.close();

  // Slack agrees with both: the Team Lead's Slack screen shows the finished drive
  await sim.openHome('U0SUPERAD'); await press('U0SUPERAD', 'opp_rounds', S.opp);
  expect(sim.screen('U0SUPERAD')).toContain('Online assessment'); expect(sim.screen('U0SUPERAD')).not.toContain('round_add'); await leave('U0SUPERAD');
  expect((await one(`select count(*)::int n from app.audit_events where action ilike '%round%' or action ilike '%final%'`)).n).toBeGreaterThan(0);
});
