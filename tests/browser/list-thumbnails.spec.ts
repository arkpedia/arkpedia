import { switchFromTerra } from './story-views';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readOnly } from './census-routes';

// Capture actual image requests without depending on the asset host or its cache.
async function trackImages(page: Page) {
  await readOnly(page);
  const requested = new Set<string>();
  await page.route('https://assets.arkpedia.net/**', route => {
    if (route.request().resourceType() !== 'image') return route.fallback();
    requested.add(route.request().url());
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>' });
  });
  return requested;
}

const loaded = (image: Locator) => expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth > 0)).toBe(true);

for (const maker of ['tier-list', 'chart-maker']) test(`${maker} loads nearby pool art and follows a jump to the last tile`, async ({ page }) => {
  const requested = await trackImages(page);
  await page.goto(`/polls/${maker}`);
  const pool = page.locator('[data-pool-list]');
  const tiles = pool.locator('[data-item]');
  await pool.scrollIntoViewIfNeeded();
  await loaded(tiles.first().locator('img'));
  const height = () => pool.evaluate(el => el.scrollHeight);
  const before = await height();
  expect(await tiles.count()).toBeGreaterThan(200);
  expect([...requested].filter(url => url.includes('-star-icons/')).length).toBeLessThan((await tiles.count()) / 2);
  const last = tiles.last();
  await expect(last).toHaveAccessibleName(/.+/);
  await last.scrollIntoViewIfNeeded();
  await loaded(last.locator('img'));
  expect(await height()).toBe(before);
  await tiles.first().scrollIntoViewIfNeeded();
  await loaded(tiles.first().locator('img'));
});

test('a direct story-list search skips the map and can switch back to it', async ({ page }) => {
  const requested = await trackImages(page);
  await page.goto('/story?view=list&category=record&q=Ling');
  await loaded(page.locator('.story-list-card img').first());
  expect([...requested].filter(url => url.includes('/story-map/'))).toEqual([]);
  await page.getByRole('button', { name: 'Story Map', exact: true }).press('Enter');
  await loaded(page.locator('[data-pin="ursus"] img'));
  await switchFromTerra(page, 'Diagram');
  await loaded(page.locator('.story-map-picture img').first());
});

test.describe('the first paint without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('the complete story map already fits its frame and has art', async ({ page }) => {
    await trackImages(page);
    await page.goto('/story?view=list');
    await loaded(page.locator('[data-pin="ursus"] img'));
    const fit = await page.locator('[data-terra]').evaluate(frame => {
      const board = frame.getBoundingClientRect();
      return [innerWidth - board.width, innerHeight - board.height];
    });
    expect(Math.min(...fit)).toBeGreaterThanOrEqual(0);
    expect(Math.min(...fit)).toBeLessThan(2);
  });
});

for (const [path, selector] of [
  ['/schedule?past=1', '.events-row-poster-wrap[data-waiting] img'],
  ['/story?view=list', '[data-pin="ursus"] img'],
  ['/polls/tier-list', '[data-pool-list] [data-waiting] img'],
  ['/polls/chart-maker', '[data-pool-list] [data-waiting] img'],
  ['/tools/trends', '[data-trends-plot] [data-fitting] img'],
]) test(`${path} keeps its static images if hydration stalls`, async ({ page }) => {
  await trackImages(page);
  await page.clock.install();
  // Inline startup runs, but the application never attaches its observers.
  await page.route('**/_next/static/**', route => route.request().resourceType() === 'script'
    ? route.fulfill({ contentType: 'application/javascript', body: '' }) : route.fallback());
  await page.goto(path);
  // Development Next hides the whole body until its own runtime starts.
  await page.evaluate(() => document.querySelector('style[data-next-hide-fouc]')?.remove());
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-defer-media', 'initial');
  const last = page.locator(selector).last();
  await expect(last).toHaveAttribute('src', /.+/);
  await page.clock.fastForward(5100);
  await expect(body).not.toHaveAttribute('data-defer-media');
  await expect(body).not.toHaveAttribute('data-opening-view');
  await last.scrollIntoViewIfNeeded();
  await loaded(last);
  await expect(last).toBeVisible();
});

test('a mapped story uses its own chapter cover in the list and dialog', async ({ page }) => {
  await trackImages(page);
  await page.goto('/story?view=list&category=side');
  const card = page.locator('.story-list-card[href="/story?chapter=1stact"]');
  await loaded(card.locator('img'));
  const src = await card.locator('img').getAttribute('src');
  expect(src).toContain('/story-map/');
  await card.press('Enter');
  await expect(page.locator('.story-chapter-art')).toHaveAttribute('src', src!);
});

test('a calendar link does not fetch the hidden upcoming list', async ({ page }) => {
  const requested = await trackImages(page);
  await page.goto('/schedule?view=calendar');
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
  const posters = await page.locator('#schedule-events .events-row-poster-wrap img')
    .evaluateAll(images => images.map(img => (img as HTMLImageElement).src));
  expect(posters.filter(src => requested.has(src))).toEqual([]);
});

test('the past schedule loads distant banners on approach and preserves row height', async ({ page }) => {
  const requested = await trackImages(page);
  await page.goto('/schedule?past=1');
  await expect(page.getByRole('button', { name: 'Past', pressed: true })).toBeVisible();
  const art = page.locator('#schedule-events .events-row-poster-wrap img');
  await loaded(art.first());
  const last = art.last();
  const src = await last.evaluate((img: HTMLImageElement) => img.src);
  expect(requested.has(src)).toBe(false);
  const box = page.locator('.events-row-poster-wrap').filter({ has: page.locator(`img[src="${src}"]`) }).first();
  const height = () => box.evaluate(el => el.getBoundingClientRect().height);
  const before = await height();
  await box.scrollIntoViewIfNeeded();
  await loaded(box.locator('img'));
  expect(await height()).toBe(before);
});

test('Trends fetches the fitted portraits once the build profiles arrive', async ({ page }) => {
  const requested = await trackImages(page);
  await page.goto('/tools/trends');
  const chart = page.locator('[data-trends-plot]');
  await loaded(chart.locator('img').first());
  await expect(page.getByRole('status').filter({ hasText: 'operators plotted' })).not.toContainText('Loading');
  const used = new Set(await chart.locator('img').evaluateAll(images => images.map(img => (img as HTMLImageElement).src)));
  expect(used.size).toBeGreaterThan(10);
  expect([...requested].filter(url => url.includes('-star-icons/') && !used.has(url))).toEqual([]);
});

test('a stalled build profile does not leave Trends without portraits', async ({ page }) => {
  await trackImages(page);
  await page.clock.install();
  const pending = page.waitForRequest('**/dps-roster.json*');
  await page.route('**/dps-roster.json*', () => { /* Hold the request open for this page. */ });
  await page.goto('/tools/trends');
  await pending;
  const chart = page.locator('[data-trends-plot]');
  await expect(chart.locator('[data-fitting] img').first()).toBeAttached();
  await page.clock.fastForward(2500);
  await loaded(chart.locator('img').first());
  await expect(chart.locator('[data-fitting]')).toHaveCount(0);
});
