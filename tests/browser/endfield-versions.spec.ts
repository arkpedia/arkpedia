import { test, expect, type Page, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import catalogue from '../../data/endfield-tier-list.json';
import { versionGuide, versionPath, versionUpdate, type Patch, type VersionVideo } from '../../endfield/lib/versions';
import type { SkinRecord } from '../../endfield/lib/skins';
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

test('home artwork opens its version guide and the guide artwork opens in place', async ({ page }) => {
  await page.route('**/api/home/broadcasts', route => route.fulfill({ status: 503 }));
  await page.goto('/endfield');
  const panel = page.locator('main .front-hero-row > section').first();
  const previous = panel.getByRole('button', { name: 'Previous version' });
  for (let i = 0; i <= catalogue.patches.length && !await panel.locator('a[href="/endfield/versions/1-7"]').count(); i++) {
    await expect(previous).toBeEnabled();
    await previous.click();
  }
  const guide = panel.locator('a[href="/endfield/versions/1-7"]');
  await expect(guide).toHaveAccessibleName(/Version 1\.7/);
  await guide.locator('img').click();
  await expect(page).toHaveURL(url => url.pathname === path('1.7'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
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
  const guide = readRecord<{ versions: Patch[]; previews?: Patch[]; videos?: VersionVideo[] }>('endfield-patches.json');
  const video = guide?.videos?.find(v => v.startsAt && !versionGuide(guide, v.version));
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

test('announced version slides open in place and the skin gallery links to the matching operator', async ({ page }) => {
  const guide = readRecord<{ versions: Patch[]; previews?: Patch[]; skins?: { version: string; name: string }[] }>('endfield-patches.json');
  const preview = guide?.previews?.find(row => versionGuide(guide, row.version) === row && row.announced?.operators?.length);
  test.skip(!preview, 'No detailed preview in this snapshot');
  if (!preview) return;
  await page.goto(path(preview.version));
  const first = page.locator('#operators-0');
  await expect(first).toContainText(preview.announced!.operators![0].title);
  const button = first.getByRole('button');
  if (await button.count()) await viewInPlace(page, button);
  const skin = guide?.skins?.find(item => item.version === preview.version);
  if (skin) {
    await page.getByRole('link', { name: skin.name }).click();
    await expect(page.locator('main article').first()).toContainText(skin.name);
    await page.goBack();
    await expect(first).toBeVisible();
  }
});

test('claim deadlines stay separate from the launch date and expire without a reload', async ({ page }) => {
  const guide = readRecord<{ versions: Patch[]; previews?: Patch[] }>('endfield-patches.json');
  const preview = guide?.previews?.find(row => versionGuide(guide, row.version) === row && row.registration && row.launchDate);
  test.skip(!preview, 'No detailed pre-registration announcement in this snapshot');
  if (!preview?.registration) return;
  const { registration } = preview;
  await page.clock.install({ time: Date.parse(registration.endsAt) - 60_000 });
  await page.goto(path(preview.version));
  await expect(page.locator('.page-header time')).toHaveAttribute('datetime', preview.launchDate!);
  await expect(page.locator('#registration time')).toHaveAttribute('datetime', registration.endsAt);
  const register = page.getByRole('link', { name: 'Pre-register', exact: true });
  await expect(register).toHaveAttribute('href', registration.url);
  if (registration.details) {
    await page.locator('#claim-details').click();
    await expect(page.getByRole('dialog')).toContainText(registration.details);
  }
  await page.clock.fastForward(120_000);
  await expect(register).toHaveCount(0);
  await expect(page.locator('#registration')).toContainText('Pre-registration closed');
  await expect(page.locator('#registration')).not.toContainText(registration.description);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#claim-details')).toHaveCount(0);
  if (!preview.start && preview.launchDate === registration.endsAt.slice(0, 10) && preview.rewards?.some(item => item.code && !item.endsAt)) {
    await expect(page.getByRole('button', { name: 'Copy code' }).first()).toBeVisible();
    await page.clock.fastForward(24 * 3600000);
    for (const reward of preview.rewards.filter(item => item.code && !item.endsAt)) {
      await expect(page.getByText(reward.code!, { exact: true })).toHaveCount(0);
    }
  }
});

test('the rewards popup retries and offers only copy and save for the full PNG', async ({ page }) => {
  const preview = readRecord<{ previews?: Patch[] }>('endfield-patches.json')?.previews?.find(row => row.rewards?.length);
  test.skip(!preview, 'No version rewards in this snapshot');
  if (!preview) return;
  const guide = path(preview.version);
  await page.route(/\/arkpedia-image-assets\//, route => route.abort());
  await page.addInitScript(() => {
    // Keep clipboard operations local to this page and fail the first PNG encode.
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      if (this.width < 1000 || sessionStorage.getItem('tried-png')) return encode.call(this, callback, ...args);
      sessionStorage.setItem('tried-png', '1');
      HTMLCanvasElement.prototype.toBlob = encode;
      callback(null);
    };
    let blocked = true;
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', { value: async () => {} });
    Object.defineProperty(navigator, 'clipboard', { value: {
      write: async ([item]: ClipboardItem[]) => {
        if (blocked) { blocked = false; throw new Error('Clipboard blocked'); }
        const png = await item.getType('image/png');
        document.body.dataset.pngSize = String(png.size);
      },
    } });
  });
  await page.goto(guide + '#gifts');
  const trigger = page.getByRole('button', { name: 'Share image', exact: true });
  await trigger.focus();
  const top = await page.evaluate(() => scrollY);
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog');
  const action = (name: string) => dialog.getByRole('button', { name, exact: true });
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(action('Save image')).toBeDisabled();
  await action('Try again').click();
  const image = dialog.locator('img');
  await image.evaluate(img => (img as HTMLImageElement).decode());
  await expect(image).toBeInViewport({ ratio: 1 });
  await expect(image).toHaveCSS('object-fit', 'scale-down');
  for (const name of ['Copy image', 'Save image']) await expect(action(name)).toBeInViewport({ ratio: 1 });
  await expect(action('Copy link')).toHaveCount(0);
  await expect(action('Share image')).toHaveCount(0);
  await action('Copy image').click();
  await expect(dialog).toContainText('Try Save image');
  await action('Copy image').click();
  await expect(dialog).toContainText('Image copied');
  await expect(page).toHaveURL(guide + '#rewards/image');
  const download = page.waitForEvent('download');
  await action('Save image').click();
  const png = await readFile(await (await download).path());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBeGreaterThan(1000);
  await expect(page.locator('body')).toHaveAttribute('data-png-size', String(png.length));
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(top);
  await page.goto(guide + '#rewards/image');
  await expect(dialog.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(guide + '#gifts');
});

test('the guide keeps grouped highlights and program items visible and opens their sources in place', async ({ page }) => {
  const guide = readRecord<{ previews?: Patch[] }>('endfield-patches.json');
  const preview = guide?.previews?.find(row => row.program?.length && row.highlights.some(item => item.group === 'events'));
  test.skip(!preview, 'No grouped preview in this snapshot');
  if (!preview) return;
  await page.goto(path(preview.version));
  await expect(page.locator('#events-0')).toBeVisible();
  await expect(page.locator('#program-0')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('#program-0').click();
  await expect(page.getByRole('dialog')).toContainText(preview.program![0].description);
  await page.keyboard.press('Escape');
  await expect(page.locator('#program-0')).toBeFocused();
});

test('outfit bundle details distinguish a separate accessory from the included shell', async ({ page }) => {
  const guide = readRecord<{ skins?: SkinRecord[] }>('endfield-patches.json');
  const skin = guide?.skins?.find(item => item.weaponShellGuideTitle && item.accessoryTitle);
  test.skip(!skin, 'No matching skin in this snapshot');
  if (!skin?.accessoryTitle) return;
  await page.goto('/endfield/skins');
  const accessory = page.getByRole('region', { name: 'Separate accessory' }).filter({ hasText: skin.accessoryTitle });
  await expect(accessory).toBeVisible();
  const button = page.getByRole('button', { name: 'How weapon shells work' }).first();
  await button.click();
  const explanation = page.getByRole('region', { name: 'How weapon shells work' });
  await expect(explanation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  if (await accessory.getByRole('button').count()) await viewInPlace(page, accessory.getByRole('button'));
});
