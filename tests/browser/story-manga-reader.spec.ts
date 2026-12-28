import { expect, test, type Page } from '@playwright/test';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';

const rhine = 'manga-rhodes-island-s-records-of-originium-rhine-lab';
const series = '/story/read?manga=' + rhine;
const art = 'https://webusstatic.yo-star.com/**';
const rendition = { status:200, contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"/>' };
const button = (page:Page, name:string) => page.getByRole('button', { name, exact:true });
const sheet = (page:Page, number:number) => page.locator('[data-page="' + number + '"] img');

test('right-to-left pages, long strip, immediate chapter history and local progress', async ({ page }) => {
  const requests:string[] = [];
  await page.route(art, route => { requests.push(route.request().url()); return route.fulfill(rendition); });
  await page.goto(series + '&chapter=10&page=45');
  await expect(sheet(page, 45)).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0]).toMatch(/resize,w_(800|1200|1600|2048)\/format,webp$/);
  await page.keyboard.press('ArrowLeft');
  await expect(sheet(page, 46)).toBeVisible();
  await button(page, 'Next chapter').click();
  await expect(page).toHaveURL(/chapter=11&page=1$/);
  await expect(sheet(page, 1)).toBeVisible();
  await page.goBack();
  await expect(sheet(page, 46)).toBeVisible();
  await page.goForward();
  await expect(sheet(page, 1)).toBeVisible();
  await page.goBack();
  await expect(sheet(page, 46)).toBeVisible();
  await button(page, 'Strip').click();
  await page.getByRole('slider', { name:'Jump to page' }).fill('102');
  await expect(sheet(page, 102)).toBeInViewport();
  expect(await page.locator('[data-page] img').count()).toBeLessThanOrEqual(3);
  await button(page, 'Page').click();
  await page.goto(series);
  await expect(sheet(page, 102)).toBeVisible();
  await expect(page).toHaveURL(/chapter=10&page=102$/);
  await button(page, 'Mark as read').click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORY_PROGRESS_KEY)).toEqual({ [rhine]:[10] });
});

