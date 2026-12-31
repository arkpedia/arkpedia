import { expect, test, type Page } from '@playwright/test';

/*
 * The home page uses named tabs above a single uncropped banner poster. A switch may
 * change the poster's shape and the number of portrait rows, but the tabs keep their
 * positions. The selected banner's status and countdown belong to the caption.
 *
 * The bundled data/ is an old snapshot and the suite runs at the real clock, so whichever
 * banner is live today is not something to test against. The page is given its banners and
 * its request clock instead (in __NEXT_DATA__, as event-news.spec.ts gives its props), and
 * the browser's clock is fixed at that same instant: both clocks fixed, never one fixed and
 * one running.
 */

const NOW = Date.parse('2030-01-10T12:00:00Z');
const DAY = 86_400_000;

interface Banner {
  name: string; category: string; cn_date: null; global_date: string; global_window: { startAt: string; endAt: string };
  banner_image: string | null; six_stars: string[]; five_stars: string[]; pull_type: string; year: number; linked_event: null;
  start: string; end: string;
}

/** A Global banner open from `from` to `to` (exclusive), as the page's props carry one. */
function banner(name: string, from: number, to: number, art: string | null): Banner {
  const iso = (ms: number) => new Date(ms).toISOString();
  const day = (ms: number) => iso(ms).slice(0, 10).replace(/-/g, '/');
  return {
    name, category: 'standard_pool', cn_date: null, global_date: `${day(from)}–${day(to)}`, global_window: { startAt: iso(from), endAt: iso(to) },
    banner_image: art, six_stars: [], five_stars: [], pull_type: 'standard', year: 2030, linked_event: null, start: iso(from), end: iso(to),
  };
}

/** Live at NOW, opening in three days without art, and over (a tab left open past its end). */
const LIVE = 'Test Live Pool';
const NEXT = 'Test Next Pool';
const PAST = 'Test Past Pool';
const fixture = (art: string | null): Banner[] => [
  banner(LIVE, NOW - 2 * DAY, NOW + 5 * DAY, art),
  banner(NEXT, NOW + 3 * DAY, NOW + 17 * DAY, null),
  banner(PAST, NOW - 20 * DAY, NOW - DAY, art),
];

/** Opens the home page with these banners and this request clock, the browser's clock fixed at
 *  `clock`. Returns whether the page's props were found and given them (checked by the test,
 *  not in the handler, where a failure would leave the page unanswered and read as a timeout). */
async function openHome(page: Page, make: (real: Banner[]) => Banner[], clock = NOW, portraits?: Record<string, { src: string; className: string }>): Promise<boolean> {
  let given = false;
  // The banners given below are not what the server rendered, so a development server lays its
  // error overlay over the page, which takes the clicks; a production build has none.
  await page.addInitScript(() => {
    const hide = () => document.head?.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal { display: none !important; }' }));
    if (document.head) hide(); else document.addEventListener('DOMContentLoaded', hide, { once: true });
  });
  await page.route((url) => url.pathname === '/', async (route) => {
    const html = await (await route.fetch()).text();
    const body = html.replace(/(<script id="__NEXT_DATA__" type="application\/json"[^>]*>)([\s\S]*?)(<\/script>)/, (_, open: string, json: string, close: string) => {
      const data = JSON.parse(json);
      const props = data.props.pageProps;
      props.ongoingBanners = make(props.ongoingBanners ?? []);
      if (portraits) props.portraits = portraits;
      props.now = NOW;
      given = true;
      return open + JSON.stringify(data).replace(/</g, '\\u003c') + close;
    });
    // Its own headers, not the server's: the body is no longer the (compressed) one they describe.
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  await page.clock.setFixedTime(new Date(clock));
  // Keep this returning reader's choice valid at the fixture's future clock.
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
  await page.goto('/');
  return given;
}

/** Art the asset index publishes, from a real banner on today's page; null leaves every
 *  fixture banner without art, which the placeholder covers just the same. */
const realArt = (real: Banner[]) => real.find((b) => b.banner_image)?.banner_image ?? null;

const panel = (page: Page) => page.locator('.front-gacha-panel');
const poster = (page: Page) => panel(page).locator('.front-gacha-poster-wrap');
const choice = (page: Page, name: string) => panel(page).locator(`.front-gacha-tabs .tab[title^="${name}"]`);
/** A layout box: the size the page lays out, not the picture-card lift's transform of it. */
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const e = el as HTMLElement;
  return { width: e.offsetWidth, height: e.offsetHeight };
});
/** The panel as it will stay: its webfonts in (a late font moved its height 5px) and its
 *  countdown past the "--" it shows before mount. */
