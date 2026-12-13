import { expect, test, type Page } from '@playwright/test';
import { PRIVACY_TEXT } from '../../components/privacy/strings';
import { translationVersion } from '../../lib/i18n/review/model';
import { draftKey } from '../../lib/i18n/review/game';
import type { ReviewDocument, ReviewSave } from '../../lib/i18n/review/types';

const english = PRIVACY_TEXT.messages['notice.community.translations'];
const translation = 'Diese Meldung bezieht sich auf einen öffentlichen Abschnitt.';
const address = 'privacy:notice.community.translations';
const ref = { language: 'de', document: 'site', key: address, version: translationVersion(english, translation) };

async function selectPart(page: Page, selector: string) {
  const element = page.locator(selector).first();
  await element.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await element.evaluate(el => {
    const range = document.createRange();
    range.setStart(el.firstChild!, 1);
    range.setEnd(el.firstChild!, 8);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

async function reader(page: Page, repeated = false) {
  const messages = {
    [address]: translation,
    ...(repeated && { 'privacy:notice.community.reports': translation }),
    'translation-reports:action': 'Übersetzung melden',
    'translation-reports:suggestion': 'Dein Vorschlag',
    'translation-reports:send': 'Senden',
    'translation-reports:thanks': 'Vielen Dank für deine Hilfe.',
  };
  await page.route('**/api/site-text?*', route => route.fulfill({
    json: { lang: 'de', name: 'Deutsch', version: 'fixture', reporting: true, messages },
  }));
}

test('touch and keyboard can report one passage without copying selected words, parameters or a private URL', async ({ page, isMobile }) => {
  const posts: unknown[] = [];
  const staff: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/dashboard/')) staff.push(request.url()); });
  await page.route('**/api/translation-reports*', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { confirmed: [ref] } });
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: { received: true } });
  });
  await reader(page);
  await page.goto('/privacy?lang=de&unrelated=private');
  const passage = page.locator('#translation-reports');
  await expect(passage).toHaveAttribute('data-translation-flag', 'confirmed');
  const menu = page.getByRole('button', { name: 'Übersetzung melden' });
  await selectPart(page, '#translation-reports');
  await expect(menu).toBeVisible();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe(translation.slice(1, 8));
  if (isMobile) await menu.tap();
  else {
    await page.keyboard.press('Tab');
    await expect(menu).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('dialog').locator('blockquote')).toHaveText(translation);
  await page.getByRole('textbox', { name: 'Dein Vorschlag' }).fill('Ein besserer Vorschlag.');
  expect(posts).toEqual([]);
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Vielen Dank für deine Hilfe.');
  expect(posts).toEqual([{ ref, preview: true, suggestion: 'Ein besserer Vorschlag.' }]);
  expect(staff).toEqual([]);
});

test('a formatted voice and a module effect point to their full original fields', async ({ page, isMobile }) => {
  const id = 'char_291_aglina';
  const source = "Dr. {@nickname}, I made a really strong brew with our new coffee machine. Wanna try? You can only have one cup a day, though. Don't want you up all night!";
  const line = 'Mein Kaffee ist stark. '.repeat(12) + '<i>Probier ihn, Dr. {@nickname}!</i>';
  const effect = 'SP recovery +0.2/s when there are enemies within range';
  const benefit = 'SP-Regeneration +0.2/s, wenn Gegner in Reichweite sind.';
  const entry = (key: string, value: string) => ({
    language: 'de', document: 'operator:' + id, key: draftKey(key), version: translationVersion(key, value),
  });
  const voice = entry(source, line);
  const posts: unknown[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reader(page);
  await page.route('**/_operator-drafts/de/' + id + '.json*', route => route.fulfill({
    json: { version: 1, id, lang: 'de', text: { [source]: line, [effect]: benefit } },
  }));
  await page.route('**/api/translation-reports*', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { confirmed: [voice, entry(effect, benefit)] } });
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: { received: true } });
  });
  await page.goto('/operators/Angelina?lang=de#voiceLines');
  const passage = '#operator-voiceLines li p[lang="de"]';
  await expect(page.locator(passage)).toHaveAttribute('data-translation-flag', 'confirmed');
  await page.evaluate(() => document.fonts.ready);
  await page.locator(passage + ' em').scrollIntoViewIfNeeded();
  await selectPart(page, passage + ' em');
  const report = page.getByRole('button', { name: 'Übersetzung melden' });
  if (isMobile) await report.tap();
  else await report.click();
  const quote = page.locator('form[data-translation-tools] blockquote');
  await expect(quote).toContainText('Probier ihn, Doktor!');
  await expect(quote).not.toContainText(/\{@nickname\}|<\/?i>/);
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toBeVisible();
  expect(posts).toEqual([{ ref: voice, preview: true }]);
  await page.keyboard.press('Escape');
  const body = '.op-module-stage-detail > p > span[data-translation-flag="confirmed"]';
  await expect(page.locator(body).first()).toHaveText(benefit);
  await selectPart(page, body);
  await report.click();
  await expect(quote).toHaveText(benefit);
});

