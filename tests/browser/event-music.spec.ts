import { expect, test, type Page } from '@playwright/test';
import type { EventAlbum } from '../../lib/events/eventAlbums';
import { fixturePageProps } from './census-routes';
import { stubMonsterSiren } from './monster-siren-stub';
import { stubYouTube, youtube } from './youtube-stub';

const path = '/events/' + encodeURIComponent("[Side Story – Celebration] Vremya, v Put'!") + '#music';
const panel = (page: Page) => page.locator('#event-section-panel-music');
const audio = (page: Page) => page.locator('[data-page-audio]');
const row = (page: Page) => page.getByRole('group', { name: 'Event music', exact: true });
const ep = (page: Page) => panel(page).getByRole('button', { name: /Тысячу лет спустя/ });
const ost = (page: Page) => panel(page).getByRole('button', { name: /Choose a track from 时间啊/ });
const picker = (page: Page) => page.getByRole('dialog', { name: /时间啊/ });

// The browser pin includes track 953934 but predates its Тоска credit. Add
// only that published association on first load, reload and client navigation.
// The soundtrack, track catalogue and playback paths remain the site's own.
async function fixtureEventEp(page: Page) {
  const pathname = path.split('#')[0];
  const credit = ({ albums }: { albums: EventAlbum[] }) => {
    if (!albums.some(album => album.id === '1005')) albums.push({
      id: '1005', title: 'Тысячу лет спустя', operator: 'Тоска',
      cover: '/album-covers/Тысячу_лет_спустя_cover.webp', trackIds: ['msr:953934'],
    });
  };
  await fixturePageProps(page, pathname, credit);
  await page.route(url => url.pathname.startsWith('/_next/data/')
    && decodeURIComponent(url.pathname).endsWith(decodeURIComponent(pathname) + '.json'), async route => {
    // Production Next also sends a bodyless HEAD for background revalidation.
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const data = await response.json();
    credit(data.pageProps);
    await route.fulfill({ response, json: data });
  });
}

async function setup(page: Page, eventMusic: boolean, mediaConsent = true) {
  // Any media outside our silent local fixtures must fail closed.
  await page.route('**/*', route => route.request().resourceType() === 'media'
    || /\/api\/music-audio\/|\.(?:wav|ogg|mp3|m4a|mp4)(?:\?|$)/i.test(route.request().url())
    ? route.abort() : route.fallback());
  await stubYouTube(page, 'allow', { mediaConsent });
  const siren = await stubMonsterSiren(page);
  await fixtureEventEp(page);
  await page.addInitScript(({ eventMusic, mediaConsent }) => {
    localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 1, values: { eventMusic } }));
    if (!mediaConsent) localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, externalMedia: false, externalMediaChosen: true, analytics: false, savedAt: Date.now(),
    }));
  }, { eventMusic, mediaConsent });
  return siren;
}

async function expand(page: Page) {
  const button = page.getByRole('button', { name: 'Expand player', exact: true });
  if (await button.isVisible()) await button.click();
}

async function navigate(page: Page, url: string) {
  await page.evaluate(href => (window as unknown as {next: {router: {push: (url: string) => Promise<void>}}}).next.router.push(href), url);
}

test('event tracks use the page engine and the selected recording for favourites, playlists and queue', async ({page}) => {
  const siren = await setup(page, false);
  await page.goto(path);
  await expect(panel(page).getByRole('link', {name: /Open album 时间啊/})).toHaveAttribute('href', '/music/discover?facet=album%3A9369');
  await ost(page).click();
  await expect(picker(page).getByRole('button', {name: /Play 火与尘/})).toBeVisible();
  expect(siren.files).toHaveLength(0);
  await picker(page).getByRole('button', {name: /Play 火与尘/}).click();
  await expect(audio(page)).toHaveAttribute('data-page-audio', 'playing');
  expect(siren.resolves).toContain('461108');
  await ost(page).click();
  await expect(picker(page).getByRole('button', {name: /Pause 火与尘/})).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await expect(ost(page)).toBeFocused();
  await ep(page).click();
  await expect(audio(page)).toHaveAttribute('data-page-audio', 'playing');
  expect(siren.resolves).toContain('953934');
  await ep(page).click();
  await expect(audio(page)).toHaveAttribute('data-page-audio', 'paused');
  await expand(page);
  await row(page).getByRole('button', {name: 'Play event music'}).click();
  await expect(row(page)).toContainText('Event music · Playing');
  await expect(page.locator('.music-transport-song-title')).toHaveText('No song selected');
  await row(page).getByRole('button', {name: /Favourite:/}).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('musicFavorites')!))).toContain('msr:953934');
  await row(page).getByRole('button', {name: /to playlists/}).click();
  await page.getByRole('textbox', {name:'New playlist name'}).fill('Event tracks');
  await page.getByRole('button', {name:'Create new playlist'}).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.music-playlists.v1')!)[0].tracks)).toEqual(['msr:953934']);
  await page.keyboard.press('Escape');
  await row(page).getByRole('button', {name: /Add to queue/}).click();
  await expect(page.locator('.music-transport-notice')).toContainText('Тысячу лет спустя');
  await expect(audio(page)).toHaveAttribute('data-page-audio', 'playing');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia:settings')!).values.eventMusic)).toBe(false);
});

