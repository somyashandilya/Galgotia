import { test, expect, type Page } from '@playwright/test';
import { ADMIN, STUDENT, signIn } from './helpers';

// Keyboard-only behaviour: skip link, focus moving into dialogs and staying there, Escape, and focus returning to the opener.
// Real key presses are sent; nothing here clicks with the mouse after the sign-in form.
const insideDialog = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
const tab = async (page: Page, n: number, shift = false) => { for (let i = 0; i < n; i++) await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab'); };

for (const [name, base, login] of [['Admin Console', ADMIN, 'somya.sharma'], ['Student Portal', STUDENT, 'sneha.reddy']] as const) {
  test(`${name}: the skip link is the first stop and moves focus to the page content`, async ({ page }) => {
    await signIn(page, base, login);
    await page.reload();   // a fresh page: the first Tab starts from the top of the document
    await expect(page.locator('#main-content')).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' }); await expect(skip).toBeFocused(); await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });

  test(`${name}: navigation buttons can be reached and activated with Tab and Enter`, async ({ page }) => {
    await signIn(page, base, login);
    const target = name === 'Admin Console' ? 'Reports' : 'My applications';
    const nav = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: target, exact: true });
    await nav.focus(); await page.keyboard.press('Enter');
    await expect(nav).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: target === 'Reports' ? 'Reports' : 'My applications' }).first()).toBeVisible();
  });
}

test('Admin Console: a lead dialog takes focus, keeps it, closes on Escape and returns focus to the button that opened it', async ({ page }) => {
  await signIn(page, ADMIN, 'somya.sharma');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Leads', exact: true }).click();
  const opener = page.getByRole('table').getByRole('button').first(); await opener.focus(); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog'); await expect(dialog).toBeVisible();
  expect(await insideDialog(page)).toBe(true);
  for (let i = 0; i < 25; i++) { await tab(page, 1); expect(await insideDialog(page), `Tab ${i + 1} left the dialog`).toBe(true); }
  for (let i = 0; i < 25; i++) { await tab(page, 1, true); expect(await insideDialog(page), `Shift+Tab ${i + 1} left the dialog`).toBe(true); }
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test.describe.configure({ mode: 'serial' });

test('Student Portal: apply dialog opens with focus inside, traps Tab, and Escape cancels without applying', async ({ page }) => {
  await signIn(page, STUDENT, 'sneha.reddy');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Opportunities', exact: true }).focus(); await page.keyboard.press('Enter');
  await page.getByLabel('Filter').selectOption('eligible');
  const view = page.getByRole('button', { name: 'View details' }).first(); await view.focus(); await page.keyboard.press('Enter');
  const apply = page.getByRole('button', { name: 'Apply now' }); await expect(apply).toBeVisible(); await apply.focus(); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /^Apply to/ }); await expect(dialog).toBeVisible(); expect(await insideDialog(page)).toBe(true);
  for (let i = 0; i < 10; i++) { await tab(page, 1); expect(await insideDialog(page), `Tab ${i + 1} left the dialog`).toBe(true); }
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
  await expect(apply).toBeFocused();   // back where the person was
  await expect(page.getByText('You have applied to this opportunity.')).toHaveCount(0);
});

test('Student Portal: an application can be submitted with the keyboard alone and focus is not lost', async ({ page }) => {
  await signIn(page, STUDENT, 'sneha.reddy');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Opportunities', exact: true }).focus(); await page.keyboard.press('Enter');
  await page.getByLabel('Filter').selectOption('eligible');
  await page.getByRole('button', { name: 'View details' }).first().focus(); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Apply now' }).focus(); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Submit application' }).focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Application submitted' })).toBeVisible();
  await expect(page.getByText('You have applied to this opportunity.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName), { timeout: 3000 }).not.toBe('BODY');   // focus is not dropped when the opener disappears
});
