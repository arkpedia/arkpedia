import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const path = '/game-modes/is?season=7';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
test.skip(!existsSync('data/is-planner/guide-7.json'), 'Data pin predates the optional IS7 field guide');

test('the IS7 target tracks model alternatives, conflicts, the correct Prophecy event and reset', async ({ page, isMobile }) => {
  if (isMobile) await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto(path + '&view=guide&ending=ro6_ending_2&section=encounters');
  await button(page, 'Pin to run').click();
  await button(page, 'Mark done').click();
  await button(page, 'Terrain Model β').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Terrain Model β/ }).first().click();
  await button(page, 'Done').click();
  await expect(button(page, /Checklist · 2\/4/)).toBeVisible();
  await button(page, /Peeking in the Box/).click();
  await expect(page.getByRole('heading', { name: 'Peeking in the Box' })).toBeVisible();
  await button(page, /Back to run/).click();
  await button(page, 'Pulsating Beacon').click();
  await dialog.getByRole('button', { name: /Pulsating Beacon/ }).first().click();
  await expect(dialog.getByRole('status')).toContainText('Conflicts with Reshape');
  await button(page, 'Done').click();
  await page.reload();
  await expect(button(page, /Conflicts with Reshape/)).toBeVisible();
  await page.getByRole('combobox', { name: 'Target ending' }).click();
  await page.getByRole('option', { name: 'Reconcile' }).click();
  await button(page, 'First runs').click();
  await expect(button(page, /Ritual of Harmony/)).toBeVisible();
  await page.getByRole('checkbox', { name: /First clear/ }).check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /First clear/ })).toBeChecked();
  await button(page, /Back to run/).click();
  await button(page, 'Reset run').click();
  await dialog.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(button(page, /Checklist/)).toHaveCount(0);
  await button(page, 'First runs').click();
  await expect(page.getByRole('checkbox', { name: /First clear/ })).not.toBeChecked();
});

test('IS7 event choices search all three regions and preserve location, query and focus', async ({ page }) => {
  await page.goto(path + '&view=guide&section=encounters');
  const input = page.getByRole('searchbox', { name: /Search encounters/ });
  await expect(input).toBeVisible();
  const first = button(page, 'Informant');
  await first.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  await first.click();
  await expect(page).toHaveURL(/encounter=scene_ro6_bomb1_enter/);
  await button(page, /All encounters/).click();
  await expect(first).toBeFocused();
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(10);
  await input.fill('missing test text');
  await expect(page.getByText('No encounters match your search.')).toBeVisible();
  await input.fill('未踏の樹');
  await button(page, 'Uncharted Tree').click();
  await button(page, 'KR').click();
  await expect(page.getByRole('heading', { name: '발길이 닿지 않은 나무' })).toBeInViewport();
  await button(page, /All encounters/).click();
  await expect(input).toHaveValue('未踏の樹');
  await input.fill('정보원');
  await button(page, '정보원').click();
  await button(page, 'EN').click();
  await expect(page.getByText('I work for Maylander', { exact: true })).toBeInViewport();
  await page.getByRole('tab', { name: 'Bosses' }).click();
  await expect(page.getByText('Malignancy', { exact: true })).toBeHidden();
  await button(page, /View stage/).first().click();
  await expect(page.locator('[data-is-operation]')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('pinning from an open stage brings the tracker above the fold without replacing the stage', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(path);
  await button(page, /Hound Disorder Pathogenesis/).click();
  await button(page, 'Ending guide').click();
  await page.locator('main summary').filter({ hasText: 'Reconcile' }).click();
  await button(page, 'Pin to run').click();
  const tracker = page.getByRole('combobox', { name: 'Target ending' });
  await expect(tracker).toContainText('Reconcile');
  await expect(button(page, 'Mark done')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-is-operation]')).toContainText('Hound Disorder Pathogenesis');
  if (isMobile) {
    const floors = await page.getByRole('group', { name: 'Floor', exact: true }).boundingBox();
    expect((await tracker.boundingBox())!.y).toBeGreaterThanOrEqual(floors!.y + floors!.height);
  }
});