test('fullscreen chapter menu, clean page, page jumps and RTL spreads', async ({ page, isMobile, browserName }) => {
  await page.route(art, route => route.fulfill(rendition));
  await page.goto(series + '&chapter=1&page=1');
  await expect(sheet(page, 1)).toBeVisible();
  await button(page, 'Full screen').click();
  await expect(page.locator('.story-site-header')).toBeHidden();
  const chapter = page.getByRole('combobox', { name:'Chapter' });
  await chapter.click();
  const choices = page.getByRole('listbox', { name:'Chapter' });
  await expect(choices).toBeInViewport();
  // Native desktop WebKit handles Escape itself, exiting fullscreen
  // before the page receives a keydown. The picker keeps keyboard focus.
  const nativeEscape = browserName === 'webkit' && await page.evaluate(() => !!document.fullscreenElement);
  if (nativeEscape) {
    await page.keyboard.press('Escape');
    await expect(page.locator('.story-site-header')).toBeVisible();
    await expect(chapter).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(choices).toBeHidden();
  await expect(chapter).toBeFocused();
  if (nativeEscape) {
    await button(page, 'Full screen').click();
    await expect(page.locator('.story-site-header')).toBeHidden();
  }
  await button(page, 'Hide reader controls').click();
  await expect(chapter).toBeHidden();
  await expect(button(page, 'Exit full screen')).toBeVisible();
  await button(page, 'Show reader controls').click();
  await button(page, 'Exit full screen').click();
  await expect(page.locator('.story-site-header')).toBeVisible();
  await button(page, 'Next page').click();
  await expect(sheet(page, 2)).toBeVisible();
  if (!isMobile) {
    await button(page, 'Spread').click();
    await expect(sheet(page, 1)).toBeVisible();
    expect((await sheet(page, 1).boundingBox())!.x).toBeGreaterThan((await sheet(page, 2).boundingBox())!.x);
    await button(page, 'Next page').click();
    await expect(sheet(page, 3)).toBeVisible();
    await expect(sheet(page, 4)).toBeVisible();
    await page.getByRole('slider', { name:'Jump to page' }).fill('9');
    await expect(sheet(page, 9)).toBeVisible();
    await expect(page.locator('[data-page] img')).toHaveCount(1);
  }
});

test('publisher image retry, left-to-right keys, missing pages and imported progress', async ({ page }) => {
  await page.route(art, route => route.fulfill(rendition));
  await page.route(art, route => route.fulfill({ status:404 }), { times:1 });
  await page.goto('/story/read?manga=manga-operations-preparation-detachment-a1&chapter=1&page=1');
  const main = page.getByRole('main');
  await expect(main.getByRole('alert')).toContainText('could not load');
  await expect(main.getByRole('link', { name:/Original image/ })).toHaveAttribute('href', /\.(png|jpe?g)$/i);
  await button(page, 'Retry').click();
  await expect(sheet(page, 1)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(sheet(page, 2)).toBeVisible();
  await page.goto(series + '&chapter=1&page=99');
  await expect(main.getByRole('alert')).toContainText('unavailable');
  await expect(main.getByRole('link', { name:/Official comic/ })).toHaveAttribute('href', /^https:\/\/www\.arknights\.global\/comic\?/);
  await page.evaluate(([key, id]) => localStorage.setItem(key, JSON.stringify({ [id]:[1,2] })), [STORY_PROGRESS_KEY, rhine]);
  await page.goto(series);
  await expect(page).toHaveURL(/chapter=3&page=1$/);
});

test('chapter outage offers one publisher fallback and malformed links skip retries', async ({ page }) => {
  await page.route(art, route => route.fulfill(rendition));
  await page.route('**/story-reader/manga/' + rhine + '/2.json', route => route.fulfill({ status:503 }), { times:1 });
  await page.goto(series + '&chapter=2');
  const main = page.getByRole('main');
  await expect(main.getByRole('alert')).toContainText('Chapter details could not load');
  await expect(main.getByRole('link', { name:/Official reader/ })).toHaveCount(1);
  await button(page, 'Retry').click();
  await expect(sheet(page, 1)).toBeVisible();
  await page.goto('/story/read?manga=../invalid');
  await expect(main.getByRole('alert')).toContainText('unavailable');
  await expect(button(page, 'Retry')).toHaveCount(0);
});

test('long chapter names yield to the page and the turn controls stay reachable after rotation', async ({ page }) => {
  await page.route(art, route => route.fulfill(rendition));
  await page.goto('/story/read?manga=manga-rhodes-kitchen-tidbits&chapter=7&page=28');
  const image = sheet(page, 28);
  await expect(image).toBeVisible();
  for (const [width, height] of [[320,568],[390,844],[520,320],[568,320],[844,390],[1366,768]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => image.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const header = document.querySelector('.story-site-header')!.getBoundingClientRect().height;
      return rect.top >= header - 1 && (rect.width >= innerWidth - 2 || rect.height >= innerHeight - header - 2);
    }), { message: width + '×' + height }).toBe(true);
    for (const control of [button(page, 'Previous page'),button(page, 'Finish and continue'),
      page.getByRole('slider',{name:'Jump to page'}),page.getByRole('link',{name:/Official reader/})]) {
      await expect(control).toBeInViewport({ ratio: .97 });
    }
  }
  await button(page, 'Hide reader controls').click();
  await expect(button(page, 'Full screen')).toBeHidden();
  await expect(page.locator('.story-site-header')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('.story-site-header')).toBeVisible();
  await expect(button(page, 'Full screen')).toBeVisible();
  await button(page, 'Finish and continue').click();
  await expect(page).toHaveURL(/chapter=8&page=1$/);
});

test('strip keeps the current page through desktop and phone rotation', async ({ page }) => {
  await page.route(art, route => route.fulfill(rendition));
  await page.setViewportSize({width:1366,height:768});
  await page.goto(series + '&chapter=10&page=45');
  await button(page, 'Strip').click();
  await expect(sheet(page,45)).toBeInViewport();
  for (const [width,height] of [[390,844],[844,390],[320,568],[1366,768]]) {
    await page.setViewportSize({width,height});
    await expect(sheet(page,45)).toBeInViewport();
    await expect(page.getByRole('slider',{name:'Jump to page'})).toHaveValue('45');
  }
});
