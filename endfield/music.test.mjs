import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, expect } from '@playwright/test';

/*
 * Since 2026-12-15 the Endfield site has no music player: one Sound Archive on www plays both games
 * (docs/features/endfield.md, Music). Its /music and /music/discover gather the lists its player
 * kept in this origin and send the reader on to www's Endfield music pages, with the lists in
 * #music-handover= (endfield/components/MusicHandoverPage.tsx, lib/music/musicHandover.ts).
 *
 * www is another origin, and the build may name production's: the tests answer every navigation
 * away from this site themselves, with a stub page, and read where the reader was sent from the
 * address. The expected origin is the page's own: the link in its <noscript>.
 */

const baseURL = process.env.ENDFIELD_URL || 'http://127.0.0.1:3396';
const origin = new URL(baseURL).origin;
const external = url => url.origin !== origin;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const FAVOURITES = 'arkpedia-favourites';

async function open(t, width = 1440) {
  const page = await browser.newPage({
    baseURL, viewport: { width, height: width < 600 ? 740 : 900 },
    reducedMotion: 'reduce', isMobile: width < 600, hasTouch: width < 600,
  });
  t.after(() => page.close());
  page.setDefaultTimeout(15000);
  const outside = [];
  // A document from elsewhere (the Sound Archive) gets a stub page; nothing else leaves the site.
  await page.route(external, route => {
    const request = route.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Sound Archive stub</title><p>stub</p>' });
    }
    // Every page asks www for its ads (pages/_app.tsx); unanswered, none is drawn.
    if (new URL(request.url()).pathname !== '/api/sponsor-campaigns') outside.push(request.url());
    return route.abort();
  });
  return { page, outside };
}

/** Where the page's own link leads without scripts: the Sound Archive's origin in this build. */
async function archiveOrigin(page, path) {
  const html = await (await page.request.get(path)).text();
  const href = html.match(/<noscript><a[^>]*href="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  assert.ok(href, `${path} has a <noscript> link`);
  const url = new URL(href);
  // The same page on www: Discover's link leads to Discover.
  assert.equal(url.pathname, '/endfield' + path);
  assert.equal(url.searchParams.get('game'), null);
  return url.origin;
}

async function sentTo(page, archive) {
  await page.waitForURL(url => url.origin === archive, { timeout: 15000 });
  return new URL(page.url());
}

function lists(url) {
  const encoded = new URLSearchParams(url.hash.slice(1)).get('music-handover');
  if (encoded === null) return null;
  return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
}

test('/music sends its lists on to the Endfield page of the Sound Archive, and keeps them here', async t => {
  const { page, outside } = await open(t);
  const archive = await archiveOrigin(page, '/music');
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('endfield:musicFavorites', JSON.stringify(['xSECHMvp-ec', 'vawy11O6gZU']));
    localStorage.setItem('endfield:arkpedia.music-playlists.v1', JSON.stringify([
      { id: 'arkpedia-favourites', name: 'Favourites', tracks: ['xSECHMvp-ec', 'vawy11O6gZU'] },
      { id: 'night', name: 'Night shift · 夜勤', tracks: ['MffJSOGFsLk'] },
    ]));
    // What the shared player saved here before the Endfield library had its own keys.
    localStorage.setItem('musicFavorites', JSON.stringify(['ZGtrGy93fPk']));
  });
  await page.goto('/music?view=tracks&q=nightmare');
  const url = await sentTo(page, archive);
  assert.equal(url.pathname, '/endfield/music');
  assert.equal(url.searchParams.get('view'), 'library');
  assert.equal(url.searchParams.get('q'), 'nightmare');
  assert.equal(url.searchParams.get('game'), null);
  const file = lists(url);
  assert.equal(file.kind, 'arkpedia-music-playlists');
  assert.equal(file.version, 1);
  const favourites = file.playlists.find(list => list.id === FAVOURITES);
  assert.deepEqual([...favourites.tracks].sort(), ['ZGtrGy93fPk', 'vawy11O6gZU', 'xSECHMvp-ec']);
  assert.deepEqual(file.playlists.filter(list => list.id !== FAVOURITES).map(list => [list.name, list.tracks]), [['Night shift · 夜勤', ['MffJSOGFsLk']]]);
  assert.deepEqual(outside, []);

  // Nothing deleted, nothing marked sent: the next visit sends the same lists.
  await page.goto('/404').catch(() => {});
  assert.equal(new URL(page.url()).origin, origin);
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('endfield:musicFavorites'))), ['xSECHMvp-ec', 'vawy11O6gZU']);
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(key => /handover|sent/i.test(key))), []);
  await page.goto('/music');
  const again = await sentTo(page, archive);
  assert.deepEqual(lists(again), file);
});

test('the legacy album link and Discover\'s search lead to the same place on www; with no lists, no fragment', async t => {
  const { page } = await open(t, 390);
  const archive = await archiveOrigin(page, '/music/discover');
  await page.goto('/music?album=endfield-thunder-s-legacy');
  let url = await sentTo(page, archive);
  assert.equal(url.pathname, '/endfield/music/discover');
  assert.equal(url.searchParams.get('facet'), 'album:endfield-thunder-s-legacy');
  assert.equal(url.searchParams.get('game'), null);
  assert.equal(url.hash, '');

  await page.goto(`${baseURL}/music/discover?q=yi&facet=artist%3ASiren`);
  url = await sentTo(page, archive);
  assert.equal(url.pathname, '/endfield/music/discover');
  assert.equal(url.searchParams.get('q'), 'yi');
  assert.equal(url.searchParams.get('facet'), 'artist:Siren');
  assert.equal(url.searchParams.get('game'), null);
  assert.equal(url.hash, '');
});

