import { expect, test } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires the local Terra review');

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('only visible destinations join Tab order and both exits restore the starting landmark', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto('/story?place=lungmen');
  const map = page.getByRole('region', { name: 'Story map', exact: true });
  const landmark = map.locator('[data-landmark=lungmen]');
  const current = map.locator('[data-node][aria-current]');
  await expect(landmark).toHaveAttribute('tabindex', '0');
  await expect.poll(() => map.evaluate(surface => {
    const view = surface.getBoundingClientRect();
    return [...surface.querySelectorAll<HTMLElement>('button')].filter(button => {
      if (button.tabIndex < 0) return false;
      const b = button.getBoundingClientRect();
      return b.right <= view.left || b.left >= view.right || b.bottom <= view.top || b.top >= view.bottom;
    }).length;
  })).toBe(0);
  await expect(map.locator('[data-pin][tabindex="-1"]').first()).toBeAttached();
  for (const back of ['Escape', 'Back to Terra']) {
    await landmark.press('Enter');
    await expect(current).toBeFocused();
    await expect(current).toHaveAccessibleDescription(/arrow keys/);
    if (back === 'Escape') await page.keyboard.press(back);
    else await page.getByRole('button', { name: back }).click();
    await expect(landmark).toBeFocused();
  }
});

test('the map and zoom controls share keyboard zoom, fit and reset', async ({ page }) => {
  await page.goto('/story');
  const map = page.getByRole('region', { name: 'Story map', exact: true });
  const atlas = map.locator('[data-terra-motion=atlas]');
  const width = async () => (await atlas.boundingBox())!.width;
  await expect(map).toHaveAccessibleDescription(/0 to fit/);
  await expect(map.locator('[data-landmark]').first()).toBeAttached();
  const initial = await width();
  await map.press('=');
  await expect.poll(width).toBeGreaterThan(initial);
  const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
  await zoom.press('0');
  await expect.poll(width).toBeLessThanOrEqual(initial + .1);
  await zoom.press('Home');
  await expect.poll(width).toBeCloseTo(initial, 1);
  await zoom.press('=');
  await expect.poll(width).toBeGreaterThan(initial);
  await zoom.press('Escape');
  await expect.poll(width).toBeCloseTo(initial, 1);
});

test('portrait and short landscape leave route cards unobstructed by zoom and back controls', async ({ page }) => {
  await page.goto('/story?story=main_5');
  await expect(page.locator('[data-node][aria-current]')).toBeFocused();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390]]) {
    await page.setViewportSize({ width, height });
    const zoom = page.getByRole('group', { name: 'Zoom', exact: true });
    const map = page.getByRole('region', { name: 'Story map', exact: true });
    const picker = page.getByRole('combobox', { name: 'Storyline', exact: true });
    await expect.poll(async () => {
      const z = (await zoom.boundingBox())!;
      const p = (await picker.boundingBox())!;
      return z.y + z.height <= (await map.boundingBox())!.y && p.x + p.width <= z.x && z.x + z.width <= width;
    }, { message: 'controls above the map at ' + width }).toBe(true);
    const label = picker.locator('span').filter({ hasText: 'Chernobog' }).last();
    await expect.poll(() => label.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const size = width < 360 ? 40 : 44;
    for (const button of await zoom.locator('button').all()) {
      const box = (await button.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(size);
    }
  }
  await page.getByRole('link', { name: 'Open story' }).press('Escape');
  await expect(page.getByRole('region', { name: 'Story map', exact: true })).toBeFocused();
});

test('Iberia clears the phone toolbar and keyboard focus brings covered pins back into view', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story');
  const pin = page.locator('[data-pin=iberia]');
  const map = page.getByRole('region', { name: 'Story map', exact: true });
  const hit = () => pin.evaluate(el => {
    const box = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  });
  await expect(pin).toHaveAttribute('tabindex', '0');
  await expect.poll(hit).toBe(true);
  if (isMobile) await pin.tap();
  else await pin.click();
  await expect(page.locator('[data-node][aria-current]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pin).toBeFocused();
  const from = await pin.boundingBox();
  const picker = await page.getByRole('combobox', { name: 'Storyline', exact: true }).boundingBox();
  await page.mouse.move(164, 210);
  await page.mouse.down();
  // Move the pin's centre under the actual picker on both axes. The
  // angled map places it to the right of this control at initial fit.
  const dx = picker!.x + picker!.width / 2 - from!.x - from!.width / 2;
  const dy = picker!.y + picker!.height / 2 - from!.y - from!.height / 2;
  await page.mouse.move(164 + dx, 210 + dy, { steps: 5 });
  await page.mouse.up();
  await expect.poll(hit).toBe(false);
  await map.press('Tab');
  await pin.focus();
  await expect(pin).toBeFocused();
  await expect.poll(hit).toBe(true);
});

test('the initial landscape overview keeps Minos clear of both navigation bars and the storyline picker', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/story');
  const pin = page.locator('[data-pin=minos]');
  for (const [width, height] of [[568, 320], [667, 375], [740, 360]]) {
    await page.setViewportSize({ width, height });
    await expect(pin).toHaveAttribute('tabindex', '0');
    await expect.poll(() => pin.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }), { message: width + '×' + height }).toBe(true);
  }
});
