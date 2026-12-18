import { test, expect } from '@playwright/test';

test('rerun furniture shows dorm preview and collapsible furniture checklist', async ({ page }) => {
  const route = `/events/${encodeURIComponent("[Rerun] The Masses' Travels Rerun")}#furniture`;
  await page.goto(route);
  const panel = page.locator('#event-section-panel-furniture');
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toBeVisible();
  const stage = panel.locator('.event-dorm-stage-3d, .event-dorm-stage').first();
  await expect(stage).toBeVisible();
  const details = panel.locator('details.event-furniture-details').first();
  await expect(details).not.toHaveAttribute('open', '');
  await details.locator('summary').click();
  await expect(details).toHaveAttribute('open', '');
  await expect(panel.getByText('Storage Rack', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('#event-section-tab-furniture').click();
  await expect(page).toHaveURL(/#furniture$/);
  await page.reload();
  await expect(panel).toBeVisible();
});

test('the dorm room keeps its box when the browser refuses WebGL, so the page below never jumps', async ({ page }) => {
  // A browser that refuses WebGL (or one past its context limit, as headless Chromium on CI
  // sometimes is) once got nothing in the room's place: the page below moved ~490px under the
  // reader, and the reward tabs' strip test failed one run in ten.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (/webgl/.test(type) && this.classList.contains('event-dorm-3d-canvas')) {
        (window as unknown as { dormRefused: number }).dormRefused = ((window as unknown as { dormRefused?: number }).dormRefused ?? 0) + 1;
        return null;
      }
      return (getContext as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof getContext;
  });
  // Hold the scene until the flat preview has been measured, so the swap happens in view.
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/dorm-scenes/**/scene.json', async (route) => { await held; await route.fallback(); });
  await page.goto(`/events/${encodeURIComponent('[Side Story] People, A People')}`);
  const panel = page.locator('#event-section-panel-furniture');
  await panel.scrollIntoViewIfNeeded();
  const flat = panel.locator('.event-dorm-stage:not(.event-dorm-stage-3d)');
  await expect(flat).toBeVisible();
  // The furniture set's own height: what is above it (the banner's art, the news) settles
  // on its own schedule while the page loads.
  const set = panel.locator('article.event-furniture-set').first();
  const height = () => set.evaluate((el) => el.getBoundingClientRect().height);
  const before = await height();
  // Every frame of the swap, not only its end: the room's code loading drew nothing for a moment.
  await set.evaluate((el) => {
    const w = window as unknown as { dormMin: number };
    w.dormMin = el.getBoundingClientRect().height;
    new ResizeObserver(() => { w.dormMin = Math.min(w.dormMin, el.getBoundingClientRect().height); }).observe(el);
  });
  release();
  // The real scene file: it can take several seconds with other tests downloading too.
  await expect.poll(() => page.evaluate(() => (window as unknown as { dormRefused?: number }).dormRefused ?? 0), { timeout: 15_000 }).toBe(1);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(flat).toBeVisible();
  expect(Math.abs((await height()) - before), 'px the furniture set grew or shrank').toBeLessThanOrEqual(1);
  expect(before - await page.evaluate(() => (window as unknown as { dormMin: number }).dormMin), 'px the furniture set shrank on its way').toBeLessThanOrEqual(1);
  // And the room is not tried again, which would swap it in and out under the reader.
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as { dormRefused?: number }).dormRefused)).toBe(1);
});

test("Aphrissa's lab requests the full scene and keeps a room-sized still if unavailable", async ({ page }) => {
  const scene = '**/dorm-scenes/furni_set_aphrissaRoom/scene.json';
  await page.route(scene, route => route.fulfill({ status: 404 }));
  const requested = page.waitForRequest(scene);
  await page.goto(`/events/${encodeURIComponent('[Story Collection] Bolívar Diagnosed')}#furniture`);
  const panel = page.locator('#event-section-panel-furniture');
  await panel.scrollIntoViewIfNeeded();
  await requested;
  const still = panel.locator('.event-dorm-backdrop');
  await expect(still).toHaveAttribute('src', /furni_set_aphrissaRoom\/preview\.webp/);
  await expect(still).toHaveCSS('object-fit', 'contain');
  await expect.poll(() => still.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1000);
  await expect(panel.locator('.event-dorm-hotspot')).toHaveCount(0);
  await expect(panel.locator('.event-furniture-piece-row')).toHaveCount(21);
});
