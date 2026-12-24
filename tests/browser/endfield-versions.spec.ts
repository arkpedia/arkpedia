import { test, expect, type Page, type Locator } from '@playwright/test';
import catalogue from '../../data/endfield-tier-list.json';
import { versionPath, versionUpdate, type Patch, type VersionVideo } from '../../endfield/lib/versions';
import { cleanNews } from '../../endfield/lib/news';
import { readRecord } from '../../endfield/lib/files';

const path = (version: string) => `/endfield${versionPath(version)}`;

async function viewInPlace(page: Page, button: Locator) {
  await button.scrollIntoViewIfNeeded();
  await button.focus();
  const url = page.url();
  const top = await page.evaluate(() => scrollY);
  await button.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page).toHaveURL(url);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(top);
}

test('art opens in place, while the version title and arrows open published updates', async ({ page }) => {
  await page.route('**/api/home/broadcasts', route => route.fulfill({ status: 503 }));
  await page.goto('/endfield');
  const panel = page.locator('main .front-hero-row > section').first();
  const previous = panel.getByRole('button', { name: 'Previous version' });
  for (let i = 0; i <= catalogue.patches.length && !await panel.locator('a[href="/endfield/versions/1-7"]').count(); i++) {
    await expect(previous).toBeEnabled();
    await previous.click();
  }
  await viewInPlace(page, panel.getByRole('button', { name: /View artwork for/ }));
  await panel.locator('a[href="/endfield/versions/1-7"]').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(catalogue.patches.find(p => p.version === '1.7')!.title);
  await viewInPlace(page, page.getByRole('button', { name: 'View version artwork' }));
  const video = readRecord<{ videos?: VersionVideo[] }>('endfield-patches.json')?.videos?.find(item => item.version === '1.7');
  const replay = page.locator('main a[href^="https://www.youtube.com/watch"]');
  if (video) await expect(replay).toHaveAttribute('href', `https://www.youtube.com/watch?v=${video.youtubeId}`);
  else await expect(replay).toHaveCount(0);
  await page.getByRole('link', { name: /^Previous version/ }).click();
  await expect(page).toHaveURL(url => url.pathname === path('1.6'));
  await page.getByRole('link', { name: /^Next version/ }).click();
  await expect(page).toHaveURL(url => url.pathname === path('1.7'));
  expect(await page.evaluate(() => {
    const heading = document.querySelector('h1')!.getBoundingClientRect();
    const trail = document.querySelector('.page-header .eyebrow')!.getBoundingClientRect();
    return heading.top >= trail.bottom && document.documentElement.scrollWidth <= innerWidth;
  })).toBe(true);
  expect((await page.request.get(path('unknown'))).status()).toBe(404);
});

test('a version links to that update’s calendar dialog and launch collections can expand', async ({ page }) => {
  test.skip(!readRecord('endfield-patches.json') || !readRecord('endfield-events.json'), 'Earlier snapshot');
  await page.goto(path('1.0'));
  await page.getByText('More operators', { exact: true }).click();
  await expect(page.locator('main details[open] a[href^="/endfield/operators/"]').last()).toBeVisible();
  await page.goto(path('1.7'));
  await expect(page.locator('main a[href="/endfield/operators/kay"]')).toBeVisible();
  await expect(page.locator('main a[href="/endfield/operators/rossi"]')).toHaveCount(0);
  await viewInPlace(page, page.getByRole('button', { name: /Bolete Prince/ }));
  const event = page.locator('main a[href^="/endfield/calendar?version=1.7&item="]').first();
  const name = (await event.locator('strong').innerText()).split(' · ')[0];
  await event.click();
  await expect(page.getByRole('dialog').first()).toContainText(name, { ignoreCase: true });
});

test('the preview counts down, keeps its player after the start, then yields to official notes', async ({ page }) => {
  const guide = readRecord<{ versions: Patch[]; videos?: VersionVideo[] }>('endfield-patches.json');
  const video = guide?.videos?.find(v => v.startsAt && !guide.versions.some(p => p.version === v.version));
  const patch = catalogue.patches.find(p => p.version === video?.version);
  test.skip(!video || !patch, 'No scheduled preview in this snapshot');
  if (!video || !patch) return;
  const news = readRecord<{ posts: unknown[] }>('endfield-news.json');
  test.skip(!!versionUpdate(patch.title, cleanNews(news?.posts ?? [])), 'The update has been announced');
  const start = Date.parse(video.startsAt!);
  const title = `[${patch.title.replaceAll("'", '’')}] Version Update Notes`;
  const url = 'https://endfield.gryphline.com/en-us/news/99999';
  let published = false;
  await page.route('**/api/endfield/news', route => route.fulfill({ json: { posts: [{
    title: published ? title : 'Preview announcement', id: '99999', category: 'notices', date: new Date(start).toISOString().slice(0, 10), url,
  }] } }));
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ body: '' }));
  await page.clock.install({ time: start - 60000 });
  await page.route('**/api/home/broadcasts', route => route.fulfill({ status: 503 }));
  expect((await page.request.get(path(video.version))).status()).toBe(404);
  await page.goto('/endfield');
  await expect(page.locator(`a[href="${path(video.version)}"]`)).toHaveCount(0);
  const play = page.locator('main .event-video-play');
  const timer = page.getByRole('timer');
  await expect(timer).toContainText('Starts in');
  const link = page.locator(`main a[href="https://www.youtube.com/watch?v=${video.youtubeId}"]:visible`);
  await expect(link).toBeVisible();
  await play.click();
  await expect(page.locator('main iframe')).toHaveCount(0);
  await page.getByRole('button', { name: 'Allow external media', exact: true }).click();
  const frame = page.locator('main iframe');
  await expect(frame).toHaveAttribute('src', new RegExp(`youtube-nocookie.com/embed/${video.youtubeId}`));
  await frame.evaluate(el => el.setAttribute('data-playing', 'yes'));
  await page.clock.fastForward(3 * 3600000);
  await expect(timer).toHaveCount(0);
  await expect(frame).toHaveAttribute('data-playing', 'yes');
  published = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator(`main .front-hero-row > section:first-child a[href="${url}"]`)).toContainText(title);
  await expect(frame).toHaveCount(0);
  await expect(link).toHaveCount(0);
});

test('the shared checker can announce and reschedule a later version before catalogue import', async ({ page }) => {
  const id = 'test1234567';
  const url = `https://www.youtube.com/watch?v=${id}`;
  const now = Date.now();
  let startsAt = new Date(now + 3600000).toISOString();
  await page.route('**/api/home/broadcasts', route => route.fulfill({ json: {
    degraded: true, checkedAt: new Date(now).toISOString(), broadcasts: [{
      source: 'endfield-global', game: 'endfield', region: 'global', title: 'Version 99.2 Preview Special Program',
      id: `youtube:${id}`, url, thumbnail: null, groupKey: 'endfield:global:version:99.2',
      status: 'upcoming', startsAt, verifiedAt: new Date(now).toISOString(),
    }],
  } }));
  await page.route('https://i.ytimg.com/vi/test1234567/**', route => route.abort());
  await page.goto('/endfield');
  const panel = page.locator('main .front-hero-row > section').first();
  await expect(panel.locator(`a[href="${url}"]`)).toBeVisible();
  await expect(panel.locator('time')).toHaveAttribute('datetime', startsAt);
  startsAt = new Date(now + 7200000).toISOString();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(panel.locator('time')).toHaveAttribute('datetime', startsAt);
  await expect(panel.locator('a[href^="/endfield/versions/"]')).toHaveCount(0);
});
