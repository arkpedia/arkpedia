import { expect, test, type Page } from '@playwright/test';
import type { LanguagePack } from '../../lib/i18n/languageModel';

// The reader's side of a site language. The page arrives in English; a language is laid over
// the text layer in the browser. This copy of the site has no account database, so no language
// is live: the preview link answers from the AI translation shipped with the app, and a live
// language is stood in for by the two answers a browser would be given.
const settings = (page: Page) => page.getByRole('button', { name: /^(Settings|設定)$/ });
// The one on screen: the home page's first-visit welcome carries the same choice, hidden once
// the welcome is done.
const group = (page: Page) => page.locator('.site-language-options').filter({ visible: true });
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
