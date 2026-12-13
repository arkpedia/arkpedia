import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createSiteLanguagesDemo } from '../../components/dashboard/siteLanguagesDemo';
import { translatedShare, type LanguageDetail, type LanguageProgress, type LanguagesAnswer } from '../../lib/i18n/languageModel';
import { expandMusicPlayer } from './music-navigation-helpers';
import { adminNotices, expectAdminView, openAdmin } from './admin-shell';

// The Languages view on the real Admin route. Its one endpoint is answered by the sample's
// store (components/dashboard/siteLanguagesDemo.ts), which runs on the same rules as the
// account database's (lib/i18n/languageModel.ts): three seeded languages and the AI
// translations shipped with the app. /admin-preview is not in a production build.
async function open(page: Page) {
  const languages = createSiteLanguagesDemo(async code => JSON.parse(fs.readFileSync(`lib/i18n/starter/${code}.json`, 'utf8')) as Record<string, string>);
  await page.route('**/_next/data/**/dashboard/campaigns.json*', route => route.fulfill({ json: { pageProps: { catalog: null }, __N_SSP: true } }));
  await page.route('**/api/dashboard/languages*', async route => {
    const request = route.request();
    const answer = await languages(new URL(request.url()), { method: request.method(), body: request.postData() ?? undefined });
    await route.fulfill({ status: answer.status, contentType: 'application/json', body: await answer.text() });
  });
  await openAdmin(page, '?tab=languages');
  await expectAdminView(page, 'Languages');
  await expect(page.locator('[data-language="ja"]')).toBeVisible();
  // How far a language is in the store right now. The figures move whenever text joins the
  // layer, so what the view must show is read from the store, never written down here.
  const progress = async (code: string): Promise<LanguageProgress> => {
    const answer = await (await languages(new URL('http://admin.test/api/dashboard/languages'))).json() as LanguagesAnswer;
    return answer.languages.find(language => language.code === code)!.progress;
  };
  // How many messages "Fill from the AI translation" would write now. The shipped packs may
  // lag the English, so a language can lack text no fill can give it yet.
  progress.fill = async (code: string): Promise<number> =>
    ((await (await languages(new URL(`http://admin.test/api/dashboard/languages?language=${code}`))).json()) as LanguageDetail).aiFill;
  return progress;
}
// A share as the view prints it (components/dashboard/SiteLanguages.tsx `percent`).
const percent = (share: number) => `${share > 0 && share < 0.01 ? '<1' : share < 1 && share > 0.99 ? 99 : Math.round(share * 100)}%`;
const translated = (progress: LanguageProgress) => new RegExp(`${percent(translatedShare(progress))}\\s*translated`);
const checked = (progress: LanguageProgress) => new RegExp(`${percent(progress.reviewed / progress.total)}\\s*checked`);
const card = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) }).first();
const detail = (page: Page, code: string) => page.locator(`[data-language="${code}"]`);
const chip = (page: Page, state: string) => page.locator(`button.filter-chip[data-state="${state}"]`);
const rows = (page: Page) => page.locator('ul[aria-label^="Translation"] > li, ul[aria-label*="translation" i] > li');

test('a language shows how far it is, by state and by part of the site', async ({ page }) => {
  const progress = await open(page);
  const japanese = await progress('ja');
  expect(japanese.outdated).toBe(0);
  expect(japanese.reviewed).toBeGreaterThan(0);
  await expect(detail(page, 'ja')).toContainText(translated(japanese));
  await expect(detail(page, 'ja')).toContainText(checked(japanese));
  await card(page, 'Français').click();
  const french = detail(page, 'fr');
  const fr = await progress('fr');
  expect(fr.outdated).toBe(2);
  expect(fr.missing).toBeGreaterThan(0);
  await expect(french).toContainText(translated(fr));
  await expect(french).toContainText(checked(fr));
  await expect(chip(page, 'missing')).toContainText(String(fr.missing));
  await expect(chip(page, 'outdated')).toContainText('2');
  await expect(french.getByRole('img', { name: `${fr.reviewed} checked, ${fr.unchecked} to check, 2 outdated and ${fr.missing} missing, of ${fr.total}` })).toBeVisible();
  // A native name is never set in capitals.
  await expect(french.getByRole('heading', { level: 2 }).locator('[lang="fr"]')).toHaveCSS('text-transform', 'none');
  await chip(page, 'outdated').click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('The English changed after this was translated');
  await chip(page, 'missing').click();
  await expect(rows(page)).toHaveCount(Math.min(fr.missing, 40));
  await french.getByRole('searchbox', { name: 'Search the text' }).fill('chrome:account');
  await expect(rows(page).first()).toContainText('chrome:account');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a translation is typed, checked against its placeholders, ticked and saved', async ({ page }) => {
  const progress = await open(page);
  await card(page, 'Français').click();
  const french = detail(page, 'fr');
  await chip(page, 'outdated').click();
  await expect(rows(page)).toHaveCount(2);
  const save = french.getByRole('button', { name: 'Save translations' });
  await expect(save).toBeDisabled();
  // A placeholder the English does not have is refused before it can be saved.
  const account = french.getByRole('textbox', { name: 'Translation of chrome:account.mine' });
  await account.fill('Mon compte {oops}');
  await expect(rows(page).nth(1)).toContainText('{oops} is not in the English.');
  await expect(french).toContainText('1 translation does not fit the English.');
  await expect(save).toBeDisabled();
  await account.fill('Mon compte à moi');
  await rows(page).first().getByRole('checkbox', { name: 'Checked' }).check();
  await expect(french).toContainText('Unsaved changes');
  await save.click();
  await expect.poll(() => adminNotices(page)).toContain('2 translations saved · French');
  // The rows stay where they were worked on; the numbers move.
  await expect(rows(page)).toHaveCount(2);
  const after = await progress('fr');
  expect(after.outdated).toBe(0);
  await expect(french).toContainText(translated(after));
  await expect(chip(page, 'outdated')).toContainText('0');
});

