import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ADMIN, STUDENT, signIn } from './helpers';

// Automated WCAG 2.1 A and AA checks on every screen. Automated rules find roughly a third of accessibility problems,
// so a clean run is necessary but not sufficient: keyboard use and screen reader behaviour still need a manual pass.
const scan = async (page: Page, label: string) => {
  await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10_000 });
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = r.violations.map((v) => `${label}: ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  return found;
};

test('Admin Console has no automated WCAG A or AA violations on any screen', async ({ page }) => {
  await signIn(page, ADMIN, 'somya.sharma'); const all: string[] = [];
  all.push(...await scan(page, 'admin sign-in done'));
  for (const name of ['Overview', 'Notifications', 'Leads', 'Opportunities', 'Reports', 'Students', 'Company master', 'Users', 'Teams and hierarchy', 'Departments and courses', 'Roles and permissions', 'Settings', 'Audit log']) {
    const b = page.getByRole('button', { name, exact: true }); if (!(await b.count())) continue;
    await b.click(); all.push(...await scan(page, `admin ${name}`));
  }
  await page.getByRole('button', { name: 'Leads', exact: true }).click(); await page.getByRole('table').getByRole('button').first().click();
  all.push(...await scan(page, 'admin lead detail dialog'));
  expect(all).toEqual([]);
});

test('Student Portal has no automated WCAG A or AA violations on any screen', async ({ page }) => {
  await page.goto(STUDENT); const login = await scan(page, 'student sign-in');
  await signIn(page, STUDENT, 'ananya.verma'); const all: string[] = [...login];
  for (const name of ['Dashboard', 'Opportunities', 'My applications', 'Drives', 'Profile', 'Notifications']) { await page.getByRole('button', { name, exact: true }).click(); all.push(...await scan(page, `student ${name}`)); }
  await page.getByRole('button', { name: 'Opportunities', exact: true }).click(); await page.getByRole('button', { name: 'View details' }).first().click();
  all.push(...await scan(page, 'student opportunity detail'));
  expect(all).toEqual([]);
});
