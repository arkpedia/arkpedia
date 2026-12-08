import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/*
 * An event page prints its event's and its banner's official name and key art in the reader's
 * LANGUAGE (lib/i18n/officialMaterial.ts), as the home page does (home-official-names.spec.ts,
 * which also covers the rules: the server moves no name, a rotating pool is never swapped).
 *
 * The event is one whose event and banner both have JP rows in the bundled table; what the page
 * must say is read from that table, so a corrected name there needs no edit here. The official
 * hosts' pictures come from a stub.
 */
const EVENT = '[Celebration] Critical Phase Transition';
const BANNER = '[Celebration] Sealed With Time';
interface Row { localName?: string; art?: { url: string } }
const table = JSON.parse(readFileSync('data/regional-schedules.json', 'utf8')) as { servers: Record<string, { events: Record<string, Row>; banners: Record<string, Row> }> };
const jp = { event: table.servers.jp.events[EVENT], banner: table.servers.jp.banners[BANNER] };
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

async function open(page: Page, lang: string) {
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
  });
  // Reduced motion: no entrance plays over the page (event-entrance.spec.ts).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(/yo-star\.com\/announce\/images\//, route => route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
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
  await open(page, 'ja');
  await expect(page.locator('h1')).toHaveText(jp.event.localName!);
  await expect(bannerTitle(page)).toHaveText(jp.banner.localName!);
  await expect(bannerTitle(page)).toHaveAttribute('lang', 'ja');
  await expect(bannerArt(page)).toHaveAttribute('src', jp.banner.art!.url);
  await expect(bannerArt(page)).toHaveAttribute('alt', jp.banner.localName!);
  await expect.poll(() => bannerArt(page).evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);
  // The name shown is not the record's key: the simulator link and the address keep the English name.
  await expect(page.locator('.event-banner-actions a')).toHaveAttribute('href', `/gacha-simulator?banner=${encodeURIComponent(BANNER)}`);
  expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(`/events/${EVENT}`);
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
