import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createSiteLanguagesDemo } from '../../components/dashboard/siteLanguagesDemo';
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
}
const card = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) }).first();
const detail = (page: Page, code: string) => page.locator(`[data-language="${code}"]`);
const chip = (page: Page, state: string) => page.locator(`button.filter-chip[data-state="${state}"]`);
const rows = (page: Page) => page.locator('ul[aria-label^="Translation"] > li, ul[aria-label*="translation" i] > li');

test('a language shows how far it is, by state and by part of the site', async ({ page }) => {
  await open(page);
  await expect(detail(page, 'ja')).toContainText(/100%\s*translated/);
  await expect(detail(page, 'ja')).toContainText(/60%\s*checked/);
  await card(page, 'Français').click();
  const french = detail(page, 'fr');
  await expect(french).toContainText(/81%\s*translated/);
  await expect(french).toContainText(/22%\s*checked/);
  await expect(chip(page, 'missing')).toContainText('17');
  await expect(chip(page, 'outdated')).toContainText('2');
  await expect(french.getByRole('img', { name: '22 checked, 61 to check, 2 outdated and 17 missing, of 102' })).toBeVisible();
  // A native name is never set in capitals.
  await expect(french.getByRole('heading', { level: 2 }).locator('[lang="fr"]')).toHaveCSS('text-transform', 'none');
  await chip(page, 'outdated').click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('The English changed after this was translated');
  await chip(page, 'missing').click();
  await expect(rows(page)).toHaveCount(17);
  await french.getByRole('searchbox', { name: 'Search the text' }).fill('chrome:account');
  await expect(rows(page).first()).toContainText('chrome:account');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a translation is typed, checked against its placeholders, ticked and saved', async ({ page }) => {
  await open(page);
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
  await expect(french).toContainText(/83%\s*translated/);
  await expect(chip(page, 'outdated')).toContainText('0');
});

test('a language is added from the AI translation, checked in one go, made live and removed', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add language', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add a language' });
  await add.getByRole('combobox', { name: 'Language' }).click();
  await add.getByRole('option', { name: /^Chinese \(Simplified\)/ }).click();
  await add.getByRole('button', { name: 'Add language', exact: true }).click();
  const chinese = detail(page, 'zh-CN');
  await expect(chinese).toContainText(/100%\s*translated/);
  await expect(chinese).toContainText(/0%\s*checked/);
  await expect(chinese.getByRole('radio', { name: 'Hidden' })).toHaveAttribute('aria-checked', 'true');
  // Going live with text nobody has read asks first, and says how much.
  await chinese.getByRole('radio', { name: 'Live' }).click();
  const confirm = page.getByRole('dialog', { name: 'Make Chinese (Simplified) live?' });
  await expect(confirm).toContainText('102 strings are translated but not checked by a person');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(chinese.getByRole('radio', { name: 'Hidden' })).toHaveAttribute('aria-checked', 'true');
  await chinese.getByRole('button', { name: /^Tick all shown as checked/ }).click();
  await chinese.getByRole('button', { name: 'Save translations' }).click();
  await expect(chinese).toContainText(/100%\s*checked/);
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