test('navigating cancels the form and an offline or hanging request never traps the reader', async ({ page }) => {
  let resume: () => void = () => {};
  const pending = new Promise<void>(resolve => { resume = resolve; });
  let posts = 0;
  await page.route('**/api/translation-reports*', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { confirmed: [ref] } });
    if (++posts > 1) await pending;
    await route.abort('internetdisconnected').catch(() => {});
  });
  await reader(page);
  await page.goto('/privacy?lang=de');
  await expect(page.locator('#translation-reports')).toHaveAttribute('data-translation-flag', 'confirmed');
  const report = page.getByRole('button', { name: 'Übersetzung melden' });
  const dialog = page.getByRole('dialog');
  await selectPart(page, '#translation-reports');
  await report.click();
  await dialog.getByRole('textbox').fill('Vorschlag');
  const send = dialog.getByRole('button', { name: 'Senden', exact: true });
  await send.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveValue('Vorschlag');
  try {
    await send.click();
    await expect.poll(() => posts).toBe(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  } finally { resume(); }
  await selectPart(page, '#translation-reports');
  await report.click();
  await expect(dialog.getByRole('textbox')).toHaveValue('');
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/game-modes'));
  await expect(page).toHaveURL(/\/game-modes$/);
  await expect(report).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(posts).toBe(2);
});

test('duplicate labels, private controls and stale versions are never guessed', async ({ page }) => {
  const reports = page.waitForResponse(response => response.url().includes('/api/translation-reports?'));
  await page.route('**/api/translation-reports*', route =>
    route.fulfill({ json: { confirmed: [ref, { ...ref, version: 'before.after' }] } }));
  await reader(page, true);
  await page.goto('/privacy?lang=de');
  await reports;
  await expect(page.getByText(translation, { exact: true })).toHaveCount(2);
  await selectPart(page, '#translation-reports');
  const menu = page.getByRole('button', { name: 'Übersetzung melden' });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(menu).toHaveCount(0);
  await expect(page.locator('[data-translation-flag]')).toHaveCount(0);
  await page.evaluate(() => {
    const form = document.createElement('form');
    const text = document.createElement('label');
    text.id = 'protected';
    text.textContent = document.querySelector('#translation-reports')!.textContent;
    form.appendChild(text);
    document.body.appendChild(form);
  });
  await selectPart(page, '#protected');
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(menu).toHaveCount(0);
});

test('the workspace groups wording, protects reviewed contexts and saves only explicitly selected uses', async ({ page }) => {
  const saved: ReviewSave[] = [];
  const doc: ReviewDocument = {
    language: 'de', document: 'site', title: 'Site text',
    lines: ['navigation', 'toolbar', 'footer'].map((section, i) => ({
      section, key: section + ':all', english: 'All', value: 'Alle', origin: 'ai', stamp: 'stamp' + i, reviewed: i === 2,
    })),
  };
  await page.route('**/_next/data/**/dashboard/translations.json*', route => route.fulfill({ json: { pageProps: {}, __N_SSP: true } }));
  await page.route('**/api/dashboard/translation-reports*', route => route.fulfill({ json: { items: [], next: null } }));
  await page.route('**/api/dashboard/translations*', route => {
    const req = route.request();
    if (req.method() === 'POST') {
      saved.push(req.postDataJSON() as ReviewSave);
      return route.fulfill({ json: { saved: true } });
    }
    return route.fulfill({ json: req.url().includes('view=menu')
      ? { admin: false, operators: [], announcements: [], languages: [
        { code: 'de', nativeName: 'Deutsch', name: 'German', status: 'preview' },
        { code: 'pt-PT', nativeName: 'Português (Portugal)', name: 'Portuguese', status: 'preview' },
      ] }
      : doc });
  });
  await reader(page);
  await page.route('**/api/translation-reports*', route => route.fulfill({ json: { confirmed: [] } }));
  const ready = page.waitForResponse(response => response.url().includes('/api/translation-reports?'));
  await page.goto('/privacy?lang=de');
  await ready;
  await page.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => Promise<void> } } })
    .next.router.push('/dashboard/translations?language=de'));
  await page.getByRole('button', { name: /3 uses/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('summary').click();
  await expect(dialog.getByRole('checkbox', { name: 'Also update footer:all' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Also update toolbar:all' }).check();
  await dialog.getByRole('textbox', { name: 'Deutsch' }).fill('Alles');
  await dialog.getByRole('checkbox', { name: 'Reviewed', exact: true }).check();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(saved).toEqual([{
    language: 'de', document: 'site', value: 'Alles', reviewed: true,
    targets: [{ key: 'navigation:all', stamp: 'stamp0' }, { key: 'toolbar:all', stamp: 'stamp1' }],
  }]);
  // A compact header can overlap even when both grid cells are inside the viewport.
  await page.setViewportSize({ width: 320, height: 640 });
  const language = page.getByRole('combobox', { name: 'Language' });
  await language.click();
  await page.getByRole('option', { name: /Português/ }).click();
  await expect(language).toContainText('Português');
  expect(await language.evaluate(el => {
    const control = el.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(document.querySelector('h1')!);
    return Array.from(text.getClientRects()).every(line => line.right <= control.left || line.bottom <= control.top);
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
