import { expect, test, type Page } from '@playwright/test';

/*
 * The site search in a reader's official language (lib/search/siteSearch.ts withOfficialNames):
 * a Japanese reader finds an enemy, a stage and an operator by the game's own Japanese names,
 * reads those names in the list with the English one under them, and an exact one opens its
 * page as an exact English name does. The links stay English.
 *
 * The two names files are given here, so the test checks the page and not which data the
 * build had: the deployment's copies are written from it, and data from before the enemy and
 * stage names has none.
 */
const NAMES = {
  version: 1, lang: 'ja', operators: { Jessica: 'ジェシカ' }, outfits: {}, outfitNames: {}, branches: {}, items: {}, events: {}, banners: {},
};
const RECORDS = {
  version: 1, lang: 'ja',
  enemies: { originium_slug_enemy_1007_slime: 'オリジムシ', originium_slug_enemy_1007_slime_2: 'オリジムシα' },
  stages: { '1-7': '暴君' },
};

// The search's own label is interface text, which the Japanese preview translates.
const SEARCH = /^(?:Search Arkpedia|Arkpedia を検索)$/;

async function japanese(page: Page) {
  const fetched: string[] = [];
  await page.route(url => /\/official-names-ja(-records)?\.json$/.test(url.pathname), route => {
    const records = route.request().url().includes('-records');
    fetched.push(records ? 'records' : 'names');
    return route.fulfill({ json: records ? RECORDS : NAMES });
  });
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
  return fetched;
}

test('a Japanese reader finds an enemy by its Japanese name, reads it, and Enter opens it', async ({ page }) => {
  const fetched = await japanese(page);
  await page.goto('/schedule?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  expect(fetched, 'a page that does not search fetches no enemy or stage names').not.toContain('records');
  await page.getByRole('button', { name: SEARCH }).click();
  const field = page.getByRole('combobox', { name: SEARCH });
  await field.fill('オリジムシ');
  const first = page.getByRole('option').first();
  await expect(first.locator('.site-search-title')).toHaveText('オリジムシ');
  await expect(first.locator('.site-search-title')).toHaveAttribute('lang', 'ja');
  await expect(page.getByRole('option').nth(1).locator('.site-search-title')).toHaveText('オリジムシα');
  expect(fetched).toContain('records');
  await field.press('Enter');
  await expect(page).toHaveURL(/\/enemies\?e=originium_slug_enemy_1007_slime$/);
});

test('an operator reads its Japanese name with the English one under it, and English still finds it', async ({ page }) => {
  await japanese(page);
  await page.goto('/schedule?lang=ja');
  await page.getByRole('button', { name: SEARCH }).click();
  const field = page.getByRole('combobox', { name: SEARCH });
  await field.fill('ジェシカ');
  const row = page.getByRole('option').first();
  await expect(row.locator('.site-search-title')).toHaveText('ジェシカ');
  await expect(row.locator('.site-search-sub')).toHaveText('Jessica');
  await field.fill('jessica');
  await expect(page.getByRole('option').first().locator('.site-search-title')).toHaveText('ジェシカ');
});

async function delayedSearch(page: Page) {
  await japanese(page);
  // The language lasts for the tab: set it on one page, then search from the address.
  await page.goto('/schedule?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  // Hold verification until the English index has arrived. The old race
  // consumed the one auto-jump before the Japanese name could be resolved.
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/site-text?lang=ja&preview=1', async route => {
    await gate;
    await route.continue();
  });
  await page.goto('/search?s=' + encodeURIComponent('暴君'));
  try {
    await expect(page.getByRole('searchbox')).toHaveValue('暴君');
    await expect(page.locator('.site-search-page-count')).toContainText('暴君');
    return release;
  } catch (error) { release(); throw error; }
}

test('/search?s= with a stage\'s exact Japanese name waits for the names and opens the stage', async ({ page }) => {
  const release = await delayedSearch(page);
  release();
  await expect(page).toHaveURL(/\/stages\/browse\?s=1-7$/);
});

test('typing during language verification cancels an earlier exact-name jump', async ({ page }) => {
  const release = await delayedSearch(page);
  const field = page.getByRole('searchbox');
  try { await field.fill('Jessica'); } finally { release(); }
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('main')).toContainText('ジェシカ');
  await expect(page).toHaveURL(/\/search\?s=Jessica$/);
  await expect(field).toHaveValue('Jessica');
});

test('an English reader\'s search fetches no names and reads English', async ({ page }) => {
  const fetched = await japanese(page);
  await page.goto('/schedule');
  await page.getByRole('button', { name: SEARCH }).click();
  await page.getByRole('combobox', { name: SEARCH }).fill('originium slug');
  const title = page.getByRole('option').first().locator('.site-search-title');
  await expect(title).toHaveText('Originium Slug');
  await expect(title).not.toHaveAttribute('lang', /./);
  expect(fetched).toEqual([]);
});
