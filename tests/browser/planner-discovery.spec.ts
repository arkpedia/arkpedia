import { expect, test } from '@playwright/test';
import { readRecord } from '../../endfield/lib/files';

test('unlisted planners open directly without being indexed', async ({ page }) => {
  await page.route('**/api/page-visibility', route => route.fulfill({ json: { listed: [], refreshAfterMs: 60_000 } }));
  const season = page.waitForResponse('**/api/is-planner/6');
  const is = await page.goto('/game-modes/is?season=6');
  expect(is?.status()).toBe(200);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  const response = await season;
  expect(response.status()).toBe(200);
  expect(response.headers()['x-robots-tag']).toContain('noindex');
  expect(await response.json()).toMatchObject({ book: { season: 6 }, run: { season: 6 } });

  const build = await page.goto('/endfield/operator-build?operator=chr_0040_sweetpie');
  expect(build?.status()).toBe(200);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  await expect(page.locator('[data-affinity="Main"] dt')).toContainText('Strength');
});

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
