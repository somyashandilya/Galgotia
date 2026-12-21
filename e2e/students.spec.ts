import { test, expect } from '@playwright/test';
import { ADMIN, API, signIn, token } from './helpers';
import fs from 'node:fs';

test('Super Admin finds a student, reads the record, deactivates and reactivates the account', async ({ page, request }) => {
  await signIn(page, ADMIN, 'somya.sharma'); await page.getByRole('button', { name: 'Students', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Students', exact: true })).toBeVisible();
  await page.getByLabel('Search students').fill('aditya');
  const row = page.getByRole('row', { name: /Aditya Singh/ }); await expect(row).toHaveCount(1);
  await page.getByLabel('Search students').fill('zzz-nobody'); await expect(page.getByText('No students match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click(); await expect(page.getByLabel('Search students')).toHaveValue('');
  await page.getByLabel('Search students').fill('aditya');
  await page.getByRole('button', { name: 'View Aditya Singh' }).click();
  const dlg = page.getByRole('dialog'); await expect(dlg.getByText('GU23TEC30')).toBeVisible(); await expect(dlg.getByRole('heading', { name: 'Applications' })).toBeVisible();
  await page.keyboard.press('Escape'); await expect(dlg).toHaveCount(0);

  await page.getByRole('button', { name: 'Deactivate Aditya Singh' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Student deactivated' })).toBeVisible();
  await expect(row.getByText('Inactive')).toBeVisible();
  const login = () => request.post(`${API}/api/v1/dev/login`, { data: { email: 'aditya.singh@placement-test.example' } });
  expect((await login()).ok()).toBe(false);   // a deactivated student cannot sign in
  await page.getByLabel('Account status').selectOption('inactive'); await expect(page.getByRole('row', { name: /Aditya Singh/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Activate Aditya Singh' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Student activated' })).toBeVisible();
  expect((await login()).ok()).toBe(true);
});

test('the Manager can read the directory but has no deactivate button; CSV exports download and match the screen', async ({ page }) => {
  await signIn(page, ADMIN, 'manager.test'); await page.getByRole('button', { name: 'Students', exact: true }).click();
  await expect(page.getByRole('row', { name: /Aditya Singh/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Deactivate / })).toHaveCount(0);
  await page.getByLabel('Search students').fill('tec');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(dl.suggestedFilename()).toBe('students.csv');
  const text = fs.readFileSync((await dl.path())!, 'utf8').trim().split('\r\n');
  expect(text[0]).toContain('"University ID"'); expect(text.length).toBe(1 + 6);
  expect(text.join('\n')).not.toMatch(/storage|path/i);
  await expect(page.getByRole('status').filter({ hasText: 'Export downloaded' })).toBeVisible();

  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(fs.readFileSync((await dl2.path())!, 'utf8')).toContain('"Department"');
});

test('a coordinator exports only their own leads and has no Students page', async ({ page, request }) => {
  await signIn(page, ADMIN, 'coordinator.a');
  await expect(page.getByRole('button', { name: 'Students', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Leads', exact: true }).click();
  await expect(page.locator('table.tbl tbody tr').first()).toBeVisible();
  const onScreen = await page.locator('table.tbl tbody tr td:first-child').allInnerTexts();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const mine = fs.readFileSync((await dl.path())!, 'utf8');
  for (const code of onScreen.map((c) => c.trim()).filter(Boolean)) expect(mine).toContain(`"${code}"`);   // other specs may add leads while this runs, so compare as a subset
  const all = await (await request.get(`${API}/api/v1/exports/leads`, { headers: { authorization: `Bearer ${await token(request, 'manager.test')}` } })).text();
  expect(all.split('\r\n').length).toBeGreaterThan(mine.split('\r\n').length);
});
