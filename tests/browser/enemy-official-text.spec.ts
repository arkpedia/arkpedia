import { expect, test, type Page } from '@playwright/test';

/*
 * The enemy handbook in a reader's official language (lib/i18n/officialEnemyText.ts): a Japanese
 * reader reads the game's own name, race, description and ability lines, each marked lang="ja";
 * the Silence mark stays on its line, a bracketed game name is still emphasised, and the address,
 * the links and the facts the panel reads from the English abilities stay English.
 *
 * The files are given here, so the test checks the page and not which data the build had: data
 * from before the official-enemy-text stage has none. Only the open enemy's own small file is
 * fetched, never the whole language's text.
 */
const SLUG = 'sarkaz_heirbearer_artificer';
const RECORDS = { version: 1, lang: 'ja', enemies: { [SLUG]: 'サルカズ王庭工匠', originium_slug_enemy_1007_slime: 'オリジムシ' }, stages: {} };
const LINES = ['ロンディニウム都市防衛副砲にチャージし続ける。中断されるとエネルギーの一部が失われる', '撃破されると、<大君の触手>として蘇る'];
const TEXT = { version: 1, lang: 'ja', slug: SLUG, description: 'サルカズ王庭の工匠。', abilities: LINES };
const RACES = { version: 1, lang: 'ja', races: { Sarkaz: 'サルカズ' } };

async function japanese(page: Page, text: unknown = TEXT) {
  const fetched: string[] = [];
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route(url => /\/official-names-ja-records\.json$/.test(url.pathname), route => route.fulfill({ json: RECORDS }));
  await page.route(url => url.pathname.includes('/enemy-text/'), route => {
    const at = new URL(route.request().url()).pathname;
    fetched.push(at.slice(at.indexOf('/enemy-text/')));
    if (at.endsWith('/enemy-text/ja.json')) return route.fulfill({ json: RACES });
    if (at.endsWith(`/enemy-text/ja/${SLUG}.json`)) return route.fulfill({ json: text });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
  return fetched;
}

test('a Japanese reader reads the enemy\'s official name, race, description and abilities', async ({ page }) => {
  const fetched = await japanese(page);
  await page.goto(`/enemies?e=${SLUG}&lang=ja`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  const hero = page.locator('.enemy-hero');
  await expect(hero.locator('h2')).toHaveText('サルカズ王庭工匠');
  await expect(hero.locator('h2')).toHaveAttribute('lang', 'ja');
  await expect(hero.locator('.enemy-race')).toHaveText('サルカズ');
  await expect(hero.locator('.enemy-race')).toHaveAttribute('lang', 'ja');
  // The open enemy's own file and the race names, and no other enemy's.
  expect(fetched).toContain(`/enemy-text/ja/${SLUG}.json`);
  expect(fetched.filter(at => at.startsWith('/enemy-text/ja/') && at !== `/enemy-text/ja/${SLUG}.json`)).toEqual([]);

  const description = page.locator('.enemy-flavour');
  await page.locator('.enemy-flavour-drop summary').click();
  await expect(description).toHaveText('サルカズ王庭の工匠。');
  await expect(description).toHaveAttribute('lang', 'ja');

  await page.getByRole('tab', { name: /Abilities|アビリティ|能力/ }).click();
  const lines = page.locator('.enemy-abilities > li');
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toHaveText(LINES[0]);
  await expect(lines.nth(0)).toHaveAttribute('lang', 'ja');
  // Silence switches the first line off, as in English, and the game's bracketed name is emphasised.
  await expect(lines.nth(0)).toHaveClass(/enemy-ability-silence/);
  await expect(lines.nth(0).locator('.enemy-silence-mark')).toHaveCount(1);
  await expect(lines.nth(1)).toHaveText(LINES[1]);
  await expect(lines.nth(1).locator('em')).toHaveText('<大君の触手>');
  await expect(page).toHaveURL(new RegExp(`e=${SLUG}`));
});

test('a file whose ability list does not match the record\'s lines keeps English abilities', async ({ page }) => {
  await japanese(page, { version: 1, lang: 'ja', slug: SLUG, abilities: [...LINES, '三行目'] });
  await page.goto(`/enemies?e=${SLUG}&lang=ja`);
  await expect(page.locator('.enemy-hero h2')).toHaveText('サルカズ王庭工匠');
  await page.getByRole('tab', { name: /Abilities|アビリティ|能力/ }).click();
  const first = page.locator('.enemy-abilities > li').first();
  await expect(first).toContainText('Londinium');
  await expect(first).not.toHaveAttribute('lang', /./);
  // No description in the file: the English one stays.
  await page.locator('.enemy-flavour-drop summary').click();
  await expect(page.locator('.enemy-flavour')).toContainText('Sarkaz');
  await expect(page.locator('.enemy-flavour')).not.toHaveAttribute('lang', /./);
});

test('an English reader fetches no enemy text and reads English', async ({ page }) => {
  const fetched = await japanese(page);
  await page.goto(`/enemies?e=${SLUG}&lang=en`);
  await expect(page.locator('.enemy-hero h2')).toHaveText('Sarkaz Heirbearer Artificer');
  await expect(page.locator('.enemy-hero h2')).not.toHaveAttribute('lang', /./);
  await expect(page.locator('.enemy-hero .enemy-race')).toHaveText('Sarkaz');
  expect(fetched).toEqual([]);
});
