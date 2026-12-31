import { test, expect, type Page } from '@playwright/test';

// A room can already be visible partway through a smooth jump. Clicking its moving
// toolbar then lets Playwright scroll the room back below the fold on mobile.
async function expectSectionLanded(page: Page, section: 'furniture' | 'rewards') {
  const panel = page.locator(`#event-section-panel-${section}`);
  await expect.poll(() => panel.evaluate(el => {
    const bar = document.querySelector('.event-detail-sticky-nav')!;
    return Math.abs(el.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 12);
  })).toBeLessThanOrEqual(1);
}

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

test('one animation preference freezes both full event previews, even on a later visit', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const banner = page.locator('#event-section-panel-banner');
  const furniture = page.locator('#event-section-panel-furniture');
  const option = { name: 'Chibi & furniture animations' };
  const top = banner.getByRole('checkbox', option);
  const room = furniture.getByRole('checkbox', option);
  const animatedAssets: string[] = [];
  page.on('request', request => {
    if (/\/dorm-scenes\/[^/]+\/scene\.json|\/models\/operator\//.test(request.url())) animatedAssets.push(request.url());
  });
  // Exercise the interactive flat fallback without depending on WebGL support.
  await page.route('**/dorm-scenes/**/scene.json', route => route.fulfill({ status: 404 }));
  await page.goto('/events/' + encodeURIComponent('[Story Collection] Bolívar Diagnosed'));
  await expect(top).toBeChecked();
  await expect(banner.locator('.event-banner-chibi-stage').first()).toBeVisible();
  await page.locator('#event-section-tab-furniture').click();
  await expect(furniture.locator('.event-dorm-toolbar button').first()).toBeVisible();
  await expect.poll(() => animatedAssets.some(url => url.includes('/scene.json'))).toBe(true);
  await room.focus();
  await page.keyboard.press('Space');
  await expect(room).toBeFocused();
  await expect(top).not.toBeChecked();
  await expect(banner.locator('.event-banner-chibi-stage').first()).toBeVisible();
  await expect(furniture.locator('.event-dorm-toolbar button').first()).toBeVisible();
  await expect(furniture.locator('.event-dorm-stage').first()).toHaveAttribute('data-event-paused', '');
  await expect(furniture.locator('.event-dorm-backdrop')).toHaveAttribute('src', /preview\.webp/);
  await furniture.locator('summary').first().click();
  await expect(furniture.locator('.event-furniture-piece-row').first()).toBeVisible();

  animatedAssets.length = 0;
  await page.reload();
  await expect(room).not.toBeChecked();
  await furniture.scrollIntoViewIfNeeded();
  await expect(furniture.locator('.event-dorm-backdrop')).toBeVisible();
  await expect(furniture.locator('.event-dorm-toolbar button').first()).toBeVisible();
  await expect(furniture.locator('.event-dorm-stage').first()).toHaveAttribute('data-event-paused', '');
  await page.goto('/events/' + encodeURIComponent('[Rerun] Ato Rerun'));
  await expect(top).not.toBeChecked();
  await expect(banner.getByRole('button', { name: 'Matsukiri: operator preview' })).toBeVisible();
  const lounge = banner.locator('.event-reward-pair .event-banner-chibi-stage');
  await lounge.scrollIntoViewIfNeeded();
  await expect(lounge).toBeVisible();
  await expect(lounge).toHaveAttribute('data-event-paused', '');
  await expect.poll(() => animatedAssets.some(url => url.includes('/models/operator/'))).toBe(true);

  await top.check();
  await lounge.scrollIntoViewIfNeeded();
  await expect(lounge).not.toHaveAttribute('data-event-paused');
  await page.goto('/events/' + encodeURIComponent('[Story Collection] Bolívar Diagnosed') + '#furniture');
  await expect(room).toBeChecked();
  await expect(furniture.locator('.event-dorm-toolbar button').first()).toBeVisible();
});

