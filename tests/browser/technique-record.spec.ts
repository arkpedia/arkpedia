import { expect, test } from '@playwright/test';
import { fontsSettled } from './census-routes';
import { setTheme } from './overlay-checks';

test('Techniques restores the exact card and scroll position on every record dismissal', async ({ page }) => {
  await page.goto('/techniques');
  const cards = page.locator('main .technique-card');
  const dialog = page.locator('.record-dialog[role="dialog"]');
  await expect(cards.nth(8)).toBeVisible();
  await fontsSettled(page);
  for (const [i, action] of ['Escape', 'Close', 'Backdrop'].entries()) {
    await setTheme(page, i === 1 ? 'light' : 'dark');
    const card = cards.nth(8 - i);
    await card.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const before = await page.evaluate(() => scrollY);
    if (action === 'Escape') await card.press('Enter');
    else await card.click();
    await expect(dialog).toBeFocused();
    await expect.poll(() => new URL(page.url()).searchParams.has('t')).toBe(true);
    if (action === 'Escape') await page.keyboard.press('Escape');
    else if (action === 'Close') await dialog.locator('.record-dialog-shut').click();
    else await page.locator('.record-dialog-back').click({ position: { x: 5, y: 5 } });
    await expect(dialog).toHaveCount(0);
    await expect(card).toBeFocused();
    await expect.poll(() => new URL(page.url()).searchParams.has('t')).toBe(false);
    await expect(card).toBeFocused();
    expect(Math.abs(await page.evaluate(() => scrollY) - before)).toBeLessThan(4);
  }
});

test('a direct Techniques record renders its first sources and closes without picking a card', async ({ page }) => {
  await page.goto('/techniques?t=Offensive%20Recovery&from=skill');
  const dialog = page.locator('.record-dialog[role="dialog"]');
  await expect(dialog).toBeFocused();
  await expect(dialog.locator('.technique-source-text').first()).toHaveText(/\S/);
  await expect(dialog.locator('.technique-source-icon').first()).toHaveAttribute('src', /skill-icons/);
  await dialog.locator('.record-dialog-shut').click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.has('t')).toBe(false);
  expect(new URL(page.url()).searchParams.get('from')).toBe('skill');
  await expect(page.locator('.technique-card:focus')).toHaveCount(0);
});