async function settled(page: Page) {
  await expect(panel(page).locator('.countdown-timer')).not.toHaveText('--');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
const sizes = async (page: Page) => {
  await settled(page);
  return { poster: await box(page, '.front-gacha-poster-wrap'), panel: await box(page, '.front-gacha-panel') };
};

test.describe('home page banners', () => {
  test.setTimeout(90_000);

  test('a live banner shows LIVE, one not open yet "Starts in", one that is over neither', async ({ page }) => {
    expect(await openHome(page, (real) => fixture(realArt(real))), 'the page carries its props in __NEXT_DATA__').toBe(true);
    await expect(choice(page, NEXT)).toBeVisible();

    const caption = panel(page).locator('.front-gacha-info');
    await expect(caption.locator('.front-gacha-name')).toHaveText(LIVE);
    await expect(caption.locator('.badge-live')).toHaveText('LIVE');
    await expect(panel(page).locator('.badge-live')).toHaveCount(1);
    await expect(poster(page).locator('.badge-live, .badge-upcoming')).toHaveCount(0);
    await expect(choice(page, LIVE)).toHaveAttribute('aria-label', `${LIVE}, live now`);
    await expect(choice(page, NEXT).locator('.front-gacha-soon')).toHaveText('in 3d');
    await expect(choice(page, NEXT)).toHaveAttribute('aria-label', `${NEXT}, starts in 3d 0h`);
    await expect(choice(page, PAST)).toHaveAttribute('aria-label', PAST);
    await choice(page, NEXT).click();
    await expect(caption.locator('.front-gacha-name')).toHaveText(NEXT);
    await expect(caption.locator('.countdown-timer')).toHaveText(/^Starts in: 3d/);
    await expect(panel(page).locator('.badge-live')).toHaveCount(0);
    await choice(page, PAST).click();
    await expect(caption.locator('.front-gacha-name')).toHaveText(PAST);
    await expect(caption.locator('.countdown-timer')).toHaveText('Ended');
    await expect(panel(page).locator('.badge-live')).toHaveCount(0);
  });

  test('a banner without art keeps its name in the selector and shows a poster placeholder', async ({ page }) => {
    expect(await openHome(page, (real) => fixture(realArt(real)))).toBe(true);
    const next = choice(page, NEXT);
    await expect(next).toContainText(NEXT);
    await expect(next.locator('img')).toHaveCount(0);
    await expect(next.locator('.art-placeholder')).toHaveText('No art');
    await next.click();
    await expect(poster(page).locator('.art-placeholder')).toHaveText('No art yet');
    await expect(poster(page).locator('img')).toHaveCount(0);
    // It fills the poster's box: the frame the art will have.
    const [frame, fill] = await Promise.all([box(page, '.front-gacha-poster-wrap'), box(page, '.front-gacha-poster-wrap .art-placeholder')]);
    expect(Math.abs(frame.width - fill.width), 'the placeholder spans the poster').toBeLessThanOrEqual(2);
    expect(Math.abs(frame.height - fill.height)).toBeLessThanOrEqual(2);
    // And it reads: the placeholder's words are not the panel's own colour on the same ground.
    const colours = await poster(page).locator('.art-placeholder').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
    expect(colours[0]).not.toBe(colours[1]);
  });

  test('a confirmed pair fills a missing poster without leaking into pending pools', async ({ page }) => {
    const pair = { ...banner(NEXT, NOW + DAY, NOW + 2 * DAY, null), six_stars: ['One', 'Two'] };
    const pending = { ...pair, name: 'Pending', globalLineupPending: true };
    const portraits = {
      One: { src: '/portraits/one.webp', className: 'Guard' },
      Two: { src: '/portraits/two.webp', className: 'Guard' },
    };
    expect(await openHome(page, () => [pending, pair], NOW, portraits)).toBe(true);
    await expect(poster(page).locator('img')).toHaveCount(0);
    await expect(choice(page, NEXT).locator('img')).toHaveCount(2);
    await choice(page, NEXT).click();
    await expect(poster(page).locator('img')).toHaveCount(2);
    await expect(poster(page)).toHaveAttribute('href', `/gacha-simulator?banner=${encodeURIComponent(NEXT)}`);
  });

  test('five banner previews share one row above the uncropped poster', async ({ page }) => {
    expect(await openHome(page, real => {
      const art = realArt(real);
      const current = (name: string) => banner(name, NOW - DAY, NOW + DAY, art);
      return [
        { ...current('Deterministic Chaos'), six_stars: ['Aphrissa'] },
        current('[jo] Joint Operation 22'), current('Standard Pool #181 (Global)'), current('Kernel #67 (Global)'),
        banner('Standard Pool #182 (Global)', NOW + DAY, NOW + 2 * DAY, null),
      ];
    })).toBe(true);
    await settled(page);
    const strip = panel(page).getByRole('tablist');
    const tabs = strip.getByRole('tab');
    await expect(tabs).toHaveCount(5);
    await expect(strip.locator('.badge-live, .badge-upcoming')).toHaveCount(0);
    const previews = tabs.locator('.front-gacha-preview');
    await expect(previews).toHaveCount(5);
    const tops = await previews.evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
    expect(Math.max(...tops) - Math.min(...tops), 'all five previews stay on one row').toBeLessThan(1);
    await expect(tabs.first().locator('.front-gacha-choice')).toHaveText('Aphrissa');
    await expect(tabs.first()).toHaveAccessibleName(/Aphrissa.*Deterministic Chaos.*live now/);
    await expect(tabs.last()).toHaveAccessibleName(/182.*starts in/);
    expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const image = poster(page).locator('img');
    if (await image.count()) {
      await expect(previews.locator('img')).toHaveCount(4);
      await expect(previews.first().locator('img')).toHaveAttribute('alt', 'Deterministic Chaos');
      await previews.first().scrollIntoViewIfNeeded();
      await expect.poll(() => previews.locator('img').evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      const aspect = await image.evaluate((img: HTMLImageElement) => ({
        natural: img.naturalWidth / img.naturalHeight, frame: img.parentElement!.clientWidth / img.parentElement!.clientHeight,
      }));
      expect(aspect.frame).toBeCloseTo(aspect.natural, 1);
    }
    await previews.last().click();
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('.front-gacha-name')).toHaveText('Standard Pool #182');
  });

  test('a pick keeps the selector anchored across different artwork and lineup heights', async ({ page }) => {
    const six = (count: number) => Array.from({ length: count }, (_, i) => `Test Operator ${i + 1}`);
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { reveals: string[] }).reveals = seen;
      addEventListener('animationstart', (event) => {
        if (event.animationName.startsWith('front-') && (event.target as Element).closest('.front-gacha-panel')) seen.push(event.animationName);
      }, true);
    });
    expect(await openHome(page, (real) => {
      const art = [...new Set(real.map((b) => b.banner_image).filter((image) => image !== null))];
      return [
        { ...banner('Short', NOW - 2 * DAY, NOW + 5 * DAY, art[0] ?? null), six_stars: six(2) },
        { ...banner('A Banner Name Long Enough To Take A Second Line In Any Of The Panel\'s Widths', NOW - 2 * DAY, NOW + 5 * DAY, art[1] ?? null), six_stars: six(12) },
        { ...banner('Limited', NOW - 2 * DAY, NOW + 5 * DAY, null), pull_type: 'limited', six_stars: six(3), rate_up_six_stars: ['Returning One', 'Returning Two'] },
        banner('Nobody Listed', NOW - 2 * DAY, NOW + 5 * DAY, null),
      ];
    })).toBe(true);
    await settled(page);
    const layout = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.front-gacha-tabs, .front-gacha-tabs .tab')]
      .map(el => [el.offsetTop, el.offsetLeft, el.offsetWidth, el.offsetHeight]));
    const before = await layout();
    const reveals = () => page.evaluate(() => (window as unknown as { reveals: string[] }).reveals);
    expect(await reveals(), 'the first banner is a phone\'s largest picture: nothing plays at load').toEqual([]);
    for (const i of [1, 2, 3, 0]) {
      await panel(page).locator('.front-gacha-tabs .tab').nth(i).click();
      await expect(panel(page).locator('.front-gacha-tabs .tab').nth(i)).toHaveAttribute('aria-selected', 'true');
      expect(await layout(), `banner ${i + 1} moved the selector`).toEqual(before);
    }
    // The operators are in the banner's own panel, under its name, and follow the pick.
    const tiles = panel(page).getByRole('group', { name: 'Featured Operators' }).locator('.front-featured-op');
    await expect(tiles).toHaveCount(2);
    await panel(page).locator('.front-gacha-tabs .tab').nth(1).click();
    await expect(tiles).toHaveCount(12);
    await expect.poll(reveals, 'the caption settles on the reader\'s pick').toContain('front-caption-in');
    const strip = panel(page).getByRole('tablist');
    await strip.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const top = () => strip.evaluate(el => el.getBoundingClientRect().top);
    const anchored = await top();
    await strip.getByRole('tab').nth(1).press('End');
    await expect(strip.getByRole('tab').last()).toBeFocused();
    await expect(tiles).toHaveCount(0);
    expect(Math.abs(await top() - anchored)).toBeLessThan(1);
  });

  test('up to six operators stand in one row of tall portraits, the 6★ ones first and wider', async ({ page }) => {
    const names = (star: number, count: number) => Array.from({ length: count }, (_, i) => `Test ${star} ${i + 1}`);
    const banners = () => [
      { ...banner('Standard', NOW - 2 * DAY, NOW + 5 * DAY, null), six_stars: names(6, 2), five_stars: names(5, 3) },
      { ...banner('Limited', NOW - 2 * DAY, NOW + 5 * DAY, null), six_stars: names(6, 1), five_stars: names(5, 2) },
    ];
    const boxes = (tier: number) => panel(page).locator(`.front-featured-op.tier-${tier}`).evaluateAll((els) => els.map((el) => {
      const { left, top, bottom, width, height } = el.getBoundingClientRect();
      return { left, top, bottom, width, height };
    }));
    await page.setViewportSize({ width: 1440, height: 1000 });
    expect(await openHome(page, banners)).toBe(true);
    for (const [pick, count] of [[0, 5], [1, 3]]) {
      await panel(page).locator('.front-gacha-tabs .tab').nth(pick).click();
      await expect(panel(page).locator('.front-featured-op')).toHaveCount(count);
      const [six, five] = [await boxes(6), await boxes(5)];
      for (const tile of [...six, ...five]) {
        expect(Math.abs(tile.bottom - six[0].bottom), 'one row with aligned names').toBeLessThan(1);
        expect(tile.height / tile.width, 'Joint Operation portrait proportions').toBeCloseTo(1.8, 1);
        expect(tile.height, 'a short lineup never enlarges its portraits').toBeLessThanOrEqual(200);
      }
      expect(six[0].left).toBeLessThan(five[0].left);
      expect(six[0].width).toBeGreaterThan(five[0].width * 1.2);
    }
    // A phone has no width for five: the 6★ ones take a row of their own, larger.
    await page.setViewportSize({ width: 390, height: 844 });
    await panel(page).locator('.front-gacha-tabs .tab').nth(0).click();
    await expect(panel(page).locator('.front-featured-op')).toHaveCount(5);
    const [six, five] = [await boxes(6), await boxes(5)];
    expect(Math.max(...six.map(b => b.bottom))).toBeLessThan(Math.min(...five.map(b => b.top)));
    expect(six[0].height).toBeGreaterThan(five[0].height * 1.3);
    const stacked = await sizes(page);
    await panel(page).locator('.front-gacha-tabs .tab').nth(1).click();
    await expect(panel(page).locator('.front-featured-op')).toHaveCount(3);
    expect((await sizes(page)).panel.height, 'short lineup releases unused room').toBeLessThan(stacked.panel.height - 100);
    for (const tile of [...await boxes(6), ...await boxes(5)]) {
      expect(tile.height / tile.width).toBeCloseTo(1.8, 1);
      expect(tile.height).toBeLessThanOrEqual(200);
    }
  });

  test('once every banner is over, and with no banners at all, no badge shows', async ({ page }) => {
    // The reader's clock a month on, on the same page: everything given has ended.
    expect(await openHome(page, (real) => fixture(realArt(real)), NOW + 30 * DAY)).toBe(true);
    await expect(choice(page, NEXT)).toBeVisible();
    await expect(panel(page).locator('.countdown-timer')).toHaveText('Ended');
    await expect(panel(page).locator('.badge-live, .badge-upcoming')).toHaveCount(0);

    await page.unrouteAll({ behavior: 'wait' });
    expect(await openHome(page, () => [])).toBe(true);
    await expect(panel(page).getByText('No banners to show right now.')).toBeVisible();
    await expect(panel(page).locator('.badge-live, .badge-upcoming, .art-placeholder')).toHaveCount(0);
  });
});
