import { expect, test } from '@playwright/test';

const reference = '/game-modes/stronghold-protocol';

test('Stronghold searches across sections without mounting their hidden records', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1366, height: 820 });
  await page.goto(reference);
  const rows = await page.locator('[id^="gm-section-tab-"]').evaluateAll(tabs =>
    new Set(tabs.map(tab => tab.getBoundingClientRect().top)).size);
  expect(rows).toBe(isMobile ? 2 : 1);
  const search = page.getByLabel('Search the whole mode', { exact: true });
  await expect(page.locator('[role="tabpanel"][hidden] *')).toHaveCount(0);
  const operator = page.locator('.gm-oprow').first();
  await expect(operator).toBeInViewport();
  await search.fill('drone');
  const regulation = await page.locator('header').filter({ hasText: 'Regulation' }).count() > 0;
  if (regulation) await expect(operator).toHaveCount(0);
  else await expect(operator).toContainText('Caper');
  for (const id of regulation ? ['items', 'bounty'] : ['operators', 'items', 'bounty']) {
    const tab = page.locator('#gm-section-tab-' + id);
    await expect(tab).toHaveText(/1$/);
    await tab.click();
    await expect(page.locator('.gm-oprow')).toHaveCount(1);
    await expect(page.locator('[role="tabpanel"][hidden] *')).toHaveCount(0);
  }
  await expect(page).toHaveURL(/tab=bounty/);
  await page.reload();
  await expect(search).toHaveValue('drone');
  await expect(page.locator('#gm-section-tab-bounty')).toHaveAttribute('aria-selected', 'true');
  await search.fill('no-results-for-this-query');
  await expect(page.locator('.gm-empty')).toBeVisible();
  await page.getByRole('button', { name: 'Clear all', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(operator).toBeVisible();
});

test('Stronghold keeps the roster filters and returns focus after dismissing a pool', async ({ page, isMobile }) => {
  await page.goto(reference);
  const filters = page.locator('.filter-bar-open');
  if (isMobile) await filters.click();
  const tier = page.getByRole('combobox', { name: /All tiers/ });
  await tier.click();
  await page.getByRole('option', { name: /Tier IV\b/ }).click();
  if (isMobile) {
    await page.keyboard.press('Escape');
    await expect(filters).toBeFocused();
  }
  await expect(page.locator('.gm-optier').first()).toHaveText('IV');
  await page.evaluate(() => window.scrollTo(0, 4000));
  await page.locator('#gm-section-tab-enemies').click();
  const pool = page.locator('.gm-pool').first();
  await expect(pool).toBeInViewport();
  await pool.click();
  await expect(page.locator('.gm-sheet')).toBeVisible();
  await pool.click();
  await expect(page.locator('.gm-sheet')).toBeHidden();
  await pool.press('Enter');
  await expect(page.locator('.gm-sheet')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pool).toBeFocused();
  await page.locator('#gm-section-tab-operators').click();
  await expect(page.locator('.gm-optier').first()).toHaveText('IV');
});

test('Stronghold uses the current shop for Isomorph pairings', async ({ page }) => {
  await page.goto(reference + '?tab=items');
  const trigger = page.locator('.gm-isoopen');
  await trigger.press('Enter');
  const rows = page.locator('.gm-isorow');
  const regulation = await page.locator('header').filter({ hasText: 'Regulation' }).count() > 0;
  await expect(rows).toHaveCount(regulation ? 24 : 14);
  await expect(rows.filter({ hasText: 'Laterano' })).toHaveCount(regulation ? 0 : 1);
  await expect(rows.filter({ hasText: 'Victorian Hammer' })).toHaveCount(regulation ? 7 : 1);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