test('declining external media and game filters never start a recording', async ({page}) => {
  const siren = await setup(page, false, false);
  await page.goto(path);
  await ep(page).click();
  await page.getByRole('button', {name:'No thanks'}).click();
  await expect(audio(page)).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('musicGames','endfield'));
  await page.reload();
  await ep(page).click();
  await expect(panel(page)).toContainText('Hidden by music filters');
  await expect(audio(page)).toHaveCount(0);
  expect(siren.files).toHaveLength(0);
});

for (const enabled of [false, true]) {
  test(`explicit selection borrows audio and returns to the same personal song with event autoplay ${enabled}`, async ({page}) => {
    await setup(page, enabled);
    await page.goto('/music?view=library');
    await page.locator('.music-library-row .music-song-row-main').first().click();
    await expect.poll(async () => (await youtube(page))?.state).toBe(1);
    await page.getByRole('region',{name:'Player',exact:true}).getByRole('slider',{name:'Seek',exact:true}).press('PageUp');
    const before = (await youtube(page))!;
    await navigate(page,path);
    if (enabled) {
      await expect(audio(page)).toHaveAttribute('data-page-audio','playing');
      await expand(page);
      await page.locator('.music-player').getByRole('button',{name:'Play',exact:true}).click();
      await expect(audio(page)).toHaveAttribute('data-page-audio','paused');
    }
    await ost(page).click();
    await expect(picker(page)).toBeVisible();
    expect((await youtube(page))?.state).toBe(1);
    await picker(page).getByRole('button',{name:/Play 火与尘/}).click();
    await expect(audio(page)).toHaveAttribute('data-page-audio','playing');
    const interrupted = (await youtube(page))!;
    expect(interrupted.state).toBe(2);
    expect(interrupted.videoId).toBe(before.videoId);
    expect(interrupted.time).toBeGreaterThanOrEqual(before.time);
    await ep(page).click();
    await expect(ep(page)).toHaveAccessibleName(/Pause/);
    await navigate(page,'/schedule');
    await expect(audio(page)).toHaveCount(0);
    await expect.poll(async () => (await youtube(page))?.state).toBe(1);
    expect((await youtube(page))?.videoId).toBe(before.videoId);
    expect((await youtube(page))?.time).toBeGreaterThanOrEqual(interrupted.time);
  });
}

test('a refused attempt can be retried from the event row without starting a personal song', async ({page}) => {
  await setup(page, false);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let refused = false;
    HTMLMediaElement.prototype.play = function () {
      if (!refused && this.src.includes('953934')) {
        refused = true;
        return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
      }
      return play.call(this);
    };
  });
  await page.goto(path);
  await ep(page).click();
  await expect(audio(page)).toHaveAttribute('data-page-audio', 'blocked');
  await expand(page);
  await expect(row(page)).toContainText('Ready to play');
  await row(page).getByRole('button', {name:'Play event music'}).click();
  await expect(audio(page)).toHaveAttribute('data-page-audio', 'playing');
  await expect(page.locator('.music-transport-song-title')).toHaveText('No song selected');
});

test('Stream-safe and unavailable tracks cannot interrupt playback', async ({page}) => {
  const siren = await setup(page, false);
  await page.addInitScript(() => localStorage.setItem('musicExcludeCopyrighted','true'));
  await page.route('**/music-catalogue.json', route => route.fulfill({ json: { songs: [
    { cid: '953934', title: 'Filtered recording', copyright: true },
    { cid: '461108', title: 'Filtered track', copyright: true },
  ] } }));
  await page.goto(path);
  await ep(page).click();
  await expect(panel(page)).toContainText('Hidden by music filters');
  await ost(page).click();
  await expect(picker(page).getByRole('button', {name:'Filtered track'})).toBeDisabled();
  await expect(picker(page).getByRole('button', {name:'Track unavailable'}).first()).toBeDisabled();
  await expect(audio(page)).toHaveCount(0);
  expect(siren.files).toHaveLength(0);
});
