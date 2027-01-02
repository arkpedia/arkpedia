import { expect, test, type Page } from '@playwright/test';
import pin from '../../config/story-supplement.json';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { DOCTOR_NAME_KEY } from '../../lib/story/storyDoctorStorage';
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
const editions: Record<string,string> = {
  jp:raw('案内人', '東門の合図', '西門の合図').replace('East;West', '東;西').replace('Welcome.', 'ようこそ、{@nickname}。'),
  kr:raw('안내원', '동쪽 신호', '서쪽 신호').replace('East;West', '동쪽;서쪽'),
  cn:raw('向导', '东门信号', '西门信号').replace('East;West', '东;西'),
  tw:raw('嚮導', '東門信號', '西門信號').replace('East;West', '東;西'),
};
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Search dialogue' });
const launch = (page: Page) => page.getByRole('button', { name: 'Search dialogue', exact: true });
const field = (page: Page) => dialog(page).getByRole('searchbox', { name: 'Speaker or text' });
const headers = { 'Access-Control-Allow-Origin': '*' };

async function fixture(page: Page, baseURL: string, progress: StoryProgress) {
  const requests: string[] = [];
  const state = { requests, delay: null as Promise<void> | null, fail: -1, missing: -1, translate: true,
    regionalStatus:200, regionalDelay:null as Promise<void> | null };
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
          index, title: 'Test', code: '', tag: '', minutes: 1, cast: [], pairs: [],
          path:id === 'act21mini' ? 'activities/act21mini/level_act21mini_st01' : 'obt/test_search',
        })),
      } });
      if (state.delay) await state.delay;
      if (Number(part) === state.fail) return route.fulfill({ status: 503, headers });
      if (Number(part) === state.missing) return route.fulfill({ status: 404, headers });
      return route.fulfill({ headers, json: rows });
    }
    if (url.pathname.endsWith('/story/obt/test_search.txt')) {
      requests.push(url.pathname);
      const lang = url.pathname.split('/')[4];
      if (state.regionalDelay) await state.regionalDelay;
      return route.fulfill({ status:state.regionalStatus, contentType: 'text/plain', headers,
        body: state.translate ? editions[lang] : '…' });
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

async function setLanguage(page:Page, label:string) {
  await dialog(page).getByRole('combobox', { name:'Story language' }).click();
  await page.getByRole('option', { name:label, exact:true }).click();
}

test('search follows the chosen story edition, personalizes locally and returns to the selected reply', async ({ page, baseURL }) => {
  const sent:string[] = [];
  page.on('request', request => sent.push(request.url(), request.postData() ?? ''));
  await page.addInitScript(([language, doctor]) => {
    localStorage.setItem(language, 'jp');
    localStorage.setItem(doctor, 'RenZeta');
  }, [STORY_LANGUAGE_KEY, DOCTOR_NAME_KEY]);
  const { requests } = await fixture(page, baseURL!, { main_0:[0] });
  const search = dialog(page);
  const input = field(page);
  const link = search.getByRole('link');
  await expect(search.getByRole('combobox', { name:'Story language' })).toContainText('日本語');
  await input.fill('RenZeta');
  expect(requests).toEqual([]);
  const loading = page.waitForRequest('**/jp/gamedata/story/obt/test_search.txt');
  await input.press('Enter');
  const request = await loading;
  expect(await request.headerValue('referer')).toBeNull();
  expect(await request.headerValue('cookie')).toBeNull();
  await expect(link.locator('> span[lang=ja]')).toContainText('ようこそ、RenZeta。');
  await input.fill('案内人');
  await input.press('Enter');
  await expect(link).toHaveCount(2);
  await expect(search).not.toContainText('東門の合図');
  await input.fill('西');
  await input.press('Enter');
  await expect(link).toHaveCount(2);
  await expect(link.first().locator('> span[lang=ja]')).toHaveText('西');
  const selected = link.last();
  await expect(selected).toHaveAttribute('href', '/story/read?chapter=main_0&part=0#line-5');
  const beforeCompare = requests.length;
  await search.getByRole('button', { name:'Compare line 6' }).click();
  expect(requests).toHaveLength(beforeCompare);
  await search.getByRole('combobox', { name:'Compare language' }).click();
  await page.getByRole('option', { name:'English', exact:true }).click();
  await expect(search.locator('[role=status][lang=en]')).toContainText('West gate signal');
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_LANGUAGE_KEY)).toBe('jp');
  expect(sent.some(value => /RenZeta|案内人|%E6%A1%88%E5%86%85%E4%BA%BA/i.test(value))).toBe(false);
  await selected.press('Enter');
  await expect(page.locator('[data-reader-dialogue][lang=ja] [data-line="5"]')).toHaveText('西門の合図');
  const beforeBack = requests.length;
  await page.locator('[data-story-back="stories"]').click();
  await expect(selected).toBeFocused();
  await expect(input).toHaveValue('西');
  expect(requests).toHaveLength(beforeBack);
});

