import { expect, test, type Page } from '@playwright/test';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { TERRA_BOOKMARKS_KEY } from '../../lib/story/terraBookmarks';
import { READER_SETTINGS_KEY } from '../../lib/story/readerSettings';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { SETTINGS_KEY, parseSettings } from '../../lib/settings/siteSettings';
import { STORY_ROOT } from '../../lib/story/storyRelease';

const reader = '/story/read?chapter=main_0&part=0';
const mark = 'arkpedia:cloud-sync-v1';
const add = (page: Page) => page.getByRole('button', { name:'Bookmark this line', exact:true });
const remove = (page: Page) => page.getByRole('button', { name:'Remove bookmark', exact:true });
const read = (page: Page, key: string) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), key);
const focus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

function account() {
  return {
    signedIn: true, reads: 0, writes: 0, rejected: 0,
    remote: {
      user:{ id:'mock-reader' }, profile:{ username:'Reader#1234' }, syncReviewed:true, paused:false,
      personalSync:true, gameSync:false, historySync:false, linkedProviders:[], linkedAccounts:[],
      providers:[], archives:[], revision:0, data:{} as Record<string, unknown>,
    },
  };
}

// Isolate each browser's storage while sharing a synthetic account only.
// No provider requests, game imports or soundtrack downloads are required.
async function mock(page: Page, cloud: ReturnType<typeof account>, gate?: Promise<void>) {
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1',
    JSON.stringify({ version:1, analytics:false, externalMedia:false, externalMediaChosen:true, savedAt: Date.now() })));
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname === '/api/cloud-account') {
      const remote = cloud.remote;
      if (req.method() === 'GET') {
        cloud.reads++;
        await gate;
        if (!cloud.signedIn) return route.fulfill({ status:401, json:{ providers:[] } });
        return route.fulfill({ json:remote });
      }
      const body = req.postDataJSON();
      if (req.method() !== 'PUT' || !cloud.signedIn || remote.paused || !remote.personalSync ||
        body.owner !== remote.user.id || body.revision !== remote.revision || body.storyReader !== true) {
        cloud.rejected++;
        return route.fulfill({ status:409, json:{} });
      }
      cloud.writes++;
      remote.data = body.data;
      return route.fulfill({ json:{ revision:++remote.revision } });
    }
    if (req.resourceType() === 'media' || url.pathname.includes('/story-audio/')) return route.abort();
    if (url.href.startsWith(STORY_ROOT + 'story-reader/') && url.pathname.endsWith('.json')) return route.continue();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status:404, json:{} });
    if (req.method() === 'GET' && ['127.0.0.1', 'localhost'].includes(url.hostname)) return route.continue();
    return route.abort();
  });
}

test('two readers sync explicit bookmarks, a slow first restore and removal without replacing the saved position', async ({ page, browser, baseURL }) => {
  const cloud = account();
  await mock(page, cloud);
  await page.goto(reader + '#line-31');
  await expect(add(page)).toBeVisible();
  await expect.poll(async () => (await read(page, mark))?.userId).toBe(cloud.remote.user.id);
  await add(page).click();
  await expect.poll(() => cloud.remote.data[STORY_FAVORITES_KEY]).toMatchObject([{ id:'main_0', part:0, line:31 }]);
  const first = cloud.writes;
  expect(cloud.remote.data[READER_BOOKMARKS_KEY]).toEqual([['main_0', 0, 31]]);
  const other = await browser.newPage({ baseURL, serviceWorkers:'block' });
  try {
    let unlock!: () => void;
    await mock(other, cloud, new Promise<void>(ok => { unlock = ok; }));
    await other.goto(reader, { waitUntil:'domcontentloaded' });
    await expect(other.locator('[data-line="0"]')).toBeVisible();
    expect(await read(other, READER_BOOKMARKS_KEY)).toBeNull();
    unlock();
    await expect(other.locator('[data-line="31"]')).toBeVisible();
    await expect(remove(other)).toBeVisible();
    expect(cloud.writes).toBe(first);
    await remove(other).click();
    await expect.poll(() => cloud.writes).toBe(first + 1);
    await focus(page);
    await expect(add(page)).toBeVisible();
    expect(await read(page, STORY_FAVORITES_KEY) ?? []).toEqual([]);
    expect(await read(page, READER_BOOKMARKS_KEY)).toEqual([['main_0', 0, 31]]);
    expect(cloud.rejected).toBe(0);
  } finally { await other.close(); }
});

