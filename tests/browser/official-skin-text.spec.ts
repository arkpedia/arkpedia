import { expect, test, type Page } from '@playwright/test';

/*
 * What the site prints about an outfit follows the reader's LANGUAGE (lib/i18n/officialSkinText.ts):
 * Japanese, Korean and Simplified Chinese read their own client's blurb, collection line and series
 * names from one file each, fetched only where they are printed; every other language makes no
 * request and keeps English.
 *
 * The file comes from a stub, so the test checks the page and not tonight's import. The series is
 * a label only: the filter's value and the address keep the English series.
 */
const OUTFIT = 'Newsgirl';
const SKIN_ID = 'char_002_amiya@winter#1';
const SERIES = 'Test Collection';
const TEXT = {
  ja: { series: 'TestCollection', code: 'テストコレクション/新聞配達員', description: '地域限定。上等な素材を丁寧に裁縫して製作されたクラシックモデルの復刻版。' },
} as const;

const FILE = /\/official-skin-text-([A-Za-z-]+)\.json(?:\?|$)/;

async function open(page: Page, path: string, lang: string) {
  const asked: string[] = [];
  page.on('request', request => { const found = FILE.exec(new URL(request.url()).pathname); if (found) asked.push(found[1]); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(url => FILE.test(url.pathname), route => {
    const code = FILE.exec(new URL(route.request().url()).pathname)![1] as keyof typeof TEXT;
    const text = TEXT[code];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      version: 1, lang: code,
      outfits: text ? { [SKIN_ID]: { code: text.code, description: text.description } } : {},
      series: text ? { [SERIES]: text.series } : {},
    }) });
  });
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}lang=${lang}`);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  return asked;
}

test('in Japanese an outfit\'s dialog prints the client\'s blurb, collection line and series', async ({ page }) => {
  const asked = await open(page, `/skins?skin=${OUTFIT}`, 'ja');
  const dialog = page.locator('dialog.skin-modal');
  await expect(dialog.locator(`.skin-detail-identity [lang="ja"]`, { hasText: TEXT.ja.series })).toHaveCount(1);
  await expect(dialog.locator('p[lang="ja"]', { hasText: TEXT.ja.description })).toHaveCount(1);
  await dialog.locator('.skin-detail-release summary').click();
  await expect(dialog.locator('.skin-detail-release span[lang="ja"]', { hasText: TEXT.ja.code })).toHaveCount(1);
  // Translate only the displayed acquisition text. Keep both prices.
  await expect(dialog.locator('.skin-detail-release')).toContainText('資格証交換所 (上級資格証40枚または汎用資格証400枚)');
  expect([...new Set(asked)]).toEqual(['ja']);
});

test('in Japanese the series filter is labelled by the client, and filters and addresses by the English series', async ({ page }) => {
  await open(page, `/skins?series=${encodeURIComponent(SERIES)}`, 'ja');
  // The active filter's chip on the phone bar, or the select's trigger on a wide screen.
  const label = page.locator(`.filter-bar-chips [lang="ja"], .skins-controls [lang="ja"]`).filter({ hasText: TEXT.ja.series, visible: true }).first();
  await expect(label).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get('series')).toBe(SERIES);
  await expect(page.locator('.skin-card').first()).toBeVisible();
});

test('in English the outfit text is the record\'s, and no file is fetched', async ({ page }) => {
  const asked = await open(page, `/skins?skin=${OUTFIT}`, 'en');
  const dialog = page.locator('dialog.skin-modal');
  await expect(dialog.locator('.skin-detail-identity')).toContainText(SERIES);
  await expect(dialog.locator('[lang="ja"]')).toHaveCount(0);
  expect(asked).toEqual([]);
});