test('what a language still lacks is filled from the AI translation in one action', async ({ page }) => {
  const progress = await open(page);
  await card(page, 'Français').click();
  const french = detail(page, 'fr');
  const before = await progress('fr');
  const adds = await progress.fill('fr');
  expect(adds).toBeGreaterThan(0);
  const fill = french.getByRole('button', { name: 'Fill from the AI translation' });
  await fill.click();
  await expect.poll(() => adminNotices(page)).toContain(`${adds} translations added from the AI translation · French`);
  // What the pack does not have yet stays missing; the outdated lines it has are replaced.
  const after = await progress('fr');
  expect(after.outdated).toBe(0);
  await expect(chip(page, 'missing')).toContainText(String(after.missing));
  await expect(chip(page, 'outdated')).toContainText('0');
  await expect(french).toContainText(translated(after));
  // Nothing a person checked was touched, and what was added waits to be checked.
  expect([after.reviewed, after.unchecked]).toEqual([before.reviewed, before.unchecked + adds]);
  await expect(french).toContainText(checked(after));
  // With nothing left to fill the action is not offered.
  await expect(fill).toHaveCount(0);
  // A language the pack has nothing more for never showed it.
  expect(await progress.fill('ja')).toBe(0);
  await card(page, '日本語').click();
  await expect(detail(page, 'ja').getByRole('button', { name: 'Fill from the AI translation' })).toHaveCount(0);
});

