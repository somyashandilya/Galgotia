import { test, expect } from '@playwright/test';
import { ADMIN, STUDENT, call, signIn } from './helpers';

// Items found by comparing the apps with the approved wireframe: Overview charts, reporting hierarchy, unassigned coordinators,
// the student profile completion checklist and clearing filters.
test('Super Admin Overview shows leads by department and by team', async ({ page }) => {
  await signIn(page, ADMIN, 'somya.sharma');
  await expect(page.getByRole('heading', { name: 'Leads by department' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Leads by team' })).toBeVisible();
  const bars = page.getByRole('img', { name: /of \d+ leads$/ }); expect(await bars.count()).toBeGreaterThan(3);
});

test('Teams screen draws the reporting hierarchy and lets an unassigned coordinator be placed in a team', async ({ page, request }) => {
  const created = await call(request, 'somya.sharma', 'post', '/api/v1/admin/users', { email: 'new.coordinator@placement-test.example', fullName: 'Nina Newjoiner', role: 'coordinator', teamId: null });
  expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
  await signIn(page, ADMIN, 'somya.sharma'); await page.getByRole('button', { name: 'Teams and hierarchy', exact: true }).click();
  const tree = page.getByRole('group', { name: 'Reporting hierarchy' });
  await expect(tree.getByText('Super Admin', { exact: true })).toBeVisible(); await expect(tree.getByText('Placement Manager', { exact: true })).toBeVisible();
  await expect(tree.getByText('Team 1', { exact: true })).toBeVisible(); await expect(tree.getByText('Team 2', { exact: true })).toBeVisible();
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Unassigned coordinators' }) });
  await expect(card.getByText('Nina Newjoiner')).toBeVisible();
  await card.getByLabel('Assign Nina Newjoiner to a team').selectOption({ label: 'Team 2' });
  await expect(page.getByRole('status').filter({ hasText: 'Coordinator assigned' })).toBeVisible();
  await expect(card.getByText('Every active coordinator belongs to a team.')).toBeVisible();
  await expect(tree.getByText('Nina Newjoiner')).toBeVisible();   // now drawn under Team 2
});

test('Student profile lists what is left to complete, and opportunity filters can be cleared', async ({ page }) => {
  await signIn(page, STUDENT, 'ishita.bansal');   // seeded without a resume
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Profile completion' })).toBeVisible();
  await expect(page.getByText('Resume uploaded (PDF)')).toBeVisible();
  await expect(page.getByText(/Still to do · 35% of your profile/)).toBeVisible();
  await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
  await page.getByLabel('Search opportunities').fill('zzz-no-such-company');
  await expect(page.getByText('No opportunities match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByLabel('Search opportunities')).toHaveValue('');
});
