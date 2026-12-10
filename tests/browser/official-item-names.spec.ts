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
  items: { 'Orirock Cube': '初級源岩', 'Sugar Pack': '糖分パック', 'Polyester Pack': 'ポリエステルパック', LMD: '龍門幣' },
};

async function japanese(page: Page) {
  await page.route(url => /\/official-names-ja\.json$/.test(url.pathname), route => route.fulfill({ json: NAMES }));
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
}

test('the farming page prints a material\'s Japanese name, marked Japanese, and keeps its English icon', async ({ page }) => {
  await japanese(page);
  await page.goto('/farming?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  const tile = page.locator('.farming-tile').filter({ has: page.locator('[lang="ja"]', { hasText: '初級源岩' }) });
  await expect(tile).toHaveCount(1);
  await expect(tile).toHaveAttribute('title', '初級源岩');
  await expect(tile.locator('img').first()).toHaveAttribute('src', /Orirock(%20| )Cube/);
  // A material the names file lacks keeps English.
  await expect(page.locator('.farming-material-name-open', { hasText: /^Orirock$/ })).toHaveCount(1);
});

test('the operator planner prints Japanese material names and stores the English ones', async ({ page }) => {
  await japanese(page);
  await page.addInitScript((storage) => {
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }, PLANNER_PLAN);
  await page.goto('/operator-planner?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  // The simple planner's material list names each material in its title.
  await expect(page.locator('.simple-materials li[title="初級源岩"]').first()).toBeAttached({ timeout: 60_000 });
  // The experimental planner's cards print the name itself, marked Japanese.
  await page.locator('.page-header-actions [role="tab"]').nth(1).click();
  await expect(page.locator('.need-card-who b [lang="ja"]').first()).toBeVisible({ timeout: 60_000 });
  const depot = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('plannerDepot') ?? '{}')));
  expect(depot).toContain('Orirock Cube');
  expect(depot.some(name => /[぀-ヿ一-鿿]/.test(name))).toBe(false);
});
