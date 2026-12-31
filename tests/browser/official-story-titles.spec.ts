import { expect, test, type Page } from '@playwright/test';

// Test titles, not the client's: the official file is served by the route below.
const MAIN_TITLE = '暗黒時代・下';
const SIDE_TITLE = '試験の章';

async function japanese(page: Page, mobile: boolean) {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), mobile ? 'light' : 'dark');
  await page.route(url => url.pathname === '/api/site-text' && url.searchParams.get('lang') === 'ja', route => route.fulfill({
    json: { lang: 'ja', name: '日本語', version: 'test', messages: {} },
  }));
  await page.route('**/official-story-titles-ja.json', route => route.fulfill({ json: {
    version: 1, lang: 'ja', groups: {
      main_1: { title: MAIN_TITLE, sections: [{ code: '1-7', original: 'The Tyrant', title: '暴君' }] },
      act12side: { title: SIDE_TITLE, sections: [{ code: 'DH-ST-1', original: 'A Chance Encounter', title: '出会い' }] },
    },
  } }));
}

/** A section's links in Timo's reader as the English page gives them. An official title only
 *  renames the row, so the Japanese page must link the same parts. Read from the page rather
 *  than written here: the part numbers follow the pinned data's story-chapters.json. */
async function englishLinks(page: Page, chapter: string, name: string) {
  await page.goto(`/story?view=list&chapter=${chapter}&lang=en`);
  await expect(page.locator('.story-chapter-rows')).toHaveAttribute('aria-busy', 'false');
  const row = page.getByRole('dialog').locator('.story-chapter-row').filter({ hasText: name });
  await expect(row.locator('a[href*="timo.beer"]').first()).toHaveAttribute('href', new RegExp(`&${chapter}&\\d+$`));
  return row.locator('a[href*="timo.beer"]').evaluateAll(links => links.map(link => link.getAttribute('href')));
}

async function expectLinks(row: ReturnType<Page['locator']>, hrefs: (string | null)[]) {
  await expect(row.locator('a[href*="timo.beer"]')).toHaveCount(hrefs.length);
  for (const [index, href] of hrefs.entries()) await expect(row.locator('a[href*="timo.beer"]').nth(index)).toHaveAttribute('href', href ?? '');
}

test('the library and chapter dialog find official titles while retaining part addresses', async ({ page }, info) => {
  const tyrant = await englishLinks(page, 'main_1', 'The Tyrant');
  expect(tyrant).toHaveLength(2);
  await japanese(page, info.project.name === 'mobile');
  await page.goto(`/story?view=list&lang=ja&q=${encodeURIComponent(MAIN_TITLE)}`);
  const chapter = page.locator('.story-list-card').filter({ hasText: MAIN_TITLE });
  await expect(chapter.locator('[lang="ja"]')).toHaveText(MAIN_TITLE);
  await expect(chapter).toHaveAttribute('href', '/story?chapter=main_1');
  await chapter.click();
  const dialog = page.getByRole('dialog', { name: MAIN_TITLE });
  await expect(dialog.getByRole('heading').first().getByText(MAIN_TITLE)).toHaveAttribute('lang', 'ja');
  const row = dialog.locator('.story-chapter-row').filter({ hasText: '暴君' });
  await expect(row.locator('.story-chapter-name').first()).toHaveAttribute('lang', 'ja');
  await expectLinks(row, tyrant);
});

test('a side story keeps its Timo addresses and missing names fall back to English', async ({ page }, info) => {
  const opening = await englishLinks(page, 'act12side', 'A Chance Encounter');
  const stage = await englishLinks(page, 'act12side', 'Accidental Participation');
  expect(stage).toHaveLength(2);
  await japanese(page, info.project.name === 'mobile');
  await page.goto('/story?view=list&chapter=act12side&lang=ja');
  const dialog = page.getByRole('dialog', { name: SIDE_TITLE });
  const openingRow = dialog.locator('.story-chapter-row').filter({ hasText: '出会い' });
  await expect(openingRow.locator('.story-chapter-name').first()).toHaveAttribute('lang', 'ja');
  await expectLinks(openingRow, opening);
  const stageRow = dialog.locator('.story-chapter-row').filter({ hasText: 'Accidental Participation' });
  await expect(stageRow.locator('.story-chapter-name').first()).toHaveAttribute('lang', 'en');
  await expectLinks(stageRow, stage);
});
