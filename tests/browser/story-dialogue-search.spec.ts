import { expect, test, type Page } from '@playwright/test';
import pin from '../../config/story-supplement.json';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { STORY_PROGRESS_EVENT, STORY_PROGRESS_KEY, type StoryProgress } from '../../lib/story/storyProgress';
import { STORY_REPLIES_EVENT, STORY_REPLIES_KEY } from '../../lib/story/storyReplies';

const revision = pin.reader.revision;
const raw = (speaker: string, east: string, west: string) => [
  `[name="${speaker}"]Welcome.`,
  '[Decision(options="East;West",values="1;2")]',
  '[Predicate(references="1")]',
  `[name="${speaker}"]${east}`,
  '[Predicate(references="2")]',
  `[name="${speaker}"]${west}`,
  '[Predicate]',
  'A new day.',
].join('\n');
const rows = parseNativeStory(raw('Guide', 'East gate signal.', 'West gate signal.'));
const jp = raw('案内人', '東門の合図', '西門の合図');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Search dialogue' });
const launch = (page: Page) => page.getByRole('button', { name: 'Search dialogue', exact: true });
const field = (page: Page) => dialog(page).getByRole('searchbox', { name: 'Speaker or text' });
const headers = { 'Access-Control-Allow-Origin': '*' };

async function fixture(page: Page, baseURL: string, progress: StoryProgress) {
  const requests: string[] = [];
  const state = { requests, delay: null as Promise<void> | null, fail: -1, missing: -1, translate: true };
  await page.addInitScript(({ progress, revision, keys }) => {
    localStorage.setItem(keys.progress, JSON.stringify(progress));
    localStorage.setItem(keys.bookmarks, JSON.stringify([['main_2', 0, 2]]));
    localStorage.setItem(keys.replies, JSON.stringify([{ id: 'main_0', part: 0, revision, answers: { 1: 1 } }]));
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now(),
    }));
  }, { progress, revision, keys: { progress: STORY_PROGRESS_KEY, bookmarks: READER_BOOKMARKS_KEY, replies: STORY_REPLIES_KEY } });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'media' || /story-audio|\.(mp4|mp3|m4a|ogg|wav)$/i.test(url.pathname)) return route.abort();
    const file = /\/story-reader\/([\w-]+)(?:\/(\d+))?\.json$/.exec(decodeURI(url.pathname));
    if (file) {
      const [, id, part] = file;
      requests.push(file[0]);
      if (!part) return route.fulfill({ headers, json: {
        title: id, url: '', revision, minutes: 1, cast: [], pairs: [],
        sections: Array.from({ length: 20 }, (_, index) => ({
          index, title: 'Test', code: '', tag: '', minutes: 1, cast: [], pairs: [], path: 'obt/test_search',
        })),
      } });
      if (state.delay) await state.delay;
      if (Number(part) === state.fail) return route.fulfill({ status: 503, headers });
      if (Number(part) === state.missing) return route.fulfill({ status: 404, headers });
      return route.fulfill({ headers, json: rows });
    }
    if (url.pathname.endsWith('/story/obt/test_search.txt')) {
      requests.push(url.pathname);
      return route.fulfill({ contentType: 'text/plain', headers, body: state.translate ? jp : '…' });
    }
    return url.origin === new URL(baseURL).origin ? route.continue() : route.abort();
  });
  await page.goto('/story?view=list');
  await launch(page).press('Enter');
  await expect(dialog(page)).toBeVisible();
  return state;
}

test.beforeEach(async ({ page, isMobile }) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
});

test('dialogue lookup skips unfinished, manga and stale positions and requests nothing before submit', async ({ page, baseURL }) => {
  const { requests } = await fixture(page, baseURL!, { main_0: [999], 'manga-test': [1] });
  await expect(dialog(page)).toContainText('Mark a story section as read');
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeFocused();
  expect(requests).toEqual([]);
});

