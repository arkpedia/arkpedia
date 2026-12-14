import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, expect } from '@playwright/test';

const baseURL = process.env.ENDFIELD_URL || 'http://127.0.0.1:3396';
const origin = new URL(baseURL).origin;
const external = url => url.origin !== origin;
const live = process.env.ENDFIELD_LIVE_MUSIC === '1';
let browser;
before(async () => { browser = await chromium.launch(live ? { channel: 'chrome' } : {}); });
after(async () => { await browser?.close(); });

const album = '/music?album=endfield-thunder-s-legacy';
const first = 'Nightmare Without Veil';
const id = 'xSECHMvp-ec';

async function open(t, width = 1440) {
  const page = await browser.newPage({
    baseURL, viewport: { width, height: width < 600 ? 740 : 900 },
    reducedMotion: 'reduce', isMobile: width < 600, hasTouch: width < 600,
  });
  t.after(() => page.close());
  page.setDefaultTimeout(12000);
  return page;
}

test('Endfield playlists, favourites, legacy links and queue share the Arkpedia library without loading a provider', async t => {
  const page = await open(t);
  const outside = [];
  await page.route(external, route => { outside.push(route.request().url()); return route.abort(); });
  await page.addInitScript(() => {
    localStorage.setItem('musicFavorites', '["ASecondGame"]');
    localStorage.setItem('arkpedia.music-playlists.v1', '[]');
    localStorage.setItem('musicIncludeEndfield', 'false');
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, savedAt: Date.now(), externalMedia: true }));
  });
  await page.goto('/music?view=tracks&q=nightmare%20without%20veil');
  const rows = page.locator('.music-library-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-song-id', id);
  await page.getByRole('button', { name: 'Favourite: ' + first }).click();
  await page.getByRole('button', { name: 'Add to playlist: ' + first }).click();
  await page.locator('.music-song-playlist-create input').fill('Talos');
  await page.locator('.music-song-playlist-create button').click();
  await page.getByRole('button', { name: 'Close playlist picker' }).click();
  await page.getByRole('button', { name: 'Add to queue: ' + first }).click();
  await page.locator('#music-transport-queue').click();
  await expect(page.locator('.music-queue-row').first()).toContainText(first);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Talos' }).click();
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(first);
  await page.locator('.music-nav a[href*="scope=favorites"]').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(first);
  assert.deepEqual(await page.evaluate(() => [
    localStorage.getItem('musicFavorites'), localStorage.getItem('arkpedia.music-playlists.v1'),
    localStorage.getItem('musicIncludeEndfield'), JSON.parse(localStorage.getItem('endfield:musicFavorites')),
  ]), ['["ASecondGame"]', '[]', 'false', [id]]);
  await page.goto(album);
  await expect(page.locator('.music-discover-song-row')).toHaveCount(9);
  const song = page.locator('.music-discover-song-row .music-song-row-main').first();
  await song.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('YouTube');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.music-play-btn')).toBeEnabled();
  assert.deepEqual(outside, []);
});

test('blocked YouTube never leaves the player disabled and offers this recording directly', async t => {
  const page = await open(t, 360);
  await page.route(external, route => route.abort());
  await page.goto(album);
  await page.locator('.music-discover-song-row .music-song-row-main').first().click();
  await page.getByRole('button', { name: 'Allow external media' }).click();
  await expect(page.locator('.music-transport-notice a')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=' + id);
  await expect(page.locator('.music-play-btn')).toBeEnabled();
});

// Opt in to actual provider playback. The default suite never contacts YouTube.
test('live Endfield playback survives navigation, a repeat visit and queue changes', { skip: !live }, async t => {
  const page = await open(t);
  await page.goto(album);
  await page.locator('.music-discover-song-row .music-song-row-main').first().click();
  await page.getByRole('button', { name: 'Allow external media' }).click();
  const time = page.locator('.music-player-bottombar-seek input');
  await expect.poll(async () => Number(await time.inputValue()), { timeout: 18000 }).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Play next: Hour of Blossoms' }).click();
  await page.locator('.music-transport-song-link').click();
  await expect(page.locator('.music-now-playing-credits')).toContainText('VISION SOUND');
  await page.getByRole('link', { name: 'Arkpedia Endfield home' }).click();
  await expect(page.locator('.music-play-btn')).toHaveAttribute('aria-label', 'Pause');
  await page.locator('[data-music-minimize]').click();
  await expect(page.locator('[data-music-video] iframe')).toBeHidden();
  await page.locator('.music-collapse-toggle').click();
  await expect(page.locator('.music-play-btn')).toHaveAttribute('aria-label', 'Play');
  await page.reload();
  await page.locator('.music-collapse-toggle').click();
  await expect(page.locator('.music-transport-song-row')).toContainText(first);
  await page.locator('#music-transport-queue').click();
  await expect(page.locator('.music-queue-row').nth(1)).toContainText('Hour of Blossoms');
  await page.locator('.music-queue-close').click();
  await page.locator('.music-play-btn').click();
  await expect.poll(async () => Number(await time.inputValue()), { timeout: 18000 }).toBeGreaterThan(3);
  for (const [width, height] of [[1440, 900], [390, 844], [360, 640], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => page.locator('[data-music-video] iframe').evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.width >= 200 && r.height >= 200 && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
    })).toBe(true);
    await page.locator('#music-transport-queue').click();
    await page.locator('.music-queue-close').click();
  }
});
