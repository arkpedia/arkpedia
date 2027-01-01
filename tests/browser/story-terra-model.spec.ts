import { test, expect } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra models');
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

test('orbit loads one mesh on demand, keeps its detail through the gallery and restores the previous camera', async ({ page, isMobile }) => {
  const requested: URL[] = [];
  page.on('request', r => { if (r.url().includes('/models3d-v16/')) requested.push(new URL(r.url())); });
  await page.goto('/story?story=main_5');
  if (isMobile) await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const lens = page.locator('[data-inspect]');
  const model = page.locator('canvas[data-terra-model="lungmen"]');
  const current = page.locator('[data-node][aria-current]');
  await expect(lens).toBeVisible();
  const before = await current.boundingBox();
  expect(requested).toHaveLength(0);
  await lens.press('Enter');
  await expect(model).toBeVisible();
  const state = () => model.evaluate(c => ({ ...c.dataset }));
  const start = await state();
  const box = (await model.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const front = await model.screenshot();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width * .45, y + box.width * .11, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Number((await state()).yaw)).toBeGreaterThan(2.6);
  expect((await state()).pitch).not.toBe(start.pitch);
  expect((await model.screenshot()).equals(front)).toBe(false);
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    const points = (offset: number) => [x - offset, x + offset].map((x, id) => ({ x, y, id }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(25) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(70) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(x + 25, y);
    await page.mouse.wheel(0, -450);
  }
  await expect.poll(async () => Number((await state()).zoom)).toBeGreaterThan(2);
  const near = await state();
  await page.getByRole('button', { name: 'Pan model' }).click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y);
  await page.mouse.up();
  await expect.poll(async () => (await state()).pan).not.toBe(near.pan);
  await model.click();
  const panned = await state();
  await page.locator('[data-terra-references] button:visible:has(img)').first().click();
  await expect(page.locator('[data-reference-main]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-reference-main]')).toHaveCount(0);
  expect(await state()).toEqual(panned);
  await page.getByRole('button', { name: 'Reset model view' }).click();
  await expect.poll(state).toEqual(start);
  await lens.press('ArrowLeft');
  await expect.poll(async () => (await state()).yaw).not.toBe(start.yaw);
  await lens.press('=');
  await expect.poll(async () => Number((await state()).zoom)).toBeGreaterThan(1);
  await lens.press('0');
  await expect.poll(state).toEqual(start);
  expect(requested).toHaveLength(1);
  expect(requested[0].origin).toBe(new URL(page.url()).origin);
  await page.keyboard.press('Escape');
  await expect(model).toHaveCount(0);
  await expect(lens).toBeFocused();
  await expect.poll(() => current.boundingBox()).toEqual(before);
});

test('missing geometry falls back to the static lens and gallery, with a working return path', async ({ page }) => {
  await page.route('**/models3d-v16/**', route => route.fulfill({ body: 'invalid' }));
  await page.goto('/story?story=act30side');
  const lens = page.locator('[data-inspect]');
  await lens.press('Enter');
  await expect(page.getByText(/3D unavailable/)).toBeVisible();
  await expect(page.locator('[data-terra-model]')).toHaveCount(0);
  await expect(page.locator('[data-terra-references]')).toBeVisible();
  await lens.click();
  await expect(lens).toHaveAttribute('aria-pressed', 'false');
});

