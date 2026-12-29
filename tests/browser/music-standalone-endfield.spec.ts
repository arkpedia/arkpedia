import { expect, test, type Page } from '@playwright/test';
import { stubMonsterSiren } from './monster-siren-stub';
import { stubYouTube, youtube } from './youtube-stub';

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });

const songs = [
  { title: 'Town', videoId: 'testTrack01', cid: '1' },
  { title: 'Bridge', videoId: 'testTrack02', cid: '2' },
  { title: 'Valley', videoId: 'testTrack03', game: 'endfield' },
  { title: 'Harbor', videoId: 'testTrack04', game: 'endfield' },
  { title: 'Hill', videoId: 'testTrack05', game: 'endfield', copyright: true },
];
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function mockLibrary(page: Page, theme: string) {
  await page.addInitScript(theme => {
    localStorage.setItem('theme', theme);
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: (url: string) => { sessionStorage.setItem('copied', url); },
    } });
  }, theme);
  await page.route(/\/music-catalogue\.json(?:\?|$)/, route => route.fulfill({ json: { songs } }));
  await page.route('**/api/music/stream-safe', route => route.fulfill({ json: { overrides: {} } }));
  await page.route(/music-audio\/|monster-siren\.|hycdn\.cn|youtube(?:-nocookie)?\.com|ytimg\.com|googlevideo\.com/, route => route.abort());
}

