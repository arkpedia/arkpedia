import { expect, test } from '@playwright/test';
import { readRecord } from '../../endfield/lib/files';

test('hidden IS stages retain plain details until listed', async ({ page }) => {
  let listed: string[] = [];
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed, refreshAfterMs: 60_000 } }));
  await page.goto('/search?s=Whack-A');
  await expect(page.locator('.site-search-page-row[href^="/stages/browse?s=isw-"]').first()).toBeVisible();
  await expect(page.locator('a[href^="/game-modes/is"]')).toHaveCount(0);
  await page.goto('/game-modes');
  await expect(page.locator('.gm-nopage').filter({ hasText: 'Integrated Strategies' })).toBeVisible();
  listed = ['is'];
  await page.evaluate(() => window.dispatchEvent(new Event('arkpedia:navigation-saved')));
  await expect(page.locator('.terminal-row[href="/game-modes/is"]')).toBeVisible();
});

test('Endfield hides gear shortcuts, navigation and search until listed', async ({ page, isMobile }) => {
  test.skip(!readRecord('endfield-builds.json'), 'Older data release without gear');
  await page.addInitScript(value => localStorage.setItem('theme', value), isMobile ? 'light' : 'dark');
  let listed: string[] = ['is'];
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed, refreshAfterMs: 60_000 } }));
  await page.goto('/endfield/gear');
  await expect(page.getByRole('searchbox', { name: 'Search gear or effects' })).toBeVisible();
  await page.getByRole('button', { name: isMobile ? 'Open menu' : 'Tools', exact: true }).click();
  await expect(page.getByRole('link', { name: 'SKPORT tools' })).toBeVisible();
  await expect(page.locator('a[href^="/endfield/operator-build"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Search Endfield' }).click();
  const input = page.getByRole('combobox', { name: 'Search Endfield' });
  await input.fill('Operator build simulator');
  await expect(page.getByText('No matching records', { exact: true })).toBeVisible();
  listed = ['endfield-operator-build'];
  await page.evaluate(() => window.dispatchEvent(new Event('arkpedia:navigation-saved')));
  await expect(page.getByRole('option').filter({ hasText: 'Operator build simulator' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Operator build simulator' })).toBeVisible();
});
