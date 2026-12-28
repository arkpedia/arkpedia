import { test, expect, type Page } from '@playwright/test';
import sites from '../../lib/story/terraSites.json';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra map art');
test.beforeEach(async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(mobile => {
    // Privacy-protected hardware estimates must not silently cap an explicit preset.
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 4 });
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', saveData: location.search.includes('save=1') } });
    localStorage.setItem('theme', mobile ? 'light' : 'dark');
  }, isMobile);
});

// Use actual browser coordinates, independently of the planner and the list
// of loaded tiles. A partial silhouette at any edge counts as visible.
async function checkCoverage(page: Page, regional: boolean, selected?: string) {
  const frame = page.getByRole('region', { name: 'Story map', exact: true });
  await expect(page.locator('[data-regional]')).toHaveAttribute('data-regional', String(regional));
  await frame.locator('[data-terra-motion=atlas]').evaluate(async el => {
    // Zoom controls interpolate the map transform to the planned camera.
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
  });
  const expected = await frame.evaluate((el, { sites, regional, selected }) => {
    const map = el.querySelector('[data-terra-motion=atlas]')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const k = map.width / 1200;
    return sites.filter(({ localOnly, key, bounds: [l, t, r, b] }) =>
      (!localOnly || regional || key === selected) && map.left + l * k < box.right && map.left + r * k > box.left &&
      map.top + t * k < box.bottom && map.top + b * k > box.top).map(s => s.key).sort();
  }, { sites, regional, selected });
  expect(expected.length).toBeGreaterThan(selected ? 0 : 8);
  const ready = page.locator('img:is([data-neighbor],[data-detail])[data-state=ready][data-level=full]');
  const running = page.locator('canvas[data-renderer=shared][data-motion=running]');
  await expect.poll(() => ready.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-neighbor') || n.getAttribute('data-detail')).sort())).toEqual(expected);
  await expect.poll(() => running.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-terra-motion')).sort())).toEqual(expected);
  expect(await ready.evaluateAll(nodes => nodes.every(n => n instanceof HTMLImageElement && n.naturalWidth === 1152))).toBe(true);
  expect(await running.evaluateAll(nodes => nodes.every(n => n instanceof HTMLCanvasElement &&
    n.width >= 2 * parseFloat(n.style.width) && n.height >= 2 * parseFloat(n.style.height)))).toBe(true);
  await expect(page.locator('img[data-level=medium]')).toHaveCount(0);
}

test('one Ultra click covers the world, regional zoom and focused stories, then returns to Auto', async ({ page }) => {
  test.setTimeout(60000);
  const menu = page.getByRole('button', { name: /map settings/ });
  const ultra = page.getByRole('button', { name: 'Ultra', exact: true });
  const full = page.getByRole('radio', { name: 'Full', exact: true });
  const all = page.getByRole('radio', { name: 'All', exact: true });
  await page.goto('/story');
  await menu.click();
  await expect(ultra).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('canvas[data-terra-motion]')).toHaveCount(0);
  await ultra.click();
  await expect(ultra).toHaveAttribute('aria-pressed', 'true');
  await expect(full).toBeChecked();
  await expect(all).toBeChecked();
  await page.keyboard.press('Escape');
  await checkCoverage(page, false);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await checkCoverage(page, true);
  await page.goto('/story?story=act29side');
  await expect(page.locator('[data-site=zwillingsturme]')).toBeVisible();
  await checkCoverage(page, false, 'zwillingsturme');
  // Animated cloth replaces the still image with an entire city tile.
  expect(await page.locator('canvas[data-renderer=shared]').evaluateAll(nodes =>
    nodes.every(n => getComputedStyle(n.parentElement!).opacity === '1'))).toBe(true);
  await menu.click();
  await expect(ultra).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio', { name: 'Off', exact: true }).check();
  await expect(page.locator('canvas[data-terra-motion]')).toHaveCount(0);
  await expect(full).toBeChecked();
  await all.check();
  await expect(ultra).toHaveAttribute('aria-pressed', 'true');
  await ultra.click();
  await expect(page.getByRole('radio', { name: 'Auto', exact: true, checked: true })).toHaveCount(2);
});

test('reduced motion and Data Saver take priority over saved Ultra', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:terra:quality', 'ultra');
    localStorage.setItem('arkpedia:terra:animation', 'ultra');
  });
  const menu = page.getByRole('button', { name: /map settings/ });
  const visual = page.locator('canvas[data-terra-motion], [data-terra-effect]');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  await menu.click();
  await expect(page.getByRole('radio', { name: 'All', exact: true })).toBeDisabled();
  await expect(page.locator('[data-level=full][data-state=ready]').first()).toBeAttached();
  await expect(visual).toHaveCount(0);
  await page.goto('/story?save=1');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await menu.click();
  await expect(page.getByRole('button', { name: 'Ultra', exact: true })).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Full', exact: true })).toBeDisabled();
  await expect(page.locator('[data-level=full]')).toHaveCount(0);
  await expect(visual).toHaveCount(0);
});

test('map settings keep focus through pointer clicks, keyboard changes and dismissal', async ({ page }) => {
  const opener = page.getByRole('button', { name: /map settings/ });
  const ultra = page.getByRole('button', { name: 'Ultra', exact: true });
  const quality = page.getByRole('radiogroup', { name: 'Map quality' });
  const motion = page.getByRole('radiogroup', { name: 'Map animations' });
  const low = quality.getByRole('radio', { name: 'Low' });
  const off = motion.getByRole('radio', { name: 'Off' });
  await page.goto('/story');
  await opener.click();
  // WebKit used to move focus to #page-content during mousedown on
  // the nested caption and unmount the controls before pointerup.
  await ultra.locator('small').click();
  await expect(ultra).toHaveAttribute('aria-pressed', 'true');
  await expect(ultra).toBeFocused();
  await off.click();
  await expect(off).toBeChecked();
  await expect(off).toBeFocused();
  await low.click();
  await expect(low).toBeChecked();
  await expect(low).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(quality.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await opener.press('Enter');
  await ultra.press('Space');
  await expect(ultra).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('region', { name: 'Story map', exact: true }).focus();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await opener.click();
  await expect(ultra).toBeVisible();
  await page.mouse.click(3, 200);
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
});
