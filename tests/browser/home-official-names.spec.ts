import { expect, test, type Page } from '@playwright/test';

/*
 * An event's and a banner's official name and key art follow the reader's LANGUAGE on the home
 * page (lib/i18n/officialMaterial.ts): Japanese reads JP's, Korean reads KR's, every other
 * language Global's. The site's server is a different setting and moves neither.
 *
 * A rotating pool (Standard, Kernel, Joint Operation) keeps Global's name and art in every
 * language: each server draws up its own, and what the table calls its name is a tagline.
 *
 * The page is given its events, banners, regional table and request clock (in __NEXT_DATA__,
 * as home-banner-status.spec.ts gives its banners), and the official hosts' pictures come from
 * a stub, so the test checks the page and not today's calendar or the live boards.
 */
const NOW = Date.parse('2030-01-10T12:00:00Z');
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10).replace(/-/g, '/');

const EVENT = '[Rerun] Test Flame Rerun';
const BANNER = 'Test Flame Banner';
const POOL = 'Standard Pool #999 (Global)';
const JP_HOST = 'https://ark-jp-static-online.yo-star.com';
const KR_HOST = 'https://ark-kr-static-online-1300509597.yo-star.com';
const JP_EVENT_ART = `${JP_HOST}/announce/images/20300101/event.png`;
const JP_BANNER_ART = `${JP_HOST}/announce/images/20300101/banner.png`;
const JP_POOL_ART = `${JP_HOST}/announce/images/20300101/pool.png`;
const KR_BANNER_ART = `${KR_HOST}/announce/images/20300101/banner.jpg`;
const window = (rest: object) => ({ startAt: iso(NOW - 2 * DAY), endAt: iso(NOW + 5 * DAY), status: 'announced', ...rest });
const REGIONAL = {
  en: { events: { [EVENT]: window({ activityId: 'act99sre' }) },
    banners: { [BANNER]: window({ poolId: 'LINKAGE_EN_99_0_1' }), [POOL]: window({ poolId: 'DOUBLE_EN_99_0_2' }) } },
  jp: { events: { [EVENT]: window({ activityId: 'act99sre', localName: '試しの炎・復刻', art: { url: JP_EVENT_ART, sha1: 'a' } }) },
    banners: { [BANNER]: window({ poolId: 'LINKAGE_JP_99_0_1', localName: '試しのスカウト', art: { url: JP_BANNER_ART, sha1: 'b' } }),
      [POOL]: window({ poolId: 'DOUBLE_JP_99_0_2', localName: 'スカウト最初の10回以内に★5以上確定！', art: { url: JP_POOL_ART, sha1: 'c' } }) } },
  kr: { events: { [EVENT]: window({ activityId: 'act99sre', localName: '시험의 불꽃 (재개방)' }) },
    banners: { [BANNER]: window({ poolId: 'LINKAGE_KR_99_0_1', localName: '시험의 헤드헌팅', art: { url: KR_BANNER_ART, sha1: 'd' } }) } },
};
// A 1x1 PNG for every picture on the official hosts.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

interface Banner { name: string; banner_image: string | null }

