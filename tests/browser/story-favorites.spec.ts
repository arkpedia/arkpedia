import { expect, test, type Page } from '@playwright/test';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { READER_SETTINGS_KEY } from '../../lib/story/readerSettings';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';

const reader = '/story/read?chapter=main_0&part=0';
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const line = (page:Page, n:number) => page.locator('[data-line="' + n + '"]');
const read = (page:Page, key:string) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const dialog = (page:Page) => page.getByRole('dialog', { name:'Reader bookmarks' });
const list = (page:Page) => button(page, 'Reader bookmarks').click();
const add = (page:Page) => button(page, 'Bookmark this line').click();

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (route.request().resourceType() === 'media' || /\.(ogg|wav|m4a|mp3|aac|opus)$|story-(bgm|sfx)/i.test(url.pathname)) return route.abort();
    if (url.hostname === 'webusstatic.yo-star.com') return route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"/>' });
    if (url.pathname.includes('/story-reader/') && url.pathname.endsWith('.json') || route.request().resourceType() === 'image') return route.continue();
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return route.abort();
    if (url.pathname === '/api/cloud-account') return route.fulfill({ status:401, json:{ providers:[] } });
    return route.continue();
  });
});

for (const theme of ['dark', 'light']) test('favorite passages, replies and settings survive reload and reopen from Stories · ' + theme, async ({ page, isMobile, browserName }, info) => {
  await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
  const capture = async (name:string) => {
    if (!process.env.ARKPEDIA_QA_CAPTURE) return;
    if (name === 'scene') await expect.poll(() => page.locator('[data-slot]').evaluateAll(
      elements => elements.some(element => element instanceof HTMLImageElement && element.naturalWidth > 0),
    )).toBe(true);
    if (name === 'library') await expect(dialog(page).getByRole('link').first()).toContainText('Chapter 00');
    await page.screenshot({ animations:'disabled', path:process.env.ARKPEDIA_QA_CAPTURE + '/' + info.project.name + '-' + theme + '-' + name + '.png' });
  };
  await page.goto(reader + '#line-68');
  await expect(page.locator('[data-reader-choice="68"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.theme ?? 'dark')).toBe(theme);
  await page.keyboard.press('2');
  await expect(line(page, 74)).toBeVisible();
  await add(page);
  await expect(button(page, 'Remove bookmark')).toHaveAttribute('aria-pressed','true');
  expect(await read(page, STORY_PROGRESS_KEY)).toBeNull();
  await capture('scene');
  await button(page, 'Script').click();
  await button(page, 'Increase text size').click();
  await button(page, 'Next line').click();
  await expect(line(page, 75)).toBeInViewport();
  await add(page);
  await button(page, 'Next line').click();
  await capture('script');
  expect(await read(page, STORY_FAVORITES_KEY)).toMatchObject([{line:75, answers:{68:1}}, {line:74, answers:{68:1}}]);
  await page.reload();
  await expect(button(page, 'Script')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-reader-transcript] [data-line]')).toHaveCSS('font-size','20px');
  await page.locator('#line-68 button').click();
  await page.locator('[data-reader-choice="68"] [data-answer="2"]').click();
  await expect(line(page, 79)).toBeInViewport();
  await list(page);
  await expect(dialog(page).getByRole('link')).toHaveCount(2);
  await page.keyboard.press('ArrowRight');
  await dialog(page).hover();
  if (isMobile && browserName === 'webkit') await dialog(page).dispatchEvent('wheel', { deltaY:180 });
  else await page.mouse.wheel(0,180);
  await expect(line(page,79)).toBeInViewport();
  await expect(dialog(page)).toHaveCSS('opacity','1');
  await capture('dialog');
  await dialog(page).getByRole('link', {name:/do you really not remember/i}).click();
  await expect(line(page, 74)).toBeInViewport();
  await expect(page).toHaveURL(/#bookmark-74$/);
  expect((await read(page, READER_BOOKMARKS_KEY))[0]).toEqual(['main_0',0,79]);
  await page.reload();
  await expect(line(page,74)).toBeInViewport();
  await button(page,'Next line').click();
  await expect(page).toHaveURL(/#line-75$/);
  await button(page,'Mark as read').click();
  await page.goto('/story?view=list');
  await list(page);
  await capture('library');
  await dialog(page).getByRole('button', { name:/Remove bookmark for .*Line 76/ }).click();
  await expect(dialog(page).getByRole('link')).toHaveCount(1);
  await dialog(page).getByRole('link', {name:/Line 75/}).press('Enter');
  await expect(line(page,74)).toBeInViewport();
  await button(page,'Remove bookmark').click();
  expect(await read(page,STORY_FAVORITES_KEY)).toEqual([]);
  expect(await read(page,STORY_PROGRESS_KEY)).toEqual({ main_0:[0] });
  await list(page);
  await expect(dialog(page)).toContainText('Select the bookmark');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('multiple manga pages can be saved and revisited without changing read flags', async ({ page }, info) => {
  await page.goto('/story/read?manga=manga-rhodes-island-s-records-of-originium-rhine-lab&chapter=10&page=45');
  await button(page,'Bookmark this page').click();
  await button(page,'Next page').click();
  await button(page,'Bookmark this page').click();
  await list(page);
  await expect(dialog(page).getByRole('link')).toHaveCount(2);
  await dialog(page).getByRole('link', { name:/p\. 45/ }).click();
  await expect(page.getByRole('slider',{ name:'Jump to page' })).toHaveValue('45');
  await expect(button(page,'Remove bookmark')).toHaveAttribute('aria-pressed','true');
  if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({ path:process.env.ARKPEDIA_QA_CAPTURE + '/' + info.project.name + '-manga.png' });
  await button(page,'Strip').click();
  expect(await read(page,READER_SETTINGS_KEY)).toMatchObject({ mangaMode:'strip' });
  expect(await read(page,STORY_PROGRESS_KEY)).toBeNull();
  await page.reload();
  await expect(button(page,'Strip')).toHaveAttribute('aria-pressed','true');
});

test('narrow reader and disabled local storage leave reading functional', async ({ page }) => {
  await page.addInitScript(key => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Quota exceeded','QuotaExceededError');
      return set.call(this, name, value);
    };
  }, STORY_FAVORITES_KEY);
  await page.setViewportSize({width:320,height:568});
  await page.goto(reader);
  await add(page);
  await expect(page.getByText('This browser could not save your bookmarks.')).toBeVisible();
  await button(page,'Script').click();
  await button(page,'Next line').click();
  await expect(line(page,1)).toBeInViewport();
  await list(page);
  await expect(dialog(page)).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