test('a language is added from the AI translation, checked in one go, made live and removed', async ({ page }) => {
  // Ticks and saves the whole pack (every site message), so it grows with the site's text: at
  // 9296 messages the mobile run took 29.9s of the default 30s, and the next strings tipped it over.
  test.slow();
  const progress = await open(page);
  await page.getByRole('button', { name: 'Add language', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add a language' });
  await add.getByRole('combobox', { name: 'Language' }).click();
  await add.getByRole('option', { name: /^Chinese \(Simplified\)/ }).click();
  await add.getByRole('button', { name: 'Add language', exact: true }).click();
  const chinese = detail(page, 'zh-CN');
  await expect(chinese).toContainText(translated(await progress('zh-CN')));
  await expect(chinese).toContainText(/0%\s*checked/);
  await expect(chinese.getByRole('radio', { name: 'Hidden' })).toHaveAttribute('aria-checked', 'true');
  // Going live with text nobody has read asks first, and says how much.
  await chinese.getByRole('radio', { name: 'Live' }).click();
  const confirm = page.getByRole('dialog', { name: 'Make Chinese (Simplified) live?' });
  await expect(confirm).toContainText(`${(await progress('zh-CN')).unchecked} strings are translated but not checked by a person`);
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(chinese.getByRole('radio', { name: 'Hidden' })).toHaveAttribute('aria-checked', 'true');
  await chinese.getByRole('button', { name: /^Tick all shown as checked/ }).click();
  await chinese.getByRole('button', { name: 'Save translations' }).click();
  await expect.poll(async () => (await progress('zh-CN')).unchecked).toBe(0);
  await expect(chinese).toContainText(checked(await progress('zh-CN')));
  // Fully checked, it still asks, since every reader is offered it at once; the warning is gone.
  await chinese.getByRole('radio', { name: 'Live' }).click();
  await expect(confirm).toContainText('Every reader will be offered it in Settings at once.');
  await expect(confirm).not.toContainText('not checked by a person');
  await confirm.getByRole('button', { name: 'Make live' }).click();
  await expect(chinese.getByRole('radio', { name: 'Live' })).toHaveAttribute('aria-checked', 'true');
  await chinese.getByRole('button', { name: 'Remove language' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Remove/ }).click();
  await expect(card(page, '简体中文')).toHaveCount(0);
});

test('saving a list separator preserves its trailing space in the text editor', async ({ page }) => {
  await open(page);
  await card(page, 'Français').click();
  const french = detail(page, 'fr');
  await french.getByRole('searchbox', { name: 'Search the text' }).fill('account:summary.join');
  const join = french.getByRole('textbox', { name: 'Translation of account:summary.join' });
  await join.fill(' · ');
  const save = french.getByRole('button', { name: 'Save translations' });
  await save.click();
  await expect(save).toBeDisabled();
  await expect(join).toHaveValue(' · ');
});

test('a short Admin sidebar reaches the final section over the player without scrolling the editor', async ({ page, isMobile }) => {
  // Between 961px and 999px the desktop sidebar shares the viewport with the taller player.
  await page.setViewportSize(isMobile ? { width: 820, height: 768 } : { width: 980, height: 540 });
  await open(page);
  if (isMobile) {
    await page.getByRole('button', { name: 'Sections', exact: true }).click();
    const links = page.getByRole('dialog', { name: 'Admin sections' }).getByRole('link');
    await links.first().hover();
    await page.mouse.wheel(0, 1800);
    await expect(links.last()).toBeInViewport({ ratio: 1 });
    await links.last().click();
    await expectAdminView(page, 'Recent changes');
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    return;
  }
  const player = await expandMusicPlayer(page);
  const side = page.locator('#admin-workspace aside');
  const last = side.getByRole('link').last();
  await side.hover();
  await page.mouse.wheel(0, 1800);
  await expect.poll(async () => {
    const bottom = await last.evaluate(el => el.getBoundingClientRect().bottom);
    return bottom <= await player.evaluate(el => el.getBoundingClientRect().top);
  }).toBe(true);
  const position = await side.evaluate(el => el.scrollTop);
  expect(position).toBeGreaterThan(0);
  await last.click();
  await expectAdminView(page, 'Recent changes');
  expect(await side.evaluate(el => el.scrollTop)).toBe(position);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('Languages keeps the editor near the active language and filters by site part from the keyboard', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  const panel = detail(page, 'ja');
  await expect(page.getByRole('link', { name: 'Review translations' })).toHaveCount(1);
  const search = panel.getByRole('searchbox');
  expect(await search.evaluate(el => el.getBoundingClientRect().top - el.closest('[data-language]')!.getBoundingClientRect().top)).toBeLessThan(640);
  const part = panel.getByRole('combobox', { name: 'By part of the site' });
  await part.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(part).toContainText('Header, menus and search');
  await expect(rows(page).first()).toContainText('chrome:');
  await expect(part).toBeFocused();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('typing keeps the active translation above Save without shifting an already visible field', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 640 } : { width: 962, height: 520 });
  await open(page);
  const panel = detail(page, 'ja');
  const field = panel.locator('textarea').first();
  const original = await field.inputValue();
  const save = panel.locator('[data-admin-save-bar]');
  for (const expanded of [true, false]) {
    if (expanded) await expandMusicPlayer(page);
    else await page.getByRole('button', { name: 'Minimize player' }).click();
    const player = page.locator('.music-player-bottombar');
    await expect(player).toHaveCount(expanded ? 1 : 0);
    await field.evaluate(el => {
      const edge = document.querySelector('.music-player-bottombar')?.getBoundingClientRect().top ?? innerHeight;
      window.scrollBy({ top: el.getBoundingClientRect().bottom - edge + 32, behavior: 'instant' });
    });
    await field.click({ position: { x: 12, y: 15 } });
    await page.keyboard.type('QA');
    await expect(save).toHaveAttribute('data-state', 'dirty');
    await expect.poll(() => field.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const bar = el.closest('form')!.querySelector('[data-admin-save-bar]')!.getBoundingClientRect();
      const edge = document.querySelector('.music-player-bottombar')?.getBoundingClientRect().top ?? innerHeight;
      return rect.bottom <= bar.top && bar.bottom <= edge && document.elementFromPoint(rect.left + 12, rect.top + 15) === el;
    })).toBe(true);
    await expect(field).toBeFocused();
    const top = await page.evaluate(() => scrollY);
    await page.keyboard.type('B');
    expect(await page.evaluate(() => scrollY)).toBe(top);
    await field.fill(original);
    await expect(save).toHaveAttribute('data-state', 'clean');
  }
});