test('a late mesh recenters the static lens and cancels an in-progress map drag', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 568, height: 320 });
  let resume!: () => void;
  const pending = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/models3d-v16/**', async route => { await pending; await route.continue(); });
  await page.goto('/story?story=act50side');
  const lens = page.locator('[data-inspect]');
  await expect(lens).toBeVisible();
  await lens.click();
  await expect(lens).toHaveAttribute('aria-pressed', 'true');
  const before = await lens.boundingBox();
  const size = page.viewportSize()!;
  // On short screens the new side panel occupies the right half of the map.
  // Mobile WebKit has no virtual wheel. Exercise the zoom control
  // before starting the same interrupted drag on either viewport.
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(() => lens.boundingBox()).not.toEqual(before);
  await page.mouse.move(size.width * .38, size.height * .58);
  await page.mouse.down();
  await page.mouse.move(size.width * .30, size.height * .54);
  await expect(page.locator('[data-drag]')).toHaveCount(1);
  resume();
  const model = page.locator('canvas[data-terra-model]');
  await expect(model).toBeInViewport({ ratio: .999 });
  await expect.poll(() => lens.boundingBox()).toEqual(before);
  await expect(page.locator('[data-drag]')).toHaveCount(0);
  await page.mouse.up();
  await expect(model).toBeVisible();
  await page.getByRole('button', { name: 'Rotate left' }).click();
  await expect.poll(() => model.getAttribute('data-yaw')).not.toBe('0');
  await page.keyboard.press('Escape');
  await expect(lens).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-node][data-story-id=act50side]')).toBeVisible();
});

test('the enlarged model stays clear of the region, controls and art tray after a half turn', async ({ page, isMobile }) => {
  await page.goto('/story?story=act18d0');
  const lens = page.locator('[data-inspect]');
  await lens.press('Enter');
  const model = page.locator('canvas[data-terra-model]');
  await expect(model).toBeVisible();
  await expect(page.locator('[data-terra-references] img:visible').first()).toBeVisible();
  for (let i = 0; i < 8; i++) await lens.press('ArrowRight');
  await expect.poll(() => model.getAttribute('data-yaw')).toBe(String(Math.PI));
  // Targets for an unobstructed map viewport. At 320px the 390px scene
  // reserves 46px for controls and 136px for notes, leaving a 208px lens
  // with a 94% (195.52px) canvas.
  const sizes = isMobile ? [[320, 568, 195.5], [390, 844, 348], [568, 320, 145], [667, 375, 201]]
    : [[560, 575, 221], [768, 1024, 637], [886, 560, 299], [1360, 840, 550], [1920, 1080, 756]];
  const siteBar = page.locator('.story-site-header nav:visible');
  const checkCanvas = async (width: number, height: number, minimum: number) => {
    await expect.poll(() => model.evaluate((el, minimum) => {
      const scene = el.closest('[data-model-lens]')!;
      const controls = scene.querySelectorAll('[data-region], [data-terra-references], [role="group"], button:not([data-inspect])');
      const box = el.getBoundingClientRect();
      return box.width >= minimum && [...controls].every(control => {
        const other = control.getBoundingClientRect();
        return other.right <= innerWidth + .5 && (other.right <= box.left || other.left >= box.right ||
          other.bottom <= box.top || other.top >= box.bottom);
      });
    }, minimum), { message: 'Lens size and clearances at ' + width + '×' + height }).toBe(true);
    await expect(model).toBeInViewport({ ratio: .999 });
  };
  for (const [width, height, minimum] of sizes) {
    await page.setViewportSize({ width, height });
    const header = (await siteBar.boundingBox())!.height;
    // Only height-limited lenses lose space to the fixed site bar. Keep
    // the original minima at width-limited sizes, even with the bar.
    const widthLimited = width === 390 || width === 560;
    await checkCanvas(width, height, widthLimited ? minimum : minimum - header * .94);
    if (widthLimited) continue;
    // Restore the full map height without hiding any controls.
    const fullHeight = height + Math.ceil(header);
    await page.setViewportSize({ width, height: fullHeight });
    await checkCanvas(width, fullHeight, minimum);
    if (width === 320) await expect.poll(async () => (await lens.boundingBox())!.width).toBeGreaterThanOrEqual(208);
  }
  if (isMobile) {
    // Check that a user can still reach every detail on the smallest screen.
    await page.setViewportSize({ width: 320, height: 568 });
    await lens.press('0');
    await expect(model).toHaveAttribute('data-yaw', '0');
    const header = (await siteBar.boundingBox())!.height;
    await expect.poll(async () => (await lens.boundingBox())!.width).toBeGreaterThanOrEqual(208 - header);
    for (const [id, art] of [['1', 'bg_deserttownd.png'], ['2', 'avg_ac18_1.png'], ['0', 'bg_srgmarket.png']]) {
      const pin = page.locator('[data-model-anchor="' + id + '"]');
      await expect(pin).toBeVisible();
      const b = (await pin.boundingBox())!;
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await expect(page.locator('[data-part="' + id + '"] [data-reference-detail]')).toHaveAttribute('data-reference-detail', art);
    }
  }
  await page.keyboard.press('Escape');
  await expect(lens).toHaveAttribute('aria-pressed', 'false');
});

function instrumentDraws(cores: number) {
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: cores });
  Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
  const clear = WebGLRenderingContext.prototype.clear;
  WebGLRenderingContext.prototype.clear = function(mask: number) {
    if (this.canvas instanceof HTMLCanvasElement && this.canvas.hasAttribute('data-terra-model')) {
      this.canvas.dataset.frames = String(Number(this.canvas.dataset.frames ?? 0) + 1);
    }
    clear.call(this, mask);
  };
}

test('water moves at a capped cadence, sleeps under the gallery and stops on reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(instrumentDraws, 8);
  await page.goto('/story?story=act18d3');
  const lens = page.locator('[data-inspect]');
  await lens.press('Enter');
  const model = page.locator('canvas[data-terra-model="under-tides"]');
  await expect(model).toHaveAttribute('data-effects', /waterfall/);
  await expect(model).toHaveAttribute('data-motion', 'running');
  const frames = async () => Number(await model.getAttribute('data-frames'));
  await expect.poll(frames).toBeGreaterThan(2);
  const time = Date.now(), start = await frames();
  const first = await model.screenshot();
  await page.waitForTimeout(460);
  expect(await frames() - start).toBeLessThanOrEqual(Math.ceil((Date.now() - time) * .012) + 1);
  expect((await model.screenshot()).equals(first)).toBe(false);
  await page.locator('[data-terra-references] button:visible:has(img)').first().click();
  await expect(model).toHaveAttribute('data-motion', 'paused');
  const covered = await frames();
  await page.waitForTimeout(300);
  expect(await frames()).toBe(covered);
  await page.keyboard.press('Escape');
  await expect.poll(frames).toBeGreaterThan(covered);
  const options = page.getByRole('button', { name: 'More reading options' });
  await options.click();
  await page.getByRole('button', { name: 'Pause map animations' }).click();
  await expect(model).toHaveAttribute('data-motion', 'paused');
  const paused = await frames();
  await page.waitForTimeout(300);
  expect(await frames()).toBe(paused);
  await options.click();
  await page.getByRole('button', { name: 'Resume map animations' }).click();
  await expect.poll(frames).toBeGreaterThan(paused);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(model).toHaveAttribute('data-motion', 'paused');
  const stopped = await frames();
  await page.waitForTimeout(320);
  expect(await frames()).toBe(stopped);
  await lens.press('ArrowRight');
  await expect.poll(frames).toBeGreaterThan(stopped);
  await expect(model).toHaveAttribute('data-motion', 'paused');
});

test('budget devices keep the solid vent geometry and manual orbit without an ambient loop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(instrumentDraws, 4);
  await page.goto('/story?story=main_10');
  const lens = page.locator('[data-inspect]');
  await lens.press('Enter');
  const model = page.locator('canvas[data-terra-model="victoria"]');
  await expect(model).toHaveAttribute('data-effects', /smoke/);
  await expect(model).toHaveAttribute('data-motion', 'paused');
  const frames = async () => Number(await model.getAttribute('data-frames'));
  const still = await frames();
  await page.waitForTimeout(380);
  expect(await frames()).toBe(still);
  await lens.press('ArrowRight');
  await expect.poll(() => model.getAttribute('data-yaw')).not.toBe('0');
  await expect.poll(frames).toBeGreaterThan(still);
});

test('new cloth and lighting effects follow a rotated landmark and stay still with data saver', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(instrumentDraws, 8);
  await page.addInitScript(() => {
    const connection = Object.assign(new EventTarget(), { saveData: false });
    Object.defineProperty(navigator, 'connection', { value: connection });
    window.addEventListener('enable-saver', () => {
      connection.saveData = true;
      connection.dispatchEvent(new Event('change'));
    });
  });
  for (const [story, site, effect] of [
    ['main_9', 'hillock', 'cloth'], ['act25side', 'rhine-lab', 'ribbon'], ['act14side', 'kjerag', 'glint'],
  ]) {
    await page.goto('/story?story=' + story);
    const lens = page.locator('[data-inspect]');
    await lens.press('Enter');
    const model = page.locator('canvas[data-terra-model="' + site + '"]');
    await expect(model).toHaveAttribute('data-effects', new RegExp(effect));
    await expect(model).toHaveAttribute('data-motion', 'running');
    await lens.press('ArrowRight');
    await expect(model).toHaveAttribute('data-yaw', String(Math.PI / 8));
    const start = await model.screenshot();
    await expect.poll(async () => (await model.screenshot()).equals(start)).toBe(false);
    await page.evaluate(() => window.dispatchEvent(new Event('enable-saver')));
    await expect(model).toHaveAttribute('data-motion', 'paused');
    const frozen = await model.getAttribute('data-frames');
    await page.waitForTimeout(340);
    expect(await model.getAttribute('data-frames')).toBe(frozen);
    await lens.press('ArrowLeft');
    await expect(model).toHaveAttribute('data-yaw', '0');
  }
});

for (const preference of ['no-preference', 'reduce'] as const) {
  test('inspection markers can be tapped from the first visible frame with ' + preference, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: preference });
    await page.addInitScript(instrumentDraws, 8);
    for (const [story, part, region] of [['act12side', 2, ''], ['act14side', 1, ''], ['act15mini', 2, 'sami']] as const) {
      await page.goto((region ? '/story?place=' : '/story?story=') + story);
      // Interrupt the preceding regional flight before it reaches the
      // selected story. A running transform must not carry the lens.
      if (region) await page.locator('[data-landmark="' + region + '"]').press('Enter');
      const lens = page.locator('[data-inspect]');
      const start = await lens.evaluate((button, id) => new Promise<{ x: number; y: number; width: number; left: number; top: number }>(resolve => {
        const observe = () => {
          const marker = document.querySelector('[data-model-anchor="' + id + '"]')?.getBoundingClientRect();
          const canvas = document.querySelector('canvas[data-terra-model]')?.getBoundingClientRect();
          if (!marker?.width || !canvas?.width) return requestAnimationFrame(observe);
          resolve({ x: marker.x + marker.width / 2, y: marker.y + marker.height / 2, width: canvas.width, left: canvas.left, top: canvas.top });
        };
        (button as HTMLButtonElement).click();
        requestAnimationFrame(observe);
      }), part);
      if (isMobile) await page.touchscreen.tap(start.x, start.y);
      else await page.mouse.click(start.x, start.y);
      const detail = page.locator('[data-model-detail]').nth(part);
      await expect(detail).toHaveAttribute('aria-pressed', 'true');
      const canvas = page.locator('canvas[data-terra-model]');
      await canvas.evaluate(async el => {
        const animations = el.closest('[data-model-lens]')!.getAnimations({ subtree: true });
        await Promise.allSettled(animations.filter(a => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map(a => a.finished));
      });
      const end = (await canvas.boundingBox())!;
      expect(Math.max(Math.abs(start.left - end.x), Math.abs(start.top - end.y), Math.abs(start.width - end.width))).toBeLessThan(.5);
      await page.locator('[data-model-detail]').first().press('Enter');
      await expect(page.locator('[data-model-detail]').first()).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      await expect(lens).toBeFocused();
    }
  });
}

test('a held press follows the moving boat, while dragging across a marker only rotates', async ({ page, isMobile, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(instrumentDraws, 8);
  const touch = isMobile && browserName === 'chromium' ? await page.context().newCDPSession(page) : undefined;
  await page.goto('/story?story=act12side');
  const lens = page.locator('[data-inspect]');
  await lens.press('Enter');
  const boat = page.locator('[data-model-anchor="2"]');
  await boat.waitFor({ state: 'visible' });
  const b = (await boat.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  else { await page.mouse.move(x, y); await page.mouse.down(); }
  await expect.poll(async () => Math.abs((await boat.boundingBox())!.x - b.x)).toBeGreaterThan(13);
  const selected = page.locator('[data-model-detail][aria-pressed=true]');
  await expect(selected).toHaveAccessibleName('Iberian engineering');
  if (touch) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
  } else await page.mouse.up();
  await expect(selected).toHaveAccessibleName('Out on the bay');
  const other = (await page.locator('[data-model-anchor="1"]').boundingBox())!;
  const start = other.x + other.width / 2, top = other.y + other.height / 2;
  await page.mouse.move(start, top);
  await page.mouse.down();
  await page.mouse.move(start + 40, top, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('canvas[data-terra-model]')).not.toHaveAttribute('data-yaw', '0');
  await expect(selected).toHaveAccessibleName('Out on the bay');
});

test('the phone lens uses the new footer height before the first resize notification', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 710 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    // WebKit can show the first decoded mesh before delivering this resize.
    // Hold back just the surface notification until the inspector closes.
    const Native = window.ResizeObserver;
    window.ResizeObserver = class extends Native {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          const other = entries.filter(({ target }) => !target.matches('[data-model-lens=true] > [role=region]'));
          if (other.length) callback(other, observer);
        });
      }
    };
  });
  await page.goto('/story?place=act15mini');
  await page.locator('[data-landmark=sami]').press('Enter');
  const lens = page.locator('[data-inspect]');
  await lens.press('Enter');
  const canvas = page.locator('canvas[data-terra-model=sami]');
  const { actual, expected } = await canvas.evaluate(el => {
    const root = el.closest('[role=region]')!;
    return { actual: el.getBoundingClientRect().width, expected: .94 * (root.clientHeight - 46 - 199) };
  });
  expect(Math.abs(actual - expected)).toBeLessThan(.5);
  await page.keyboard.press('Escape');
  await expect(lens).toBeFocused();
});

for (const [key, story, artwork] of [
  ['ideal-city', 'act20side', ['30_i01.png', '30_g2_fountainlake.png', '30_g9_collapsedtunnel.png']],
  ['rim-billiton', 'act16mini', ['46_g3_rmbttown.png', '46_g6_rmbtmine.png']],
  ['roka-lake', 'act24side', ['36_g5_redleaflake.png', '36_g7_lakecamp.png', '36_g8_minecavity.png']],
] as const) {
  test(key + ' cutaway shows the right story art after rotating, zooming and returning home', async ({ page, isMobile }) => {
    await page.goto('/story?story=' + story);
    const lens = page.locator('[data-inspect]');
    await lens.press('Enter');
    const canvas = page.locator('canvas[data-terra-model="' + key + '"]');
    await expect(canvas).toBeVisible();
    await lens.press('ArrowRight');
    await expect(canvas).toHaveAttribute('data-yaw', String(Math.PI / 8));
    await lens.press('=');
    await expect(canvas).toHaveAttribute('data-zoom', '1.35');
    await lens.press('Home');
    await expect(canvas).toHaveAttribute('data-yaw', '0');
    await expect(canvas).toHaveAttribute('data-zoom', '1');
    for (const id of [...artwork.keys()].reverse()) {
      const pin = page.locator('[data-model-anchor="' + id + '"]');
      await expect(pin).toBeVisible();
      const box = (await pin.boundingBox())!;
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (isMobile) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      await expect(page.locator('[data-part="' + id + '"] [data-reference-detail]')).toHaveAttribute('data-reference-detail', artwork[id]);
    }
    await page.keyboard.press('Escape');
    await expect(canvas).toHaveCount(0);
  });
}
