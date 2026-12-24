import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('IS1 is available only with its historical records and uses the shared planner', async ({ page, isMobile }) => {
  if (!fs.existsSync('data/is-planner/theme-1.json')) {
    // A build pinned before the archive must keep IS1 out of the selector and API.
    await page.goto('/game-modes/is?season=1');
    await expect(page.locator('[data-is-theme]').filter({ hasNotText: 'CN' }).last()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-is-theme="1"]')).toHaveCount(0);
    expect((await page.request.get('/api/is-planner/1')).status()).toBe(404);
    return;
  }
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await page.goto('/game-modes/is');
  await expect(page.locator('[data-is-theme]').filter({ hasNotText: 'CN' }).last()).toHaveAttribute('aria-pressed', 'true');
  await button(/IS1 · Ceobe/).click();
  await expect(page.getByText('Historical · 2021')).toBeVisible();
  await button('Run settings').click();
  await button(/^Leader Squad/).first().click();
  await button('Done').click();
  await button('Artifacts').click();
  await page.getByRole('searchbox', { name: 'Search by name or effect' }).fill('Healthy Meal');
  await button(/Hibiscus’s Healthy Meal/).click();
  await button('Done').click();
  await button(/Roadside Robber/).click();
  await expect(page.getByRole('img', { name: 'Stage layout' })).toBeVisible();
  await button('Emergency').click();
  await expect(page.getByText(/Enemies have greatly increased/).first()).toBeVisible();
  await button('Ending guide').click();
  await page.locator('summary').filter({ hasText: 'Perplexed Traveller' }).click();
  const spoiler = button(/Spoiler · Reveal artwork · Perplexed Traveller/);
  await expect(spoiler.locator('img')).toHaveCSS('filter', /blur/);
  await spoiler.click();
  await expect(button(/View artwork · Perplexed Traveller/)).toBeVisible();
  await button(/Hide artwork · Perplexed Traveller/).click();
  await button(/Route item Bloodstained Flyer/i).click();
  await button('View in Artifacts').press('Enter');
  await expect(page.getByRole('searchbox', { name: 'Search by name or effect' })).toHaveValue('Bloodstained Flyer');
  await page.keyboard.press('Escape');
  await expect(button('View in Artifacts')).toBeFocused();
  await button('Archive').click();
  await button('Artifacts').click();
  await expect(page.getByText('Ursus Big Bread', { exact: true })).toBeVisible();
  await button(/Back to run/).click();
  await expect(button(/Artifacts · 1/)).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-is-theme="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(/Artifacts · 1/)).toBeVisible();
  await page.goto('/game-modes/is');
  await expect(page.locator('[data-is-theme]').filter({ hasNotText: 'CN' }).last()).toHaveAttribute('aria-pressed', 'true');
});