test('lists too large for an address stay: the page offers them as a file and links on', async t => {
  const { page } = await open(t);
  const archive = await archiveOrigin(page, '/music');
  await page.addInitScript(() => {
    const ids = Array.from({ length: 5000 }, (_, index) => `song${String(index).padStart(7, '0')}`);
    localStorage.setItem('endfield:arkpedia.music-playlists.v1', JSON.stringify(
      Array.from({ length: 5 }, (_, index) => ({ id: `big-${index}`, name: `Big ${index}`, tracks: ids })),
    ));
  });
  await page.goto('/music');
  const link = page.locator('[data-music-handover-link]');
  await expect(link).toBeVisible();
  await page.waitForTimeout(500);
  assert.equal(new URL(page.url()).origin, origin, 'not redirected');
  const href = new URL(await link.getAttribute('href'));
  assert.equal(href.origin, archive);
  assert.equal(href.hash, '');
  assert.equal(href.searchParams.get('game'), null);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download playlists', exact: true }).click();
  const file = JSON.parse(await (await (await download).createReadStream()).toArray().then(parts => Buffer.concat(parts).toString('utf8')));
  assert.equal(file.kind, 'arkpedia-music-playlists');
  assert.equal(file.playlists.filter(list => list.id.startsWith('big-')).length, 5);
});

// Two libraries that fit apart but not together (over 200 playlists) once threw out of the
// collection, and the page sent the reader on with no lists and no word.
test('libraries over the playlist limits together stay: one file each, and a link on', async t => {
  const { page } = await open(t);
  const archive = await archiveOrigin(page, '/music');
  await page.addInitScript(() => {
    const many = (tag, from) => JSON.stringify(Array.from({ length: 120 }, (_, index) => ({ id: `${tag}-${index}`, name: `${tag} ${index}`, tracks: [`msr:${from + index}`] })));
    localStorage.setItem('endfield:arkpedia.music-playlists.v1', many('own', 1000));
    localStorage.setItem('arkpedia.music-playlists.v1', many('shared', 2000));
  });
  await page.goto('/music');
  const link = page.locator('[data-music-handover-link]');
  await expect(link).toBeVisible();
  await page.waitForTimeout(500);
  assert.equal(new URL(page.url()).origin, origin, 'not redirected');
  assert.equal(new URL(await link.getAttribute('href')).origin, archive);
  const files = [];
  page.on('download', download => files.push(download));
  await page.getByRole('button', { name: 'Download playlists', exact: true }).click();
  await expect.poll(() => files.length).toBe(2);
  const read = async download => JSON.parse(await (await download.createReadStream()).toArray().then(parts => Buffer.concat(parts).toString('utf8')));
  const [own, shared] = await Promise.all(files.map(read));
  assert.equal(own.playlists.filter(list => list.id.startsWith('own-')).length, 120);
  assert.equal(shared.playlists.filter(list => list.id.startsWith('shared-')).length, 120);
  assert.deepEqual(files.map(download => download.suggestedFilename().replace(/\d{4}-\d{2}-\d{2}/, 'DAY')),
    ['arkpedia-endfield-playlists-DAY-1.json', 'arkpedia-endfield-playlists-DAY-2.json']);
});

// Every way into music here still lands on this site's own music pages, which hand over: the
// nav, the home page's Music panel and the search's albums.
test('the nav, the home Music panel and the search\'s albums lead into the hand-over', async t => {
  const { page } = await open(t);
  const archive = await archiveOrigin(page, '/music');
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Music', exact: true }).first().click();
  let url = await sentTo(page, archive);
  assert.equal(url.pathname, '/endfield/music');
  assert.equal(url.searchParams.get('game'), null);

  await page.goto(baseURL + '/');
  const tile = page.locator('.front-home-panel a[href^="/music/discover"]').first();
  const album = new URLSearchParams((await tile.getAttribute('href')).split('?')[1]).get('facet');
  assert.match(album, /^album:endfield-/);
  await tile.click();
  url = await sentTo(page, archive);
  assert.equal(url.pathname, '/endfield/music/discover');
  assert.equal(url.searchParams.get('facet'), album);
  assert.equal(url.searchParams.get('game'), null);

  await page.goto(baseURL + '/');
  await page.getByRole('button', { name: 'Search Endfield' }).click();
  const search = page.getByRole('combobox', { name: 'Search Endfield' });
  await search.fill("Thunder's Legacy");
  await expect(page.getByRole('option').first()).toContainText("Thunder's Legacy");
  await search.press('ArrowDown');
  await search.press('Enter');
  url = await sentTo(page, archive);
  assert.equal(url.pathname, '/endfield/music/discover');
  assert.equal(url.searchParams.get('facet'), 'album:endfield-thunder-s-legacy');
  assert.equal(url.searchParams.get('game'), null);
});

test('the site has no music player and publishes no music catalogue', async t => {
  const { page } = await open(t);
  await page.goto('/');
  await expect(page.locator('#main')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Player', exact: true })).toHaveCount(0);
  const catalogue = await page.request.get('/music-catalogue.json');
  assert.equal(catalogue.status(), 404);
});
