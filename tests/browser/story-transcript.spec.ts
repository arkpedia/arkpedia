import { showFullScript } from './storyScriptFixture';
import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';

const reader = '/story/read?chapter=story_weedy_set_1&part=0';
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const stored = (page:Page, key:string) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const root = process.env.STORY_READER_FIXTURE_DIR;
    const row = /\/story-reader\/([\w-]+(?:\/\d+)?\.json)$/.exec(url.pathname);
    if (root && row) return route.fulfill({ path:join(root, row[1]), contentType:'application/json',
      headers:{ 'Access-Control-Allow-Origin':'*' } });
    if (request.resourceType() === 'media' || /\.(ogg|wav|mp3|mp4|webm)$|story-(bgm|sfx)/i.test(url.pathname)) return route.abort();
    if (url.pathname === '/api/cloud-account') return route.fulfill({ status:401, json:{ providers:[] } });
    if (root && !['127.0.0.1','localhost'].includes(url.hostname)) return route.abort();
    return route.continue();
  });
});

for (const theme of ['dark','light']) test('Closure and Blaze keep distinct URLs, saved passages and seek positions · ' + theme, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  const scene = page.locator('[data-reader-dialogue]');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await page.goto(reader + '#line-37');
  await expect(scene).toContainText('Blaze');
  await expect(scene.locator('[data-line="37"]')).toContainText('No! Nothing');
  await expect(seek).toHaveValue('39');
  await expect(seek).toHaveAttribute('max','232');
  await button(page, 'Bookmark this line').click();
  await page.keyboard.press('ArrowLeft');
  await expect(scene.locator('[data-line="231"]')).toContainText('knock her out');
  await expect(scene.getByRole('link', { name:'Closure' })).toHaveAttribute('href','/story/people?person=char_4228_closur');
  await expect(page).toHaveURL(/#line-231$/);
  await expect(seek).toHaveValue('38');
  await button(page, 'Bookmark this line').click();
  expect(await stored(page, STORY_FAVORITES_KEY)).toMatchObject([{line:231}, {line:37}]);
  expect((await stored(page, READER_BOOKMARKS_KEY))[0]).toEqual(['story_weedy_set_1',0,231]);
  await page.goto(reader);
  await expect(scene).toContainText('Closure');
  await expect(seek).toHaveValue('38');
  await button(page, 'Script').click();
  await showFullScript(page);
  const script = page.locator('[data-reader-transcript]');
  await expect(script.locator('#line-231')).toHaveAttribute('data-current','true');
  await expect(script.locator('#line-231 + #line-37')).toContainText('Blaze');
  await script.locator('#line-37 button').click();
  await expect(seek).toHaveValue('39');
  await button(page, 'Reader bookmarks').click();
  const dialog = page.getByRole('dialog', { name:'Reader bookmarks' });
  await expect(dialog.locator('a[href$="#bookmark-37"]')).toContainText('Blaze');
  await expect(dialog.locator('a[href$="#bookmark-37"]')).toContainText('Line 39');
  const restored = dialog.locator('a[href$="#bookmark-231"]');
  await expect(restored).toContainText('Line 38');
  await expect(restored).toContainText('Closure');
  await restored.click();
  await expect(page).toHaveURL(/#bookmark-231$/);
  await page.reload();
  await expect(script.locator('#line-231')).toHaveAttribute('data-current','true');
  expect((await stored(page, READER_BOOKMARKS_KEY))[0]).toEqual(['story_weedy_set_1',0,37]);
  await seek.fill('39');
  await expect(page).toHaveURL(/#line-37$/);
  await expect(script.locator('#line-37')).toHaveAttribute('data-current','true');
  await seek.fill('232');
  await expect(page).toHaveURL(/#line-230$/);
  await seek.fill('38');
  await expect(page).toHaveURL(/#line-231$/);
  expect(await stored(page, STORY_PROGRESS_KEY)).toBeNull();
});

test('delay and shake belong to Closure alone, then the original Blaze link stays valid', async ({ page }) => {
  await page.goto(reader + '#line-36');
  const scene = page.locator('[data-reader-dialogue]');
  await expect(scene).toContainText('Weedy');
  await page.keyboard.press('ArrowRight');
  await expect(scene).toContainText('Closure');
  await expect(scene).toHaveAttribute('data-story-dialogue-at','12.1');
  await expect(scene).toHaveCSS('animation-delay','12.1s');
  await page.keyboard.press('ArrowRight');
  await expect(scene).toContainText('Blaze');
  await expect(scene).not.toHaveAttribute('data-story-dialogue-at');
  await expect(page).toHaveURL(/#line-37$/);
  await page.evaluate(() => { location.hash = 'line-231'; });
  await expect(scene).toContainText('Closure');
  await expect(scene).not.toHaveAttribute('data-story-dialogue-at');
});

test('the glacier conversation continues through the last 21 lines before completion', async ({ page }) => {
  const base = '/story/read?chapter=act15mini&part=0';
  await page.goto(base + '#line-403');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await expect(seek).toHaveAttribute('max','425');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-reader-dialogue]')).toContainText('Magallan');
  await expect(page).toHaveURL(/#line-404$/);
  await button(page, 'Script').click();
  await showFullScript(page);
  const script = page.locator('[data-reader-transcript]');
  await expect(script.locator('[id^="line-"]')).toHaveCount(425);
  await script.locator('#line-412 button').click();
  await expect(script.locator('#line-412')).toHaveAttribute('data-current','true');
  await expect(script.locator('#line-412')).toContainText('Santalla');
  await seek.fill('425');
  await expect(page).toHaveURL(/#line-424$/);
  await expect(script.locator('#line-424')).toContainText("Let's go.");
  await page.reload();
  await expect(script.locator('#line-424')).toHaveAttribute('data-current','true');
  expect(await stored(page, STORY_PROGRESS_KEY)).toBeNull();
  await button(page, 'Mark as read').click();
  await expect(button(page, 'Mark unread')).toBeVisible();
});

test('a saved former ending continues without changing completed episodes', async ({ page }) => {
  const prior = { act15mini:[1,2,3,4,5,6], story_weedy_set_1:[0] };
  await page.addInitScript(({ progress, bookmarks, prior }) => {
    if (localStorage.getItem(progress)) return;
    localStorage.setItem(progress, JSON.stringify(prior));
    localStorage.setItem(bookmarks, JSON.stringify([['act15mini',0,403]]));
  }, { progress:STORY_PROGRESS_KEY, bookmarks:READER_BOOKMARKS_KEY, prior });
  await page.goto('/story/read?chapter=act15mini');
  await expect(page.locator('[data-reader-dialogue] [data-line="403"]')).toBeVisible();
  await button(page, 'Next line').click();
  await expect(page.locator('[data-reader-dialogue] [data-line="404"]')).toBeVisible();
  expect(await stored(page, STORY_PROGRESS_KEY)).toEqual(prior);
  await page.goto('/story?view=list&chapter=act15mini');
  const chapter = page.locator('[data-story-chapter="act15mini"]');
  await expect(chapter).toContainText('86% read');
  await expect(chapter).toContainText('~123 min');
  await expect(chapter).toContainText('Line 405');
  await expect(chapter.locator('.story-continue')).toHaveAttribute('href','/story/read?chapter=act15mini&part=0');
  await page.goto(reader + '#line-231');
  await expect(page.locator('[data-reader-dialogue]')).toContainText('Closure');
  await expect(button(page, 'Mark unread')).toBeVisible();
  expect(await stored(page, STORY_PROGRESS_KEY)).toEqual(prior);
});

test('the first Weedy and Closure exchange opens immediately before the restored reply', async ({ page }) => {
  await page.goto('/story/people?person=char_400_weedy');
  await expect(page.getByRole('heading', { name:'Weedy', exact:true })).toBeVisible();
  const toggle = button(page, 'Show connections, journey and bio');
  if (await toggle.isVisible()) await toggle.click();
  const contacts = page.getByRole('region', { name:'Connections', exact:true });
  await contacts.getByRole('button', { name:/16 exchanges with Closure/ }).click();
  const dialog = page.getByRole('dialog', { name:'Weedy × Closure' });
  const link = dialog.locator('a[href$="story_weedy_set_1&part=0#line-36"]');
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.locator('[data-reader-dialogue] [data-line="36"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#line-231$/);
  await expect(page.locator('[data-reader-dialogue]')).toContainText('Closure');
});
