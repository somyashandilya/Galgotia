import { test, expect, type Page } from '@playwright/test';
import { ADMIN, STUDENT, signIn, token } from './helpers';

/** Every screen of both apps loads for the right roles without console errors or failed API calls. Screenshots go to test-results/screens. */
function watch(page: Page) {
  const bad: string[] = [];
  page.on('pageerror', (e) => bad.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED/.test(m.text())) bad.push('console: ' + m.text()); });   // the tunnel error is the Google Fonts request being blocked by this sandbox
  page.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  return bad;
}

const ADMIN_PAGES = ['Overview', 'Notifications', 'Leads', 'Opportunities', 'Reports', 'Company master', 'Users', 'Teams and hierarchy', 'Departments and courses', 'Roles and permissions', 'Settings', 'Audit log'];
test('Super Admin: every Admin Console screen loads cleanly', async ({ page }) => {
  const bad = watch(page); await signIn(page, ADMIN, 'somya.sharma');
  for (const name of ADMIN_PAGES) {
    await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
    await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10_000 });
    await page.screenshot({ path: `test-results/screens/admin-${name.toLowerCase().replace(/\W+/g, '-')}.png`, fullPage: true });
  }
  expect(bad).toEqual([]);
});

test('Placement Manager sees management screens but not user administration', async ({ page }) => {
  const bad = watch(page); await signIn(page, ADMIN, 'manager.test');
  for (const name of ['Overview', 'Leads', 'Opportunities', 'Reports', 'Company master', 'Audit log']) { await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10_000 }); }
  for (const hidden of ['Users', 'Teams and hierarchy', 'Departments and courses', 'Settings']) await expect(page.getByRole('button', { name: hidden, exact: true })).toHaveCount(0);
  expect(bad).toEqual([]);
});

test('Team Lead and Coordinator screens load cleanly', async ({ page }) => {
  const bad = watch(page);
  await signIn(page, ADMIN, 'team.lead.2'); for (const name of ['Overview', 'Leads', 'Opportunities', 'Reports']) { await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10_000 }); }
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, ADMIN, 'coordinator.e'); for (const name of ['Overview', 'Leads', 'Opportunities']) { await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10_000 }); }
  expect(bad).toEqual([]);
});

test('Student: every Student Portal screen loads cleanly', async ({ page }) => {
  const bad = watch(page); await signIn(page, STUDENT, 'priya.nair');
  for (const [name, heading] of [['Dashboard', /Welcome, Priya/], ['Opportunities', 'Opportunities'], ['My applications', 'My applications'], ['Drives', 'Drives'], ['Profile', 'Profile'], ['Notifications', 'Notifications']] as const) {
    await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10_000 });
    await page.screenshot({ path: `test-results/screens/student-${name.toLowerCase().replace(/\W+/g, '-')}.png`, fullPage: true });
  }
  expect(bad).toEqual([]);
});

test('A student token cannot open the Admin Console, and a staff token cannot open the Student Portal', async ({ page, request }) => {
  const asToken = async (base: string, login: string) => { const t = await token(request, login); await page.goto(base); await page.evaluate((x) => sessionStorage.setItem('gu.token', x), t); await page.goto(base); };
  await asToken(ADMIN, 'rahul.sharma'); await expect(page.getByText('This account is not a placement staff account.')).toBeVisible();
  await asToken(STUDENT, 'coordinator.a'); await expect(page.getByText('This account is not a student account.')).toBeVisible();
});