test('changing edition cancels late searches without an implicit retry and keeps answers and speakers localized', async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!, { main_0:[0] });
  const search = dialog(page);
  const input = field(page);
  const links = search.getByRole('link');
  await setLanguage(page, '日本語');
  await input.fill('案内人');
  expect(state.requests).toEqual([]);
  let release!:()=>void;
  state.regionalDelay = new Promise(resolve => { release = resolve; });
  try {
    await input.press('Enter');
    await expect.poll(() => state.requests.length).toBe(3);
    await setLanguage(page, '한국어');
    await expect(input).toHaveValue('案内人');
    await expect(search.getByRole('button', { name:'Search', exact:true })).toBeEnabled();
  } finally { state.regionalDelay = null; release(); }
  for (const [label, tag, query, reply, other] of [
    ['', 'ko', '서쪽', '서쪽 신호', '동쪽 신호'],
    ['简体中文', 'zh-Hans', '向导', '西门信号', '东门信号'],
    ['繁體中文', 'zh-Hant', '西', '西門信號', '東門信號'],
    ['English', 'en', 'West', 'West gate signal', 'East gate signal'],
  ]) {
    const before = state.requests.length;
    if (label) await setLanguage(page, label);
    await expect(links).toHaveCount(0);
    await input.fill(query);
    expect(state.requests).toHaveLength(before);
    await input.press('Enter');
    await expect(links).toHaveCount(2);
    await expect(links.last().locator('> span[lang="' + tag + '"]')).toContainText(reply);
    await expect(search).not.toContainText(other);
    expect(state.requests).toHaveLength(before + (tag === 'en' ? 2 : 3));
  }
});

test('another tab changing or clearing the language clears old results before comparison', async ({ page, baseURL, context }) => {
  const state = await fixture(page, baseURL!, { main_0:[0] });
  await setLanguage(page, '한국어');
  await field(page).fill('서쪽');
  await field(page).press('Enter');
  const search = dialog(page);
  const edition = search.getByRole('combobox', { name:'Story language' });
  await expect(search.getByRole('link')).toHaveCount(2);
  const previous = state.requests.length;
  const other = await context.newPage();
  try {
    await other.route('**/*', route => route.fulfill({ contentType:'text/html', body:'<!doctype html>' }));
    await other.goto('/story?view=list');
    await other.evaluate(key => localStorage.setItem(key, 'jp'), STORY_LANGUAGE_KEY);
    await page.bringToFront();
    await expect(edition).toContainText('日本語');
    await expect(search.getByRole('link')).toHaveCount(0);
    await expect(search.getByRole('button', { name:/Compare line/ })).toHaveCount(0);
    expect(state.requests).toHaveLength(previous);
    await other.evaluate(key => localStorage.removeItem(key), STORY_LANGUAGE_KEY);
    await expect(edition).toContainText('English');
    await expect(field(page)).toHaveValue('서쪽');
    expect(state.requests).toHaveLength(previous);
  } finally { await other.close(); }
});

test('missing, misaligned and failed translations are distinct and only failed downloads need a retry', async ({ page, baseURL }) => {
  const state = await fixture(page, baseURL!, { main_0:[0], act21mini:[0] });
  const search = dialog(page);
  await setLanguage(page, '繁體中文');
  state.regionalStatus = 503;
  await field(page).fill('Welcome');
  await field(page).press('Enter');
  await expect(search).toContainText('Translation unavailable for 1 section. Searched in English.');
  await expect(search).toContainText('1 section failed to load.');
  const fallback = search.getByRole('link');
  await expect(fallback.locator('small')).toContainText('English');
  await expect(fallback.locator('> span[lang=en]')).toContainText('Welcome.');
  expect(state.requests.filter(url => url.endsWith('.txt'))).toHaveLength(1);
  state.translate = false;
  state.regionalStatus = 200;
  const before = state.requests.length;
  await search.getByRole('button', { name:'Retry failed sections' }).click();
  await expect(search).toContainText('1 translation did not match the reader. Searched in English.');
  await expect(search.getByRole('button', { name:'Retry failed sections' })).toHaveCount(0);
  await expect(fallback).toHaveCount(2);
  expect(state.requests.slice(before)).toHaveLength(3);
  expect(state.requests.slice(before).some(url => url.includes('act21mini'))).toBe(false);
  expect(await search.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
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