test('saved branches, private lookup, matching translation, bookmark and exact deep link', async ({ page, baseURL }) => {
  const sent: string[] = [];
  page.on('request', request => sent.push(request.url(), request.postData() ?? ''));
  const state = await fixture(page, baseURL!, { main_0: [0, 999], main_1: [0], act21mini: [0] });
  const search = dialog(page);
  await search.getByRole('combobox', { name: 'Search category' }).click();
  await page.getByRole('option', { name: 'Main Story', exact: true }).click();
  await search.getByRole('combobox', { name: 'Search chapter' }).click();
  await page.getByRole('option', { name: /Chapter 00/ }).click();
  await field(page).fill('gate signal');
  expect(state.requests).toEqual([]);
  await field(page).press('Enter');
  const result = search.getByRole('link', { name: /West gate signal/ });
  await expect(result).toHaveAttribute('href', '/story/read?chapter=main_0&part=0#line-5');
  await expect(search).not.toContainText('East gate signal');
  await expect(search).toContainText('1 matching line');
  expect(state.requests).toEqual(['/story-reader/main_0.json', '/story-reader/main_0/0.json']);
  await search.getByRole('button', { name: 'Bookmark line 6' }).click();
  await expect(search.getByRole('button', { name: 'Remove bookmark for line 6' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORY_FAVORITES_KEY)).toEqual([
    { id: 'main_0', part: 0, line: 5, revision, answers: { 1: 1 } },
  ]);
  await search.getByRole('button', { name: 'Compare line 6' }).click();
  expect(state.requests).toHaveLength(2);
  const language = search.getByRole('combobox', { name: 'Compare language' });
  await language.click();
  await page.getByRole('option', { name: '日本語' }).click();
  await expect(search.locator('[lang=ja]')).toContainText('西門の合図');
  await expect(search).not.toContainText('東門の合図');
  state.translate = false;
  await language.click();
  await page.getByRole('option', { name: '한국어' }).click();
  await expect(search).toContainText('No matching translation');
  await expect(search.locator('[lang=ja]')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_LANGUAGE_KEY)).toBeNull();
  expect(sent.some(value => /gate(?: |%20|\+)signal/i.test(value))).toBe(false);
  expect(await search.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await result.press('Enter');
  await expect(page).toHaveURL(/part=0#line-5$/);
  await expect(page.locator('[data-line="5"]')).toContainText('West gate signal');
  const beforeBack = state.requests.length;
  await page.locator('[data-story-back="stories"]').click();
  await expect(result).toBeFocused();
  await expect(field(page)).toHaveValue('gate signal');
  await expect(search.getByRole('combobox', { name: 'Search chapter' })).toContainText('Chapter 00');
  expect(state.requests).toHaveLength(beforeBack);
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeFocused();
});

test('stopping ignores late scripts, retry touches only failed sections, and revoked progress clears results', async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!, { main_0: [0, 1, 2] });
  let release!: () => void;
  state.delay = new Promise(resolve => { release = resolve; });
  try {
    await field(page).fill('Welcome');
    await field(page).press('Enter');
    await expect.poll(() => state.requests.length).toBe(3);
    await dialog(page).getByRole('button', { name: 'Stop' }).click();
    await expect(dialog(page)).toContainText('Stopped');
  } finally {
    state.delay = null;
    release();
  }
  state.fail = 1;
  state.missing = 2;
  await dialog(page).getByRole('button', { name: 'Search next 3' }).click();
  await expect(dialog(page)).toContainText('1 section failed to load.');
  await expect(dialog(page)).toContainText('1 section has no reader text.');
  await expect(dialog(page).getByRole('link')).toHaveCount(1);
  state.fail = -1;
  const previous = state.requests.length;
  await dialog(page).getByRole('button', { name: 'Retry failed sections' }).click();
  await expect(dialog(page).getByRole('link')).toHaveCount(2);
  expect(state.requests.slice(previous)).toEqual(['/story-reader/main_0.json', '/story-reader/main_0/1.json']);
  await page.evaluate(({ key, event }) => {
    localStorage.removeItem(key);
    window.dispatchEvent(new Event(event));
  }, { key: STORY_PROGRESS_KEY, event: STORY_PROGRESS_EVENT });
  await expect(dialog(page)).toContainText('Mark a story section as read');
  await expect(dialog(page).getByRole('link')).toHaveCount(0);
});

test('a large read history waits for explicit continuation and respects sparse chapter numbering', async ({ page, baseURL, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  const state = await fixture(page, baseURL!, { main_0: Array.from({ length: 17 }, (_, i) => i) });
  await field(page).fill('not in the sample');
  await field(page).press('Enter');
  await expect(dialog(page)).toContainText('Checked 12 of 14');
  await expect(dialog(page)).toContainText('0 matching lines');
  expect(state.requests).toHaveLength(13);
  await dialog(page).getByRole('button', { name: 'Search next 2' }).click();
  await expect(dialog(page)).toContainText('Checked 14 of 14');
  expect(state.requests.map(file => file.match(/\/(\d+)\.json$/)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b))
    .toEqual([0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 14, 15, 16]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('changing a reply clears old matches in an open search and on return from the reader', async ({ page, baseURL }) => {
  await fixture(page, baseURL!, { main_0: [0] });
  const search = dialog(page);
  const changeReply = (option: number) => page.evaluate(({ key, revision, option, event }) => {
    localStorage.setItem(key, JSON.stringify([{ id: 'main_0', part: 0, revision, answers: { 1: option } }]));
    window.dispatchEvent(new Event(event));
  }, { key: STORY_REPLIES_KEY, event: STORY_REPLIES_EVENT, revision, option });
  await field(page).fill('gate signal');
  await field(page).press('Enter');
  await expect(search.getByRole('link')).toContainText('West gate signal');
  await changeReply(0);
  await expect(search.getByRole('link')).toHaveCount(0);
  await field(page).press('Enter');
  await expect(search.getByRole('link')).toContainText('East gate signal');
  await search.getByRole('link').click();
  await expect(page.locator('[data-line="3"]')).toContainText('East gate signal');
  await changeReply(1);
  await page.locator('[data-story-back="stories"]').click();
  await expect(launch(page)).toBeVisible();
  await expect(search).toHaveCount(0);
  await launch(page).click();
  await expect(field(page)).toHaveValue('');
});

test('long match lists render in batches and keep the search controls stable', async ({ page, baseURL, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  const state = await fixture(page, baseURL!, { main_0: Array.from({ length: 17 }, (_, i) => i) });
  await field(page).fill('.');
  await dialog(page).evaluate(async element => {
    await document.fonts.ready;
    await Promise.all(element.getAnimations().map(animation => animation.finished));
  });
  const before = await field(page).boundingBox();
  await field(page).press('Enter');
  const search = dialog(page);
  await expect(search).toContainText('Checked 12 of 14');
  await expect(search.getByRole('link')).toHaveCount(24);
  expect(Math.abs((await field(page).boundingBox())!.y - before!.y)).toBeLessThan(1);
  await search.getByRole('link').last().focus();
  await expect(search.getByRole('link')).toHaveCount(25);
  const last = search.getByRole('link').last();
  await last.focus();
  await expect(last).toBeInViewport();
  expect(state.requests).toHaveLength(13);
});
