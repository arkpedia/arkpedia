import { expect, test, type Page } from '@playwright/test';

/*
 * The stage pages in a reader's official language (lib/i18n/officialStageText.ts): a Japanese
 * reader reads the game's own Japanese stage name, chapter name, description, map tiles and
 * devices on a stage's page, the stage and chapter names in the rail, and the chapter's and
 * storyline's names on the chapter page and the Score scene. Links, the stage code and the
 * rail's English search stay as they are, and an English reader fetches none of these files.
 *
 * The files are given here, so the test checks the pages and not which data the build had:
 * the deployment's copies are written from it, and data from before the stage text has none.
 */
const NAMES = { version: 1, lang: 'ja', operators: {}, outfits: {}, outfitNames: {}, branches: {}, items: {}, events: {}, banners: {} };
const RECORDS = { version: 1, lang: 'ja', enemies: {}, stages: { '1-7': '暴君' } };
const TEXT = {
  version: 1, lang: 'ja',
  contents: { main_1: '暗黒時代・下' },
  storylines: { act_0: '覚醒' },
  tiles: { tile_wall: { name: '高台', description: '遠距離ユニットが配置可能なマス、通過不可' } },
  devices: { trap_002_emp: { name: 'EMP発生装置', description: null } },
  described: ['main_1'],
};
const DESCRIPTIONS = {
  version: 1, lang: 'ja',
  descriptions: { '1-7': '戦場に設置された装置を利用し敵の苛烈な進攻を食い止めろ。\n<EMP発生装置>コストを消耗し起動すると周囲の敵にダメージを与えスタンさせる。' },
};

async function official(page: Page) {
  const fetched: string[] = [];
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route(url => /\/(?:official-names-ja(?:-records)?|official-stage-text-[\w-]+)\.json$|\/stage-text\//.test(url.pathname), route => {
    const file = new URL(route.request().url()).pathname;
    fetched.push(file.replace(/^.*\/public/, ''));
    if (file.endsWith('/official-names-ja.json')) return route.fulfill({ json: NAMES });
    if (file.endsWith('/official-names-ja-records.json')) return route.fulfill({ json: RECORDS });
    if (file.endsWith('/official-stage-text-ja.json')) return route.fulfill({ json: TEXT });
    if (file.endsWith('/stage-text/ja/main_1.json')) return route.fulfill({ json: DESCRIPTIONS });
    return route.fulfill({ status: 404, body: '' });
  });
  return fetched;
}

test('a Japanese reader reads a stage\'s page in the game\'s own Japanese', async ({ page }) => {
  const fetched = await official(page);
  await page.goto('/stages/browse?s=1-7&lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  // The code stays; the name is the client's.
  const title = page.locator('h1');
  await expect(title).toHaveText('1-7 暴君');
  await expect(title.locator('[lang="ja"]')).toHaveCount(1);
  const chapter = page.locator('a[href="/stages/content/main_1"]').first();
  await expect(chapter).toHaveText('暗黒時代・下');
  await expect(chapter).toHaveAttribute('lang', 'ja');
  // The rail: the open stage's row and the chapter filter. Its search still takes English.
  const row = page.locator('.stage-row.selected .stage-row-name');
  await expect(row).toHaveText('暴君');
  await expect(row).toHaveAttribute('lang', 'ja');
  const chapterFilter = page.locator('.stage-rail-filter button').filter({ hasText: '暗黒時代・下' });
  await expect(chapterFilter).toBeVisible();
  // Its open list heads the act with the client's act title.
  await chapterFilter.click();
  await expect(page.getByRole('listbox').getByText('Main Story -- 覚醒', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  // The legend over the map: the tile and the device in the client's words.
  const legend = page.locator('.stage-legend-overlay');
  await expect(legend.locator('.stage-legend [lang="ja"]', { hasText: '高台' })).toHaveCount(1);
  await expect(legend.locator('.stage-legend-special b', { hasText: 'EMP発生装置' })).toHaveCount(1);
  // The briefing: the client's description, split on its device the way the English one is.
  const briefing = page.locator('.stage-brief-desc');
  if (!(await briefing.isVisible())) await page.locator('.stage-map-tools .filter-chip').first().click();
  await expect(briefing).toHaveAttribute('lang', 'ja');
  await expect(briefing.locator('p').first()).toHaveText('戦場に設置された装置を利用し敵の苛烈な進攻を食い止めろ。');
  await expect(briefing.locator('.stage-desc-tag')).toHaveText('EMP発生装置');
  // Only the open stage's chapter's descriptions are fetched.
  expect(fetched.filter(file => file.startsWith('/stage-text/'))).toEqual(['/stage-text/ja/main_1.json']);
  await page.locator('.stage-rail input[type="search"]').fill('tyrant');
  await expect(page.locator('.stage-row .stage-row-name', { hasText: '暴君' })).toHaveCount(1);
});

test('the chapter page and the Score scene name the chapter and the act in Japanese', async ({ page }) => {
  await official(page);
  await page.goto('/stages/content/main_1?lang=ja');
  await expect(page.locator('h1')).toContainText('暗黒時代・下');
  const card = page.locator('a[href="/stages/browse?s=1-7"] .stage-card-name');
  await expect(card).toHaveText('暴君');
  await expect(card).toHaveAttribute('lang', 'ja');
  await page.goto('/stages/score');
  const act = page.locator('.score-line-name', { hasText: '覚醒' });
  await expect(act).toHaveCount(1);
  await expect(act).toHaveAttribute('lang', 'ja');
  await expect(page.locator('.score-node-name', { hasText: '暗黒時代・下' }).first()).toBeVisible();
});

test('a stage whose chapter has no descriptions file asks for none', async ({ page }) => {
  const fetched = await official(page);
  await page.goto('/stages/browse?s=0-1&lang=ja');
  await expect(page.locator('.stage-row.selected')).toBeVisible();
  await expect.poll(() => fetched.includes('/official-stage-text-ja.json')).toBe(true);
  await page.waitForLoadState('networkidle');
  expect(fetched.filter(file => file.startsWith('/stage-text/'))).toEqual([]);
});

test('an English reader fetches no stage text and reads English', async ({ page }) => {
  const fetched = await official(page);
  await page.goto('/stages/browse?s=1-7');
  await expect(page.locator('h1')).toHaveText('1-7 The Tyrant');
  await expect(page.locator('a[href="/stages/content/main_1"]').first()).toHaveText('Evil Time Part 2');
  await expect(page.locator('.stage-row.selected .stage-row-name')).toHaveText('The Tyrant');
  await expect(page.locator('.stage-row.selected .stage-row-name')).not.toHaveAttribute('lang', /./);
  expect(fetched).toEqual([]);
});