test('personal sync skips disabled sessions and a signed-out bookmark survives a return to sign-in', async ({ page }) => {
  const cloud = account();
  cloud.signedIn = false;
  await mock(page, cloud);
  await page.goto(reader);
  await add(page).click();
  for (const mode of ['signed out', 'paused', 'opted out'] as const) {
    if (mode !== 'signed out') {
      cloud.signedIn = true;
      cloud.remote.paused = mode === 'paused';
      cloud.remote.personalSync = mode !== 'opted out';
      await page.reload();
    }
    await expect(remove(page)).toBeVisible();
    await remove(page).click();
    await add(page).click();
    await focus(page);
    await page.waitForTimeout(650);
    expect(cloud.writes + cloud.rejected).toBe(0);
  }
  cloud.remote.personalSync = true;
  await page.reload();
  await expect.poll(() => cloud.remote.data[STORY_FAVORITES_KEY]).toMatchObject([{ id:'main_0', line:0 }]);
  expect(cloud.writes).toBe(1);
});

test('restoring personal data updates read progress, map pins and reader settings in the same tab', async ({ page }) => {
  const cloud = account();
  await mock(page, cloud);
  await page.goto(reader);
  await expect.poll(async () => (await read(page, mark))?.userId).toBe('mock-reader');
  cloud.remote.data = {
    [STORY_PROGRESS_KEY]: { main_0: [1] },
    [SETTINGS_KEY]: parseSettings({ version:3, values:{
      storyAudio:{ muted:true, music:true, effects:false, volume:{ music:.47, effects:.29 } },
    } }),
    [TERRA_BOOKMARKS_KEY]: { stories:['main_0'], places:['lungmen'] },
    [READER_SETTINGS_KEY]: { fontSize:22, mode:'script', mangaMode:'strip' },
  };
  cloud.remote.revision++;
  await focus(page);
  await expect.poll(() => read(page, READER_SETTINGS_KEY)).toEqual(cloud.remote.data[READER_SETTINGS_KEY]);
  for (const [key, value] of Object.entries(cloud.remote.data)) expect(await read(page, key)).toEqual(value);
  await expect(page.locator('[data-mode="script"]')).toBeVisible();
  await page.getByRole('button', { name:'Story audio', exact:true }).click();
  const music = page.getByRole('slider', { name:'Music volume' });
  await expect(music).toHaveValue('47');
  await expect(page.getByRole('slider', { name:'Sound effects volume' })).toHaveValue('29');
  await expect(page.getByRole('button', { name:'Resume audio' })).toBeVisible();
  await music.press('ArrowRight');
  await focus(page);
  await expect.poll(() => cloud.remote.data[SETTINGS_KEY]).toMatchObject({
    values:{ storyAudio:{ muted:true, music:true, effects:false, volume:{ music:.48, effects:.29 } } },
  });
  expect(cloud.rejected).toBe(0);
});

test('map bookmarks upload promptly and reflect a remote deletion on the same map', async ({ page }) => {
  const cloud = account();
  await mock(page, cloud);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story?story=act17side');
  await expect.poll(async () => (await read(page, mark))?.userId).toBe('mock-reader');
  await page.getByRole('button', { name:'Map markers', exact:true }).click();
  const markers = page.getByRole('region', { name:'Map markers' });
  await markers.getByRole('switch', { name:'Bookmarks' }).click();
  await markers.getByRole('button', { name:/Save story · Stultifera Navis/ }).click();
  await markers.getByRole('button', { name:/Save place · Eye of Iberia/ }).click();
  const place = markers.locator('[data-layer-jump="stultifera-navis"]');
  await expect(place).toBeVisible();
  await expect.poll(() => cloud.remote.data[TERRA_BOOKMARKS_KEY], { timeout:5000 })
    .toEqual({ stories:['act17side'], places:['stultifera-navis'] });
  cloud.remote.data = { ...cloud.remote.data, [TERRA_BOOKMARKS_KEY]:{ stories:['act17side'], places:[] } };
  cloud.remote.revision++;
  await focus(page);
  await expect.poll(() => read(page, TERRA_BOOKMARKS_KEY)).toEqual(cloud.remote.data[TERRA_BOOKMARKS_KEY]);
  // _app remounts the current page on account restore. Reopen the panel
  // and confirm only the deleted pin is gone, without a page reload.
  await expect(markers).toBeHidden();
  await page.getByRole('button', { name:'Map markers', exact:true }).click();
  await markers.getByRole('button', { name:'Show options · Bookmarks' }).click();
  await expect(place).toHaveCount(0);
  await expect(markers.locator('[data-layer-jump="act17side"]')).toBeVisible();
  expect(cloud.rejected).toBe(0);
});
