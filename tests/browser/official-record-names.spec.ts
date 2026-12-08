import { expect, test, type Page } from '@playwright/test';

/*
 * Operator, outfit and branch names follow the reader's LANGUAGE (lib/i18n/officialRecordNames.ts):
 * Japanese, Korean and Simplified Chinese read their own client's names from one small file each,
 * fetched only for that language; every other language makes no request and keeps English.
 *
 * The files come from a stub, so the test checks the page and not tonight's import. The names
 * are display only: search, links and the address keep the English name.
 */
const OPERATOR = 'Amiya';
const OUTFIT = 'Newsgirl';
const SKIN_ID = 'char_002_amiya@winter#1';
const BRANCH = 'Core Caster';
const NAMES = {
  ja: { operator: 'アーミヤ', outfit: '冬の朝の報せ', branch: '中堅術師' },
  ko: { operator: '아미야', outfit: '겨울 아침 소식', branch: '코어 캐스터' },
} as const;

const FILE = /\/official-names-([A-Za-z-]+)\.json(?:\?|$)/;

async function open(page: Page, path: string, lang: string) {
  const asked: string[] = [];
  page.on('request', request => { const found = FILE.exec(new URL(request.url()).pathname); if (found) asked.push(found[1]); });
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(url => FILE.test(url.pathname), route => {
    const code = FILE.exec(new URL(route.request().url()).pathname)![1] as keyof typeof NAMES;
    const names = NAMES[code];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      version: 1, lang: code,
      operators: names ? { [OPERATOR]: names.operator } : {},
      outfits: names ? { [SKIN_ID]: names.outfit } : {},
      branches: names ? { [BRANCH]: names.branch } : {},
    }) });
  });
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}lang=${lang}`);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  return asked;
}

test('in Japanese the roster card reads the official name, and search and the link keep English', async ({ page }) => {
  // Searched by its English name, which the reader can still type.
  const asked = await open(page, `/operators?q=${OPERATOR}`, 'ja');
  const card = page.locator('.roster-card').filter({ has: page.locator('.op-name', { hasText: NAMES.ja.operator }) });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.op-name')).toHaveAttribute('lang', 'ja');
  await expect(card.locator(`[lang="ja"]`, { hasText: NAMES.ja.branch })).toHaveCount(1);
  await expect(card).toHaveAttribute('href', `/operators/${OPERATOR}`);
  expect([...new Set(asked)]).toEqual(['ja']);
});

test('in Korean the operator page reads its official name and branch, and keeps its English title', async ({ page }) => {
  await open(page, `/operators/${OPERATOR}`, 'ko');
  await expect(page.locator('h1')).toHaveText(NAMES.ko.operator);
  await expect(page.locator('h1 [lang="ko"]')).toHaveCount(1);
  await expect(page.locator(`span[lang="ko"]`, { hasText: NAMES.ko.branch })).toHaveCount(1);
  await expect(page).toHaveTitle(new RegExp(OPERATOR));
  expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(`/operators/${OPERATOR}`);
});

test('in Japanese an outfit card and its dialog read the official names', async ({ page }) => {
  await open(page, `/skins?q=${OUTFIT}`, 'ja');
  const card = page.locator('.skin-card').filter({ has: page.locator('.skin-card-name', { hasText: NAMES.ja.outfit }) });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.skin-card-operator')).toHaveText(NAMES.ja.operator);
  await expect(card.locator('.skin-card-name')).toHaveAttribute('lang', 'ja');
  await card.click();
  const dialog = page.locator('dialog.skin-modal');
  await expect(dialog.locator('h2 [lang="ja"]')).toHaveText(NAMES.ja.outfit);
  // The address still names the outfit in English (written after a short batch, useSkinGalleryState).
  await expect.poll(() => new URL(page.url()).searchParams.get('skin')).toBe(OUTFIT);
});

test('English and a language with no official client fetch no names and keep English', async ({ page }) => {
  for (const lang of ['en', 'zh-TW', 'fr']) {
    const asked = await open(page, `/operators/${OPERATOR}`, lang);
    await expect(page.locator('h1')).toHaveText(OPERATOR);
    await expect(page.locator('span', { hasText: BRANCH }).first()).toBeVisible();
    expect(asked, lang).toEqual([]);
  }
});