for (const theme of ['dark', 'light']) {
  test(`standalone dock plays Endfield with the same overlay after the web player closes (${theme})`, async ({ page, browser, baseURL }, info) => {
    test.setTimeout(100_000);
    const mobile = info.project.name === 'mobile';
    const legacy = theme === 'dark';
    const dock = await browser.newPage({ viewport: { width: mobile ? 320 : 410, height: 600 }, hasTouch: mobile });
    const source = await browser.newPage({ viewport: { width: 480, height: 112 } });
    try {
      for (const p of [page, dock, source]) await mockLibrary(p, theme);
      const msr = await stubMonsterSiren(source);
      await stubYouTube(source, 'allow', { mediaConsent: false, dataSaver: false });
      await source.addInitScript(() => {
        const append = document.head?.appendChild ?? Node.prototype.appendChild;
        Node.prototype.appendChild = function<T extends Node>(child: T): T {
          if (child instanceof HTMLScriptElement && child.src.includes('youtube.com/iframe_api')) {
            document.documentElement.dataset.videoHashLength = String(location.hash.length);
          }
          return append.call(this, child) as T;
        };
      });
      let dockUrl: string;
      let sourceUrl: string;
      if (legacy) {
        const response = await page.request.post('/api/music/standalone', { headers: { origin: baseURL! }, data: {
          action: 'start', settings: { tracks: songs.slice(0, 2).map(song => song.videoId),
            volume: 35, streamSafe: true, repeat: 'all', shuffle: false },
        } });
        expect(response.status()).toBe(200);
        const keys = await response.json();
        sourceUrl = baseURL + '/music-overlay?mode=standalone#' + keys.source;
        dockUrl = baseURL + '/music-dock#' + keys.dock;
      } else {
        await page.goto('/music?view=library');
        await button(page, 'More player actions').click();
        await button(page, 'Stream overlay').click();
        await button(page, 'Standalone').click();
        const dialog = page.getByRole('dialog', { name: 'Stream overlay' });
        await expect(dialog).not.toContainText('480 × 270');
        await expect(dialog).toContainText('2 of 7 songs');
        await dialog.getByRole('button', { name: 'All', exact: true }).click();
        await expect(dialog).toContainText('4 of 7 songs');
        if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({
          path: process.env.ARKPEDIA_QA_CAPTURE + '/mixed-' + info.project.name + '-setup.png', scale: 'css', animations: 'disabled',
        });
        await button(page, 'Create OBS links').click();
        const copied = () => page.evaluate(() => sessionStorage.getItem('copied')!);
        await button(page, 'Copy source URL').click();
        sourceUrl = await copied();
        await button(page, 'Copy dock URL').click();
        dockUrl = await copied();
      }
      await page.close();
      await source.goto(sourceUrl);
      await dock.goto(dockUrl);
      const status = dock.getByRole('status');
      const queue = dock.getByRole('region', { name: 'Queue' });
      const game = (name: string) => dock.getByRole('group', { name: 'Games' }).getByRole('button', { name, exact: true });
      const selected = (name: string) => expect(game(name)).toHaveAttribute('aria-pressed', 'true');
      const playingEndfield = async (id: string, title: string) => {
        await expect.poll(async () => (await youtube(source))?.videoId).toBe(id);
        await expect(source.locator('.music-hidden-frame iframe')).toHaveCount(1);
        await expect(source.locator('html')).toHaveAttribute('data-video-hash-length', '0');
        const frameBox = await source.locator('.music-hidden-frame iframe').boundingBox();
        expect(frameBox).not.toBeNull();
        expect(frameBox!.width).toBeLessThanOrEqual(1);
        expect(frameBox!.height).toBeLessThanOrEqual(1);
        expect(frameBox!.x).toBeLessThan(0);
        await expect(source.locator('[data-layout] b')).toHaveText(title);
        await expect(source.locator('[data-layout]')).toBeVisible();
        await expect(status).toHaveText('Playing');
      };
      await expect(button(dock, 'Play')).toBeEnabled();
      await selected(legacy ? 'Arknights' : 'All');
      expect(await youtube(source)).toBeNull();
      expect(new URL(source.url()).hash.length).toBe(0);
      await button(dock, 'Play').click();
      await expect(source.locator('[data-layout] b')).toHaveText('Town');
      expect(await youtube(source)).toBeNull();
      if (mobile) await game('Endfield').tap();
      else await game('Endfield').press('Enter');
      await selected('Endfield');
      await expect(queue.getByRole('button')).toHaveCount(2);
      await expect(queue).not.toContainText('Town');
      await expect(queue).not.toContainText('Hill');
      if (legacy) {
        await expect(status).toHaveText('Ready');
        await button(dock, 'Play').click();
      }
      await playingEndfield('testTrack03', 'Valley');
      await button(dock, 'Pause').click();
      await expect(status).toHaveText('Paused');
      await expect(source.locator('[data-layout]')).toHaveCount(0);
      await button(dock, 'Play').click();
      await playingEndfield('testTrack03', 'Valley');
      await button(dock, 'Next track').click();
      await playingEndfield('testTrack04', 'Harbor');
      await dock.reload();
      await selected('Endfield');
      await expect(dock.getByRole('checkbox', { name: 'Stream-safe' })).toBeChecked();
      await expect(queue.getByRole('button')).toHaveCount(2);
      await expect(queue.getByRole('button').first()).toBeInViewport();
      expect(await dock.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(dock.locator('iframe, audio, video')).toHaveCount(0);
      if (process.env.ARKPEDIA_QA_CAPTURE) await dock.screenshot({
        path: process.env.ARKPEDIA_QA_CAPTURE + '/direct-' + info.project.name + '-' + theme + '.png', scale: 'css',
      });
      await game('All').click();
      await expect(queue).toContainText('Town');
      await queue.getByRole('button', { name: /Town/ }).click();
      await expect(source.locator('[data-layout] b')).toHaveText('Town');
      await expect(source.locator('iframe')).toHaveCount(0);
      expect(msr.resolves.includes('1')).toBe(true);
      await game('Endfield').click();
      await playingEndfield('testTrack03', 'Valley');
      await source.reload();
      await expect(status).toHaveText('Ready');
      await selected('Endfield');
      await button(dock, 'Play').click();
      await playingEndfield('testTrack03', 'Valley');
      await game('Arknights').click();
      await expect(source.locator('iframe')).toHaveCount(0);
      await expect(source.locator('[data-layout] b')).toHaveText('Town');
    } finally { await dock.close(); await source.close(); }
  });
}

test('a custom list stays scoped until the user chooses the full library', async ({ page, browser, baseURL }, info) => {
  const mobile = info.project.name === 'mobile';
  const source = await browser.newPage({ viewport: { width: 480, height: 112 } });
  try {
    await page.setViewportSize({ width: mobile ? 320 : 410, height: 600 });
    for (const p of [page, source]) await mockLibrary(p, mobile ? 'light' : 'dark');
    await stubYouTube(source, 'allow', { mediaConsent: false, dataSaver: false });
    await stubMonsterSiren(source);
    const response = await page.request.post('/api/music/standalone', { headers: { origin: baseURL! }, data: {
      action: 'start', settings: { tracks: [songs[0].videoId], volume: 35, streamSafe: true, repeat: 'all', shuffle: false },
    } });
    expect(response.status()).toBe(200);
    const keys = await response.json();
    await source.goto(baseURL + '/music-overlay?mode=standalone#' + keys.source);
    await page.goto('/music-dock#' + keys.dock);
    await button(page, 'All').click();
    const queue = page.getByRole('region', { name: 'Queue' });
    await expect(queue).toContainText('Only Arknights songs');
    await expect(queue).toContainText('Town');
    await expect(queue).not.toContainText('Valley');
    const expand = button(page, 'Use music library');
    await expect(expand).toBeInViewport();
    await button(page, 'Endfield').click();
    await expect(queue).not.toContainText('Town');
    await expect(page.getByRole('status')).toContainText('No songs for this game');
    expect(await youtube(source)).toBeNull();
    if (process.env.ARKPEDIA_QA_CAPTURE) await page.screenshot({
      path: process.env.ARKPEDIA_QA_CAPTURE + '/expand-' + info.project.name + '.png', scale: 'css',
    });
    await expand.click();
    await expect(queue).toContainText('Valley');
    await expect(queue).not.toContainText('Town');
    await expect(button(page, 'Play')).toBeEnabled();
    await button(page, 'Play').click();
    await expect.poll(async () => (await youtube(source))?.videoId).toBe('testTrack03');
    await expect(source.locator('[data-layout] b')).toHaveText('Valley');
  } finally { await source.close(); }
});
