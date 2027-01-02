import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pin from '../../config/story-supplement.json';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { DOCTOR_NAME_KEY } from '../../lib/story/storyDoctorStorage';
import { STORY_REPLIES_KEY } from '../../lib/story/storyReplies';

const revision = pin.reader.revision;
const address = '/story/read?chapter=main_0&part=0';
const custom = 'TestNameΩ';
const attack = '</title><img src="https://example.invalid/pixel" onerror="alert(1)"><script>alert(2)</script>';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Save offline text' });
const log = (page: Page) => page.getByRole('dialog', { name: 'Dialogue log' });
const opener = (page: Page) => log(page).getByRole('button', { name: 'Save offline text' });
const story = (opening: string, right: string) => [
  `[name="Guide"]${opening}`,
  `[Decision(options="East;${right}",values="1;2")]`,
  '[Predicate(references="1")]',
  '[name="Guide"]Eastern route.',
  '[Predicate(references="2")]',
  `[name="Guide"]${right}!`,
  '[Predicate]',
  'Next morning.',
].join('\n');
const jp = story('こんにちは、{@nickname}。', '西へ');
const headers = { 'Access-Control-Allow-Origin': '*' };

async function fixture(page: Page, baseURL: string, branch: boolean, regional = false) {
  const requests: string[] = [];
  await page.addInitScript(({ keys, custom, revision, branch, regional }) => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now(),
    }));
    localStorage.setItem(keys.doctor, custom);
    if (branch) localStorage.setItem(keys.answers, JSON.stringify([{ id: 'main_0', part: 0, revision, answers: { 1: 1 } }]));
    if (regional) localStorage.setItem(keys.language, 'jp');
  }, { keys: { doctor: DOCTOR_NAME_KEY, answers: STORY_REPLIES_KEY, language: STORY_LANGUAGE_KEY }, custom, revision, branch, regional });
  const rows = parseNativeStory(story('Good day.', 'West'));
  if (!regional) {
    rows[0].speaker = attack;
    rows[0].text = 'Good day. ' + attack;
    rows[1].decision![1].label += ' ' + attack;
  }
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'media' || /story-audio|\.(mp4|mp3|m4a|flac|ogg|wav)$/i.test(url.pathname)) return route.abort();
    if (/\/story-reader\/main_0(?:\/0)?\.json$|\/story\/obt\/offline\.txt$/.test(url.pathname)) {
      requests.push(url.pathname);
      if (url.pathname.endsWith('.txt')) return route.fulfill({ contentType: 'text/plain', headers, body: jp });
      if (url.pathname.endsWith('/0.json')) return route.fulfill({ headers, json: rows });
      return route.fulfill({ headers, json: {
        revision, title: 'Travel', url: 'https://example.invalid/source', minutes: 1, cast: [], pairs: [],
        sections: [{ index: 0, title: 'Forest', code: 'T-0', tag: 'before', path: 'obt/offline', minutes: 1, cast: [], pairs: [] }],
      } });
    }
    return url.origin === new URL(baseURL).origin ? route.continue() : route.abort();
  });
  await page.goto(address + (branch ? '#line-5' : '#line-1'));
  await expect(page.locator(branch ? '[data-line="5"]' : '[data-answer="0"]').first()).toBeAttached();
  if (regional) await expect(page.locator('[data-reader-dialogue]')).toHaveAttribute('lang', 'ja');
  await page.getByRole('button', { name: 'Dialogue log', exact: true }).click();
  await expect(opener(page)).toBeVisible();
  expect(await log(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  return requests;
}

async function save(page: Page, label: string, info: TestInfo) {
  const waiting = page.waitForEvent('download');
  await dialog(page).getByRole('button', { name: label, exact: true }).click();
  const download = await waiting;
  const name = download.suggestedFilename();
  const path = info.outputPath(name);
  await download.saveAs(path);
  await expect(dialog(page).getByRole('status')).toContainText(name);
  return { path, name, html: await readFile(path, 'utf8') };
}

async function disconnected(browser: Browser, path: string, dark: boolean) {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block', colorScheme: dark ? 'dark' : 'light',
    viewport: dark ? { width: 1280, height: 720 } : { width: 320, height: 568 } });
  const page = await context.newPage();
  const remote: string[] = [];
  page.on('request', request => { if (!request.url().startsWith('file:')) remote.push(request.url()); });
  try {
    await page.goto(pathToFileURL(path).href);
    await expect(page.locator('h1')).toContainText('Forest');
    await expect(page.locator('script, img, video, audio, iframe, a, link, form, object')).toHaveCount(0);
    await expect(page.locator('main')).toContainText(attack);
    await expect(page.locator('li strong')).toContainText(['Your reply']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(dark);
    expect(remote).toEqual([]);
  } finally { await context.close(); }
}

test('save through the current line or the full selected path and open without a connection', async ({ page, browser, baseURL, isMobile }, info) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  const requests = await fixture(page, baseURL!, true);
  const count = requests.length;
  await opener(page).press('Enter');
  await expect(dialog(page)).toContainText('English');
  await expect(dialog(page)).toContainText('upcoming lines');
  const partial = await save(page, 'Through line 6', info);
  expect(partial.name).toBe('arkpedia-main_0-part-1-en-through-6.html');
  expect(partial.html).toContain('West!');
  expect(partial.html).not.toMatch(/East|Next morning|example\.invalid\/source/);
  expect(partial.html).not.toContain(custom);
  await disconnected(browser, partial.path, !isMobile);
  const whole = await save(page, 'Entire section', info);
  expect(whole.html).toContain('Next morning.');
  expect(whole.html).not.toContain('East');
  expect(requests).toHaveLength(count);
  await page.keyboard.press('Escape');
  await expect(opener(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(log(page)).toHaveCount(0);
});

test('unanswered alternatives stay hidden even in the full section', async ({ page, baseURL }, info) => {
  await fixture(page, baseURL!, false);
  await opener(page).click();
  const whole = await save(page, 'Entire section', info);
  expect(whole.html).toContain('No reply chosen');
  expect(whole.html).toContain('Next morning.');
  expect(whole.html).not.toMatch(/West|East/);
});

test('regional text is reused without a network request and removes the personalized Doctor name', async ({ page, baseURL }, info) => {
  const requests = await fixture(page, baseURL!, true, true);
  await expect(log(page)).toContainText(custom);
  const count = requests.length;
  await opener(page).click();
  await expect(dialog(page)).toContainText('日本語');
  const file = await save(page, 'Through line 6', info);
  expect(file.html).toContain('<html lang="ja">');
  expect(file.html).toContain('こんにちは、ドクター。');
  expect(file.html).toContain('西へ!');
  expect(file.html).not.toContain(custom);
  expect(file.html).not.toMatch(/East|Next morning/);
  expect(requests).toHaveLength(count);
});
