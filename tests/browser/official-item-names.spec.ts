import { expect, test, type Page } from '@playwright/test';
import { PLANNER_PLAN } from './census-routes';

/*
 * Material names in a reader's official language (components/content/ItemName.tsx): the farming
 * page and the operator planner print the game's own Japanese name, marked lang="ja", in the
 * text and in the title a mouse reads, while the icon, the links and the stored depot stay on
 * the English name. A material the names file lacks keeps English.
 *
 * The names file is given here, so the test checks the page and not which data the build had.
 */
const NAMES = {
  version: 1, lang: 'ja', operators: {}, outfits: {}, outfitNames: {}, branches: {}, events: {}, banners: {},
  items: { 'Polyester Pack': 'ポリエステルパック', 'Sugar Pack': '糖分パック', LMD: '龍門幣', 'Originite Prime': '純正源石' },
};

async function japanese(page: Page) {
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route(url => /\/official-names-ja\.json$/.test(url.pathname), route => route.fulfill({ json: NAMES }));
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
}

test('the farming page prints a material\'s Japanese name, marked Japanese, and keeps its English icon', async ({ page }) => {
  await japanese(page);
  await page.goto('/farming?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  const tile = page.locator('.farming-tile').filter({ has: page.locator('[lang="ja"]', { hasText: 'ポリエステルパック' }) });
  await expect(tile).toHaveCount(1);
  await expect(tile).toHaveAttribute('title', 'ポリエステルパック');
  await expect(tile.locator('img').first()).toHaveAttribute('src', /Polyester(%20| )Pack/);
  // A material the names file lacks keeps English.
  await expect(page.locator('.farming-material-name-open', { hasText: /^Aketon$/ })).toHaveCount(1);
});

test('the outfit price icon uses the official name and its language without changing the currency', async ({ page }) => {
  await japanese(page);
  await page.goto('/skins?skin=The%20Law&lang=ja');
  const price = page.locator('dialog.skin-modal .skin-detail-price');
  const currency = price.getByRole('img', { name: '純正源石' });
  await expect(currency).toHaveAttribute('lang', 'ja');
  await expect(currency).toHaveAttribute('src', /originite/i);
  await expect(price).toContainText('18');
});

test('the operator planner prints Japanese material names and stores the English ones', async ({ page }) => {
  await japanese(page);
  await page.addInitScript((storage) => {
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }, PLANNER_PLAN);
  await page.goto('/operator-planner?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  // The experimental planner's need cards print the name itself, marked Japanese.
  await page.locator('.page-header-actions [role="tab"]').nth(1).click();
  await expect(page.locator('.need-card-who b [lang="ja"]', { hasText: 'ポリエステルパック' })).toBeVisible({ timeout: 60_000 });
  const depot = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('plannerDepot') ?? '{}')));
  expect(depot).toContain('Orirock Cube');
  expect(depot.some(name => /[぀-ヿ一-鿿]/.test(name))).toBe(false);
});