test('enabling from a saved Off keeps the Furniture checkbox below the sticky bar as chibis load', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:settings', JSON.stringify({ version: 3, values: { eventAnimations: false } }));
  });
  await page.goto('/events/' + encodeURIComponent('[Story Collection] Bolívar Diagnosed') + '#furniture');
  const toggle = page.locator('#event-section-panel-furniture').getByRole('checkbox', { name: 'Chibi & furniture animations' });
  await expect(toggle).not.toBeChecked();
  const y = () => toggle.evaluate(el => el.getBoundingClientRect().top);
  // This banner changes to the panoramic layout when its real image dimensions arrive.
  // Measure only the movement caused by enabling the chibis, after that initial layout.
  await expect(page.locator('.event-banner-body.is-panoramic')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expectSectionLanded(page, 'furniture');
  await toggle.evaluate(el => el.addEventListener('pointerdown', () => {
    el.dataset.beforeTap = String(el.getBoundingClientRect().top);
  }, { once: true }));
  if (isMobile) await toggle.tap();
  else await toggle.click();
  await expect(page.locator('.event-banner-chibi-slot').first()).toBeVisible();
  await expect(toggle).toBeChecked();
  const before = Number(await toggle.getAttribute('data-before-tap'));
  expect(Math.abs((await y()) - before)).toBeLessThanOrEqual(1);
});

test('banner and furniture pause independently behind sticky navigation and resume in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Exercise the animated fallback too, including browsers with no usable WebGL.
  await page.route('**/dorm-scenes/**/scene.json', route => route.fulfill({ status: 404 }));
  await page.route('**/*.skel', route => route.fulfill({ status: 404 }));
  await page.goto('/events/' + encodeURIComponent('[Side Story] People, A People'));
  const banner = page.locator('.event-banner-chibi-stage').first();
  const room = page.locator('.event-dorm-stage').first();
  const chibi = banner.locator('.event-dorm-chibi-fallback').first();
  await banner.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(chibi).toHaveCSS('animation-play-state', 'running');
  const original = await chibi.elementHandle();

  await page.locator('#event-section-tab-furniture').click();
  await expectSectionLanded(page, 'furniture');
  await expect(chibi).toHaveCSS('animation-play-state', 'paused');
  await expect(room).not.toHaveAttribute('data-event-paused');
  const show = page.locator('.event-dorm-toolbar button[aria-pressed]');
  if (await show.getAttribute('aria-pressed') === 'false') await show.click();
  const resident = room.locator('.event-dorm-chibi-fallback').first();
  await expect(resident).toHaveCSS('animation-play-state', 'running');

  await page.locator('#event-section-tab-rewards').click();
  await expectSectionLanded(page, 'rewards');
  await expect(resident).toHaveCSS('animation-play-state', 'paused');
  await expect(chibi).toHaveCSS('animation-play-state', 'paused');
  await page.locator('#event-section-tab-furniture').click();
  await expectSectionLanded(page, 'furniture');
  await expect(resident).toHaveCSS('animation-play-state', 'running');
  await banner.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await expect(chibi).toHaveCSS('animation-play-state', 'running');
  await expect(resident).toHaveCSS('animation-play-state', 'paused');
  expect(await chibi.evaluate((el, node) => el === node, original)).toBe(true);
});

test('system and site reduction pause event previews without erasing the reader’s choice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/events/' + encodeURIComponent('[Side Story – Carnival] Till the Lands Become an Orange') + '#banner');
  const top = page.locator('#event-section-panel-banner').getByRole('checkbox', { name: /Chibi & furniture animations/ });
  const lounge = page.locator('.event-banner-chibi-stage').first();
  await expect(top).toBeChecked();
  await lounge.scrollIntoViewIfNeeded();
  await expect(lounge).not.toHaveAttribute('data-event-paused');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('.settings-motion').getByText('Reduced', { exact: true }).click();
  await expect(top).toBeDisabled();
  await expect(top).not.toBeChecked();
  await expect(top).toHaveAccessibleName(/Paused by reduced motion/);
  await expect(lounge).toHaveAttribute('data-event-paused', '');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.settings-motion').getByText('System', { exact: true }).click();
  await expect(top).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(top).toBeEnabled();
  await expect(top).toBeChecked();
  await lounge.scrollIntoViewIfNeeded();
  await expect(lounge).not.toHaveAttribute('data-event-paused');
});
