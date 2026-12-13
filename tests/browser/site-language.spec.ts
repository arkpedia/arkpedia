import { expect, test, type Page } from '@playwright/test';
import type { LanguagePack } from '../../lib/i18n/languageModel';

// The reader's side of a site language. The page arrives in English; a language is laid over
// the text layer in the browser. This copy of the site has no account database, so no language
// is live: the preview link answers from the AI translation shipped with the app, and a live
// language is stood in for by the two answers a browser would be given.
const settings = (page: Page) => page.getByRole('button', { name: /^(Settings|設定)$/ });
const group = (page: Page) => page.locator('.site-language-options');
// The menus' names come from the text layer. A wide window lists them in the header; a phone
// keeps them in its drawer, closed, so there the name is read where it waits.
async function expectMenu(page: Page, name: string) {
  const wide = page.locator('nav.site-nav').getByRole('button', { name, exact: true });
  const drawer = page.locator('.mobile-nav-group-head').filter({ hasText: name });
  if (test.info().project.name === 'mobile') await expect(drawer).toHaveCount(1);
  else await expect(wide.first()).toBeVisible();
}
// A language is listed under its own name, whatever language the rest of Settings is in.
const choice = (page: Page, code: string) => group(page).locator(`button[lang="${code}"]`);

test('a preview link shows a language that is not live, in that tab, until English is chosen', async ({ page }) => {
  await page.goto('/?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expectMenu(page, 'データベース');
  // The preview follows the reader to the next page without the link.
  await page.goto('/operators');
  await expectMenu(page, 'データベース');
  await settings(page).click();
  const preview = choice(page, 'ja');
  await expect(preview).toContainText('日本語');
  await expect(preview).toHaveAttribute('aria-pressed', 'true');
  // Pressing the language already shown keeps it.
  await preview.click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await choice(page, 'en').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expectMenu(page, 'Database');
  // No language is live here, so with the preview over the choice is gone from Settings.
  await expect(group(page)).toHaveCount(0);
  await page.reload();
  await expectMenu(page, 'Database');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('a site with no live language offers no choice', async ({ page }) => {
  await page.goto('/');
  await settings(page).click();
  await expect(page.getByText('Privacy choices', { exact: true })).toBeVisible();
  await expect(group(page)).toHaveCount(0);
});

const previewPack = { lang: 'ja', name: '日本語', version: 'new', messages: { 'nav:group.database': 'データベース' } };

test('hydrating the language menu does not cancel a preview or duplicate its one retry', async ({ page }) => {
  let started!: () => void, resume!: () => void;
  const requesting = new Promise<void>(resolve => { started = resolve; });
  const pending = new Promise<void>(resolve => { resume = resolve; });
  const visible = page.waitForResponse(response => response.url().endsWith('/api/page-visibility'));
  let reads = 0;
  await page.route('**/api/page-visibility', async route => {
    const response = await route.fetch();
    await requesting;
    await route.fulfill({ response, json: { ...await response.json(), languages: [{ code: 'ja', name: '日本語', version: 'new' }] } });
  });
  await page.route('**/api/site-text?lang=ja&preview=1', async route => {
    if (++reads === 1) {
      started();
      await pending;
      return route.fulfill({ status: 503, json: { error: 'Unavailable' } });
    }
    return route.fulfill({ json: previewPack });
  });
  await page.addInitScript(pack => localStorage.setItem('arkpedia:site-text', JSON.stringify(pack)), previewPack);
  try {
    await page.goto('/?lang=ja', { waitUntil: 'domcontentloaded' });
    await visible;
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(reads).toBe(1);
  } finally { resume(); }
  await expectMenu(page, 'データベース');
  expect(reads).toBe(2);
  expect(await page.evaluate(() => sessionStorage.getItem('arkpedia:site-text-preview'))).toBe('ja');
});

test('a failed connection preserves the tab choice, but a hidden language ends the preview', async ({ page }) => {
  let reads = 0;
  const intent = () => page.evaluate(() => sessionStorage.getItem('arkpedia:site-text-preview'));
  await page.route('**/api/site-text?lang=ja&preview=1', route => {
    if (++reads <= 2) return route.abort('internetdisconnected');
    return reads === 3 ? route.fulfill({ json: previewPack }) : route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/?lang=ja');
  await expect.poll(() => reads).toBe(2);
  await expectMenu(page, 'Database');
  expect(await intent()).toBe('ja');
  await page.goto('/operators');
  await expectMenu(page, 'データベース');
  await page.reload();
  await expect.poll(intent).toBeNull();
  await expectMenu(page, 'Database');
  expect(reads).toBe(4);
});

test('a language switch clears old wording and ignores late responses', async ({ page }) => {
  await page.route('**/api/site-text?lang=ja&preview=1', route => route.fulfill({ json: previewPack }));
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requested = page.waitForRequest('**/api/site-text?lang=de&preview=1');
  await page.route('**/api/site-text?lang=de&preview=1', async route => {
    await pending;
    await route.fulfill({ json: { ...previewPack, lang: 'de', name: 'Deutsch' } });
  });
  const switchTo = (lang: string) => page.evaluate(code =>
    (window as unknown as { next: { router: { push(url: string): Promise<boolean> } } }).next.router.push('/?lang=' + code), lang);
  const html = page.locator('html');
  try {
    await page.goto('/?lang=ja');
    await expect(html).toHaveAttribute('lang', 'ja');
    await switchTo('de');
    await requested;
    await expect(html).toHaveAttribute('lang', 'en');
    await switchTo('en');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('arkpedia:site-text-preview'))).toBeNull();
  } finally { release(); }
  await expectMenu(page, 'Database');
  await expect(html).toHaveAttribute('lang', 'en');
});

test('a live language is chosen in Settings, kept across pages, renewed and withdrawn', async ({ page }) => {
  const starter = await (await page.request.get('/api/site-text?lang=ja&preview=1')).json() as LanguagePack;
  expect(Object.keys(starter.messages).length).toBeGreaterThan(50);
  let pack: LanguagePack | null = { ...starter, version: 'first' };
  let asked = 0;
  await page.route('**/api/page-visibility', async route => {
    const response = await route.fetch();
    const answer = await response.json();
    await route.fulfill({ response, json: { ...answer, languages: pack ? [{ code: pack.lang, name: pack.name, version: pack.version }] : [] } });
  });
  await page.route('**/api/site-text?*', route => {
    asked++;
    return pack ? route.fulfill({ json: pack }) : route.fulfill({ status: 404, json: { error: 'No such language.' } });
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await settings(page).click();
  await expect(choice(page, 'en')).toHaveAttribute('aria-pressed', 'true');
  await expect(choice(page, 'ja')).toHaveText('日本語');
  await choice(page, 'ja').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expectMenu(page, 'データベース');
  await expect(choice(page, 'ja')).toHaveAttribute('aria-pressed', 'true');
  expect(asked).toBe(1);

  // Another page: the copy this browser kept is used, and is not asked for again.
  await page.goto('/operators');
  await expectMenu(page, 'データベース');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  expect(asked).toBe(1);

  // The language's text changed: the kept copy is replaced.
  pack = { ...starter, version: 'second', messages: { ...starter.messages, 'chrome:settings.title': '設定（新）' } };
  await page.reload();
  await expect(page.getByRole('button', { name: '設定（新）' })).toBeVisible();
  expect(asked).toBe(2);

  // The language is hidden again: English, and the kept copy goes.
  pack = null;
  await page.reload();
  await expectMenu(page, 'Database');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('arkpedia:site-text'))).toBeNull();
});
