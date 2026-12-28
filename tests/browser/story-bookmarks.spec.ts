import { expect, test, type Page } from '@playwright/test';
import { READER_BOOKMARKS_KEY as key } from '../../lib/story/readerBookmarks';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';

const manga = 'manga-rhodes-island-s-records-of-originium-rhine-lab';
const chapter = '/story/read?chapter=main_0';
const line = (page: Page, index: number) => page.locator(`[data-line="${index}"]`);
const read = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]'), key);
const sync = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

async function account(page: Page, data: Record<string, unknown> = {}) {
  const state = {
    remote: {
      user: { id: 'reader-test', name: 'Reader' }, profile: { username: 'Reader#1234', friendTag: null, friendServer: null },
      linkedProviders: ['google'], linkedAccounts: [], providers: ['google'], syncReviewed: true, revision: Object.keys(data).length ? 5 : 0,
      archiveRevision: 0, gameSync: false, personalSync: true, historySync: false, archives: [], paused: false, data,
    },
    signedIn: true, writes: [] as Record<string, unknown>[], delay: 0, reads: 0,
  };
  await page.route('**/api/cloud-account', async route => {
    const request = route.request();
    if (!state.signedIn) return route.fulfill({ status: 401, json: { providers: ['google'] } });
    if (request.method() === 'GET') {
      state.reads++;
      if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
      return route.fulfill({ json: state.remote });
    }
    const payload = request.postDataJSON();
    if (request.method() !== 'PUT' || payload.owner !== state.remote.user.id || payload.revision !== state.remote.revision) {
      return route.fulfill({ status: 409, json: { error: 'Conflict' } });
    }
    state.writes.push(payload);
    state.remote.data = payload.data;
    state.remote.revision++;
    await route.fulfill({ json: state.remote });
  });
  return state;
}