async function openHome(page: Page, { lang, server }: { lang?: string; server?: 'jp' | 'kr' } = {}) {
  const seen = { given: false, eventArt: null as string | null, bannerArt: null as string | null };
  await page.addInitScript(() => {
    const hide = () => document.head?.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal { display: none !important; }' }));
    if (document.head) hide(); else document.addEventListener('DOMContentLoaded', hide, { once: true });
  });
  await page.addInitScript(([key, value]) => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
    if (value) localStorage.setItem(key, value);
  }, ['arkpedia-site-server', server ?? ''] as const);
  await page.route(/yo-star\.com\/announce\/images\//, route => route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
  await page.route(url => url.pathname === '/', async route => {
    const html = await (await route.fetch()).text();
    const body = html.replace(/(<script id="__NEXT_DATA__" type="application\/json"[^>]*>)([\s\S]*?)(<\/script>)/, (_, open: string, json: string, close: string) => {
      const data = JSON.parse(json);
      const props = data.props.pageProps;
      // Global's own art, from whatever today's page carries; null is covered by the placeholder.
      seen.eventArt = (props.ongoingEvents as { poster: string | null }[] | undefined)?.find(event => event.poster)?.poster ?? null;
      seen.bannerArt = (props.ongoingBanners as Banner[] | undefined)?.find(banner => banner.banner_image)?.banner_image ?? null;
      const [from, to] = [NOW - 2 * DAY, NOW + 5 * DAY];
      props.ongoingEvents = [{ name: EVENT, poster: seen.eventArt, year: 2030, dateRange: `${day(from)}–${day(to)}`, start: iso(from), end: iso(to), startAt: iso(from), endAt: iso(to) }];
      props.upcomingEvents = [];
      props.ongoingBanners = [BANNER, POOL].map(name => ({
        name, category: name === POOL ? 'standard_pool' : 'limited', cn_date: null, global_date: `${day(from)}–${day(to)}`, global_window: { startAt: iso(from), endAt: iso(to) },
        banner_image: seen.bannerArt, six_stars: [], five_stars: [], pull_type: 'standard', year: 2030, linked_event: null, start: iso(from), end: iso(to),
      }));
      props.now = NOW;
      const table = props.__contentTables['regional-schedules'];
      for (const [id, rows] of Object.entries(REGIONAL)) table.servers[id] = { ...table.servers[id], sources: table.servers[id]?.sources ?? {}, events: rows.events, banners: rows.banners };
      seen.given = true;
      return open + JSON.stringify(data).replace(/</g, '\\u003c') + close;
    });
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(lang ? `/?lang=${lang}` : '/');
  expect(seen.given, 'the home page\'s props were found and given the fixture').toBe(true);
  if (lang) await expect(page.locator('html')).toHaveAttribute('lang', lang);
  return seen;
}

const eventName = (page: Page) => page.locator('.front-events-panel .front-events-name, .front-events-name').first();
const eventLink = (page: Page) => page.locator('a.front-events-main').first();
const bannerName = (page: Page) => page.locator('.front-gacha-name');
const bannerPoster = (page: Page) => page.locator('.front-gacha-poster-wrap');
const thumbs = (page: Page) => page.locator('.front-gacha-tabs [role="tab"]');

test('in English the home page prints Global\'s names and art, on any server', async ({ page }) => {
  for (const server of [undefined, 'jp'] as const) {
    const seen = await openHome(page, { server });
    await expect(eventName(page)).toHaveText(EVENT);
    await expect(eventName(page)).not.toHaveAttribute('lang', /./);
    await expect(bannerName(page)).toHaveText(BANNER);
    if (seen.eventArt) await expect(eventLink(page).locator('img')).not.toHaveAttribute('src', /yo-star\.com/);
    if (seen.bannerArt) await expect(bannerPoster(page).locator('img')).not.toHaveAttribute('src', /yo-star\.com/);
    if (server) await expect(page.locator('html')).toHaveAttribute('data-site-server', server);
  }
});

test('in Japanese an event and its banner read their official names and JP\'s art, on Global\'s server too', async ({ page }) => {
  await openHome(page, { lang: 'ja' });
  // The language moved nothing about the server.
  await expect(page.locator('html')).not.toHaveAttribute('data-site-server', /./);
  await expect(eventName(page)).toHaveText('試しの炎・復刻');
  await expect(eventName(page)).toHaveAttribute('lang', 'ja');
  // The name shown is not the record's key: the link is still the English name's.
  await expect(eventLink(page)).toHaveAttribute('href', `/events/${encodeURIComponent(EVENT)}`);
  await expect(eventLink(page).locator('img')).toHaveAttribute('src', JP_EVENT_ART);
  await expect(eventLink(page).locator('img')).toHaveAttribute('alt', '試しの炎・復刻');
  await expect(bannerName(page)).toHaveText('試しのスカウト');
  await expect(bannerPoster(page)).toHaveAttribute('href', `/gacha-simulator?banner=${encodeURIComponent(BANNER)}`);
  await expect(bannerPoster(page).locator('img')).toHaveAttribute('src', JP_BANNER_ART);
  await expect(thumbs(page).first().locator('img')).toHaveAttribute('src', JP_BANNER_ART);
  await expect(thumbs(page).first().locator('img')).toHaveAttribute('alt', '試しのスカウト');
  // The pictures are drawn, not only named: nothing on the page refuses the official hosts.
  for (const picture of [eventLink(page).locator('img'), bannerPoster(page).locator('img')])
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);
  await expect(thumbs(page).first()).toHaveAttribute('title', /^試しのスカウト/);

  // The rotating pool: Global's name, and never JP's picture or its tagline.
  const pool = thumbs(page).nth(1);
  await expect(pool).toHaveAttribute('title', /^Standard Pool #999/);
  await pool.click();
  await expect(bannerName(page)).toHaveText('Standard Pool #999');
  await expect(bannerName(page)).not.toHaveAttribute('lang', /./);
  await expect(page.locator('.front-gacha-panel')).not.toContainText('スカウト最初の10回以内');
  expect(await page.locator('.front-gacha-panel img').evaluateAll(images => images.map(image => image.getAttribute('src')))).not.toContain(JP_POOL_ART);
});

test('Korean reads KR\'s, with Global\'s art where KR has none; a language with no server of its own reads Global\'s', async ({ page }) => {
  const seen = await openHome(page, { lang: 'ko' });
  await expect(eventName(page)).toHaveText('시험의 불꽃 (재개방)');
  // KR's board has no key art for the event: Global's poster stays.
  if (seen.eventArt) await expect(eventLink(page).locator('img')).not.toHaveAttribute('src', /yo-star\.com/);
  await expect(bannerName(page)).toHaveText('시험의 헤드헌팅');
  await expect(bannerPoster(page).locator('img')).toHaveAttribute('src', KR_BANNER_ART);
  await expect(thumbs(page).first().locator('img')).toHaveAttribute('src', KR_BANNER_ART);
  await expect(thumbs(page).first().locator('img')).toHaveAttribute('alt', '시험의 헤드헌팅');

  await openHome(page, { lang: 'fr' });
  await expect(eventName(page)).toHaveText(EVENT);
  await expect(bannerName(page)).toHaveText(BANNER);
});

/** The numbers of the event's countdown, whatever language its units are in. */
async function countdown(page: Page): Promise<string[]> {
  const timer = page.locator('.front-events-info .countdown-timer').first();
  await expect(timer).toHaveText(/\d/);
  return (await timer.textContent())!.match(/\d+/g)!;
}

test('a Japanese reader on the JP server and an English reader on it differ only in names and art', async ({ page }) => {
  await openHome(page, { lang: 'ja', server: 'jp' });
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
  await expect(eventName(page)).toHaveText('試しの炎・復刻');
  const japanese = await countdown(page);
  // A previewed language lasts for the tab (sessionStorage), so English is asked for by name.
  await openHome(page, { lang: 'en', server: 'jp' });
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
  await expect(eventName(page)).toHaveText(EVENT);
  // Both count to the same instant: the language changed no time.
  expect(await countdown(page)).toEqual(japanese);
});
