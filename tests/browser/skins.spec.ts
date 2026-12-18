import { expect, test } from '@playwright/test';
import { closeFilters, openFilters } from './census-routes';

test('the gallery leads with what is available now, and the tabs still narrow it', async ({ page }) => {
  // The "Available now" shelf above the gallery listed the outfits the Available now tab
  // lists (2026-09-29): gone, and under All those outfits come first instead.
  await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'));
  await page.goto('/skins');
  await expect(page.getByRole('region', { name: 'Available now', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Random draws', exact: true })).toHaveCount(0);
  await expect(page.getByText(/Fashion Review · .* outfits in random draws/)).toHaveCount(0);
  const results = page.getByRole('main', { name: 'Skin gallery' });
  const operators = () => results.locator('.skin-card-operator').allTextContents();
  await expect(results.locator('.skin-card')).toHaveCount(30);
  const all = await operators();
  // On a phone the tabs are in the Filters sheet, applied as they are pressed.
  await openFilters(page);
  // How many outfits each tab holds is the data's (shop and reward windows, howToObtain text):
  // what holds is that a tab narrows the gallery, and All leads with Available now.
  await page.getByRole('button', { name: 'Available now', exact: true }).click();
  await expect.poll(() => results.locator('.skin-card').count()).toBeLessThan(30);
  await expect(results.locator('.skin-card').first()).toBeVisible();
  const now = await operators();
  expect(all.slice(0, now.length), 'All opens on the outfits available now, in their order').toEqual(now);
  await page.getByRole('button', { name: 'Rewards now', exact: true }).click();
  await expect.poll(async () => (await operators()).join('|')).not.toBe(now.join('|'));
  await expect(results.locator('.skin-card').first()).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(results.locator('.skin-card')).toHaveCount(30);
  await closeFilters(page);
  await results.locator('.skin-card').last().focus();
  await expect.poll(() => results.locator('.skin-card').count()).toBeGreaterThan(30);
  await expect(results.locator('.skin-card').nth(29)).toBeFocused();
  await expect(page.getByRole('button', { name: 'Show more', exact: true })).toHaveCount(0);
});

test('gallery keyboard navigation keeps the detail trigger in focus on return', async ({ page }) => {
  await page.goto('/skins');
  const cards = page.locator('.skin-grid .skin-card');
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-image-arrivals'));
  await cards.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(cards.nth(1)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(cards.first()).toBeFocused();
});

test('catalogue source spans dates and survives a shared link, live filter and reset', async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'));
  await page.goto('/skins');
  const results = page.getByRole('main', { name: 'Skin gallery' });
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-image-arrivals'));
  const source = page.getByRole('combobox', { name: 'Acquisition · all dates' });
  if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click();
  await source.click();
  await page.getByRole('option', { name: 'Earned rewards' }).click();
  await closeFilters(page);
  await expect(page).toHaveURL(/source=reward/);
  await expect(results.locator('.skin-card')).toHaveCount(30);
  await expect(results.getByText('No scheduled availability').first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('Earned rewards', { exact: true }).filter({ visible: true })).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(source).toHaveText('Earned rewards');
  await page.getByRole('button', { name: 'Available now', exact: true }).click();
  await closeFilters(page);
  await expect(page).toHaveURL(/availability=now/);
  await expect(page).toHaveURL(/source=reward/);
  await expect(results.getByText('No scheduled availability')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search skins' }).fill('no-such-outfit');
  await expect(results.getByText('No skins match')).toBeVisible();
  await results.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page).toHaveURL(/\/skins$/);
  await expect(results.locator('.skin-card')).toHaveCount(30);
});
