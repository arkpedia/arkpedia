import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/*
 * The selected server supplies official artwork and regional titles.
 * On Global, the UI language still supplies localized names.
 *
 * The event is one whose event and banner both have JP rows in the bundled table; what the page
 * must say is read from that table, so a corrected name there needs no edit here. The official
 * hosts' pictures come from a stub.
 */
const EVENT = '[Celebration] Critical Phase Transition';
const BANNER = '[Celebration] Sealed With Time';
interface Row { timingSource?: string; lineup?: { source?: string } | null; localName?: string; art?: { url: string; path?: string } }
const table = JSON.parse(readFileSync('data/regional-schedules.json', 'utf8')) as { servers: Record<string, { events: Record<string, Row>; banners: Record<string, Row> }> };
const jp = { event: table.servers.jp.events[EVENT], banner: table.servers.jp.banners[BANNER] };
/** The page's own words in Japanese, from the language's pack (lib/i18n/starter/ja.json). */
const ja = JSON.parse(readFileSync('lib/i18n/starter/ja.json', 'utf8')) as Record<string, string>;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

const officialArt = /yo-star\.com\/announce\/images\/|\/regional-board-art\/jp\//;
async function open(page: Page, lang: string, server = 'en') {
  await page.addInitScript(value => localStorage.setItem('arkpedia-site-server', value), server);
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
  // Reduced motion: no entrance plays over the page (event-entrance.spec.ts).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(officialArt, route => route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
  await page.goto(`/events/${encodeURIComponent(EVENT)}?lang=${lang}`);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
}

const bannerTitle = (page: Page) => page.locator('.event-banner-card h3.entity-title-name');
const bannerArt = (page: Page) => page.locator('.event-detail-banner-art-img');

test('the bundled table still has this event\'s and its banner\'s JP name and art', () => {
  expect(jp.event?.localName, 'the event\'s JP name').toBeTruthy();
  expect(jp.banner?.localName, 'the banner\'s JP name').toBeTruthy();
  expect(jp.banner?.art?.url, 'the banner\'s JP art').toMatch(/yo-star\.com\/announce\/images\//);
});

test('in Japanese an event page reads its official name, its banner\'s, and JP\'s banner art', async ({ page }) => {
  await open(page, 'ja', 'jp');
  await expect(page.locator('h1')).toHaveText(jp.event.localName!);
  await expect(bannerTitle(page)).toHaveText(jp.banner.localName!);
  await expect(bannerTitle(page)).toHaveAttribute('lang', 'ja');
  const art = jp.banner.art!;
  if (art.path) expect(await bannerArt(page).getAttribute('src')).toContain(art.path);
  else await expect(bannerArt(page)).toHaveAttribute('src', art.url);
  await expect(bannerArt(page)).toHaveAttribute('alt', jp.banner.localName!);
  await expect.poll(() => bannerArt(page).evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);
  // The name shown is not the record's key: the simulator link and the address keep the English name.
  const actions = page.locator('.event-banner-actions');
  await expect(actions.locator('a[href^="/gacha-simulator?banner="]')).toHaveAttribute('href', `/gacha-simulator?banner=${encodeURIComponent(BANNER)}`);
  const notice = [jp.banner.timingSource, jp.banner.lineup?.source].find(url => url &&
    /^https:\/\/(?:www\.arknights\.jp\/news|ark-jp-static-online\.yo-star\.com\/announce)\//.test(url));
  const sources = actions.locator('a[href^="https://"]');
  if (notice) await expect(sources).toHaveAttribute('href', notice);
  else await expect(sources).toHaveCount(0);
  expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(`/events/${EVENT}`);
});

test('Japanese on Global keeps localized names alongside Global artwork', async ({ page }) => {
  await open(page, 'ja');
  await expect(page.locator('h1')).toHaveText(jp.event.localName!);
  await expect(bannerTitle(page)).toHaveText(jp.banner.localName!);
  await expect(bannerArt(page)).toBeVisible();
  await expect(bannerArt(page)).not.toHaveAttribute('src', officialArt);
});

test('the start-times card takes the official name, and its saved image is still drawn', async ({ page }) => {
  // The card's picture is drawn on a canvas, which takes only pictures their host lets other
  // sites read. The official hosts do not (the stub answers as they do, with no such header), so
  // the card keeps Global's art; with the official art it would be saved with none.
  // A picture asked for to be read (drawn on a canvas) goes out in "cors" mode; the page's own
  // <img> of the official art does not.
  const modes: Promise<string | undefined>[] = [];
  page.on('request', request => { if (officialArt.test(request.url())) modes.push(request.allHeaders().then(headers => headers['sec-fetch-mode'])); });
  await open(page, 'ja', 'jp');
  await page.getByRole('button', { name: ja['events:page.launchTime'], exact: true }).click();
  const dialog = page.locator('.event-start-dialog');
  await expect(dialog).toContainText(jp.event.localName!);
  await expect(dialog.locator('.event-start-picture img')).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByRole('button', { name: ja['schedule:start.save'], exact: true })).toBeEnabled();
  const asked = await Promise.all(modes);
  expect(asked.length, 'the page itself shows the official art').toBeGreaterThan(0);
  expect(asked.filter(mode => mode === 'cors'), 'the export asked to read no official-host picture').toEqual([]);
});

test('in English, and in a language with no server of its own, the page keeps Global\'s', async ({ page }) => {
  for (const lang of ['en', 'fr']) {
    await open(page, lang);
    await expect(page.locator('h1')).not.toHaveText(jp.event.localName!);
    await expect(page.locator('h1')).toContainText('Critical Phase Transition');
    await expect(bannerTitle(page)).toContainText('Sealed With Time');
    await expect(bannerTitle(page)).not.toHaveAttribute('lang', /./);
    if (await bannerArt(page).count()) await expect(bannerArt(page)).not.toHaveAttribute('src', /yo-star\.com/);
  }
});
