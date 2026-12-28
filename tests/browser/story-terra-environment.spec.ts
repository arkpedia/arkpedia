import { expect, test } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra relief');

test.beforeEach(async ({ page, isMobile, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.addInitScript(mobile => {
    localStorage.setItem('theme', mobile ? 'light' : 'dark');
    localStorage.setItem('arkpedia:terra:quality', 'ultra');
    localStorage.setItem('arkpedia:terra:animation', 'high');
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', saveData: false } });
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function(x, y, w, h) {
      if (this.canvas.dataset.terraEnvironment) {
        this.canvas.dataset.frames = String(Number(this.canvas.dataset.frames ?? 0) + 1);
      }
      clear.call(this, x, y, w, h);
    };
  }, isMobile);
});

test('regional activity pauses with the map and releases offscreen buffers', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story?place=main_5');
  const harbor = page.locator('[data-terra-environment=lungmen]');
  await expect(harbor).toBeInViewport();
  await expect(page.locator('[data-terra-environment=lungmen-roads]')).toHaveCount(0);
  await expect(harbor).toHaveCSS('pointer-events', 'none');
  const frames = async () => Number(await harbor.getAttribute('data-frames'));
  await expect.poll(frames).toBeGreaterThan(2);
  await expect(page.locator('[data-terra-environment=iberia]')).toHaveJSProperty('width', 1);
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.id = 'cover-environment';
    document.body.append(dialog);
    dialog.showModal();
  });
  const paused = await frames();
  await page.waitForTimeout(360);
  expect(await frames()).toBe(paused);
  await page.evaluate(() => document.querySelector('#cover-environment')?.remove());
  await expect.poll(frames).toBeGreaterThan(paused);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-terra-effect]')).toHaveCount(0);
  await page.waitForTimeout(220);
  const still = await frames();
  await page.waitForTimeout(360);
  expect(await frames()).toBe(still);
  await expect(harbor).not.toHaveJSProperty('width', 1);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(harbor).toHaveCount(0);
  await page.goto('/story?story=main_5');
  await expect(harbor).toBeInViewport();
  await expect(page.locator('[data-terra-environment=lungmen-roads]')).toHaveCount(0);
});

test('paused scenery stays registered to the corresponding local paintings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [story, key, name] of [
    ['act16d5', 'who-is-real', 'yan-scroll'],
    ['act18d3', 'under-tides', 'iberia-cliff'],
    ['act17side', 'stultifera-navis', 'iberia-eye'],
  ]) {
    await page.goto('/story?place=' + story);
    const layer = page.locator('[data-terra-environment="' + name + '"]');
    await expect(layer).toBeInViewport();
    await expect(layer).not.toHaveJSProperty('width', 1);
    await expect(page.locator('[data-landmark="' + key + '"]')).toBeInViewport();
    expect(await layer.evaluate((el: HTMLCanvasElement) =>
      el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data.some(value => value > 0))).toBe(true);
  }
});

test('Low and Off preserve the petals and stop the extra animation clock', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story?place=yan');
  const petals = page.locator('[data-terra-environment=yan]');
  const frames = () => petals.getAttribute('data-frames').then(Number);
  await expect.poll(frames).toBeGreaterThan(2);
  await page.getByRole('button', { name: /map settings/ }).click();
  await page.getByRole('radiogroup', { name: 'Map quality' }).getByRole('radio', { name: 'Low' }).check();
  for (const name of ['Low', 'Off']) {
    await page.getByRole('radiogroup', { name: 'Map animations' }).getByRole('radio', { name }).check();
    await expect(petals).toHaveJSProperty('width', 288);
    await page.waitForTimeout(180);
    const paused = await frames();
    await page.waitForTimeout(360);
    expect(await frames()).toBe(paused);
  }
});

test('a moving or hidden camera suspends the clock without removing the scene', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story?place=act16mini');
  const layer = page.locator('[data-terra-environment=rim-billiton]');
  const frames = () => layer.getAttribute('data-frames').then(Number);
  await expect.poll(frames).toBeGreaterThan(2);
  const width = await layer.evaluate((el: HTMLCanvasElement) => el.width);
  const during = await layer.evaluate(async (el: HTMLCanvasElement) => {
    const seen = [];
    for (let i = 0; i < 5; i++) {
      el.dispatchEvent(new WheelEvent('wheel', { clientX: innerWidth / 2, clientY: innerHeight / 2,
        deltaY: i % 2 ? 12 : -12, bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 62));
      seen.push(Number(el.dataset.frames));
    }
    return seen;
  });
  expect(new Set(during).size).toBe(1);
  await expect(layer).toHaveJSProperty('width', width);
  await expect.poll(frames).toBeGreaterThan(during[0]);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  const stopped = await frames();
  await page.waitForTimeout(400);
  expect(await frames()).toBe(stopped);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(frames).toBeGreaterThan(stopped);
});

test('Victoria and Highbury only paint sparse airborne particles over their factories', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [place, name] of [['victoria', 'victoria'], ['main_11', 'highbury']]) {
    await page.goto('/story?place=' + place);
    const layer = page.locator('[data-terra-environment="' + name + '"]');
    await expect(layer).toBeInViewport();
    await expect.poll(async () => Number(await layer.getAttribute('data-frames'))).toBeGreaterThan(2);
    const result = await layer.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
      let ink = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) ink++;
      return { count: canvas.parentElement!.querySelectorAll('canvas').length, coverage: ink / (width * height) };
    });
    expect(result.count).toBe(1);
    expect(result.coverage).toBeGreaterThan(0);
    // Keep ambient particles below one percent of the crop.
    expect(result.coverage).toBeLessThan(.01);
  }
});