test.beforeEach(async ({ page }) => {
  await page.route('https://webusstatic.yo-star.com/**', route => route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"/>' }));
  await page.route('https://raw.githubusercontent.com/**', route => route.abort());
});

for (const theme of ['dark', 'light']) test(`saved episode, later chapter and manga restore through personal saving (${theme})`, async ({ page }, info) => {
  const server = await account(page, { theme, [key]: [['main_0', 2, 12], [manga, 10, 45]] });
  server.delay = theme === 'light' ? 1550 : 650;
  await page.goto(chapter);
  await expect(page).toHaveURL(/part=2$/);
  await expect(line(page, 12)).toBeVisible();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY)).toBeNull();
  expect(server.writes).toHaveLength(0);
  server.delay = 0;
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 13)).toBeVisible();
  expect((await read(page))[0]).toEqual(['main_0', 2, 13]);
  await sync(page);
  await expect.poll(() => server.remote.data[key]).toEqual([['main_0', 2, 13], [manga, 10, 45]]);
  expect(server.writes.at(-1)).toMatchObject({ readerBookmarks: true });
  await page.goto('/story?view=list&chapter=main_0');
  const dialog = page.locator('.story-chapter-dialog');
  await expect(dialog.locator('.story-chapter-head')).toContainText('Line 14');
  await expect(dialog.locator('[data-next="true"]')).toContainText('Line 14');
  await expect(dialog.getByRole('link', { name: 'Continue reading' })).toHaveAttribute('href', chapter + '&part=2');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/reader-${theme}-${info.project.name}.png` });
  await dialog.getByRole('link', { name: 'Continue reading' }).press('Enter');
  await expect(line(page, 13)).toBeVisible();
  await page.goto('/story?view=list');
  const resume = page.getByRole('link', { name: /Continue reading .*Line 14/ });
  await expect(resume).toBeInViewport();
  await expect(page.locator('.story-list-card[href="/story?chapter=main_0"]')).toContainText('In progress');
  if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({ path: `${process.env.ARKPEDIA_QA_CAPTURE}/list-${theme}-${info.project.name}.png` });
  await resume.click();
  await expect(line(page, 13)).toBeVisible();
  await page.goto(chapter + '&part=0#line-8');
  await expect(line(page, 8)).toBeVisible();
  await page.goto(chapter + '&part=2');
  await expect(line(page, 13)).toBeVisible();
  // Simulate an empty device opening a series link with no chapter or page.
  await page.evaluate(key => {
    localStorage.removeItem(key);
    localStorage.removeItem('arkpedia:cloud-sync-v1');
  }, key);
  server.delay = theme === 'light' ? 1550 : 650;
  const writes = server.writes.length;
  await page.goto('/story/read?manga=' + manga);
  await expect(page.getByRole('slider', { name: 'Jump to page' })).toHaveValue('45');
  await expect(page).toHaveURL(/chapter=10&page=45$/);
  expect(server.writes).toHaveLength(writes);
  server.delay = 0;
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('slider', { name: 'Jump to page' })).toHaveValue('46');
  await sync(page);
  await expect.poll(() => server.remote.data[key]).toContainEqual([manga, 10, 46]);
});

test('legacy bookmarks migrate locally, disabled saving and sign-out keep the browser copy', async ({ page }) => {
  const server = await account(page);
  server.remote.personalSync = false;
  await page.addInitScript(manga => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    localStorage.setItem('arkpedia.story-reader-place.v1.main_0.2', '12');
    localStorage.setItem('arkpedia.manga-place.v1.' + manga, JSON.stringify({ chapter: 10, page: 45 }));
    localStorage.setItem('arkpedia.manga-latest.v1', manga);
    localStorage.setItem('arkpedia.story-reader-place.v1.bad.0', 'private text');
  }, manga);
  await page.goto(chapter);
  await expect(line(page, 12)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 13)).toBeVisible();
  await sync(page);
  await expect.poll(() => server.reads).toBeGreaterThan(1);
  expect(await read(page)).toEqual([['main_0', 2, 13], [manga, 10, 45]]);
  server.signedIn = false;
  await page.reload();
  await expect(line(page, 13)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 14)).toBeVisible();
  expect((await read(page))[0]).toEqual(['main_0', 2, 14]);
  expect(server.writes).toHaveLength(0);
});

test('an account conflict preserves both snapshots until the reader chooses', async ({ page }) => {
  const server = await account(page, { [key]: [['main_0', 2, 12]] });
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify([['main_0', 1, 9]]));
  }, key);
  await page.goto('/account');
  const useCloud = page.getByRole('button', { name: 'Use cloud data' });
  await expect(useCloud).toBeVisible();
  expect(await read(page)).toEqual([['main_0', 1, 9]]);
  expect(server.writes).toHaveLength(0);
  await useCloud.click();
  await expect.poll(() => read(page)).toEqual([['main_0', 2, 12]]);
  await page.goto(chapter);
  await expect(line(page, 12)).toBeVisible();
});

test('bookmark write failures leave reading usable and expose the local save warning', async ({ page }) => {
  const server = await account(page);
  server.signedIn = false;
  await page.addInitScript(key => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      setItem.call(this, name, value);
    };
  }, key);
  await page.goto(chapter + '&part=0');
  await expect(line(page, 0)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 1)).toBeVisible();
  await expect(page.getByText('This browser could not save your reading progress.')).toBeVisible();
  expect(await read(page)).toEqual([]);
  expect(server.writes).toHaveLength(0);
});

test('ordinary reading uploads the last line on the established automatic sync interval', async ({ page }) => {
  const server = await account(page);
  await page.clock.install();
  await page.goto(chapter + '#line-4');
  await expect(line(page, 4)).toBeVisible();
  await expect(page).toHaveURL(/part=0#line-4$/);
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 5)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(line(page, 6)).toBeVisible();
  expect(server.remote.data[key]).toBeUndefined();
  await page.clock.fastForward(16000);
  await expect.poll(() => server.remote.data[key]).toEqual([['main_0', 0, 6]]);
});
