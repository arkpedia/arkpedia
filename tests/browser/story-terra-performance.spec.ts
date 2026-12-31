import { expect, test } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra artwork');

test.beforeEach(async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(mobile => {
    const query = new URLSearchParams(location.search);
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: query.has('limited') ? 2 : 8 });
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: query.has('fast') ? '4g' : '3g' } });
    localStorage.setItem('theme', mobile ? 'light' : 'dark');
  }, isMobile);
});

test('slow Auto opens directly, keeps replay, and defers fine terrain', async ({ page }) => {
  const intro: string[] = [];
  const terrain: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/local-terra-intro-')) intro.push(request.url());
    if (request.url().includes('/terrain/')) terrain.push(request.url());
  });
  await page.goto('/story');
  await expect(page.locator('[data-terra-effect]').first()).toBeAttached();
  await expect(page.locator('[data-terra-intro]')).toHaveCount(0);
  expect(intro).toEqual([]);
  await page.getByRole('button', { name: /map settings/ }).click();
  await page.getByRole('button', { name: 'Replay map intro' }).click();
  await expect.poll(() => intro.length).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-terra-intro]')).toHaveCount(0);

  await page.goto('/story?place=chernobog');
  await expect(page.locator('[data-detail=chernobog][data-state=ready]')).toHaveCount(1);
  await expect(page.locator('[data-local-grid]')).toHaveAttribute('data-state', 'ready');
  expect(terrain).toEqual([]);
  await expect(page.locator('[data-terrain], canvas[data-terra-motion]')).toHaveCount(0);
});

test('constrained Auto paints only visible scenery in a single buffer', async ({ page }) => {
  await page.goto('/story?place=main_5&limited&fast');
  const city = page.locator('[data-terra-environment=lungmen]');
  await expect(city).toBeInViewport();
  expect(await city.evaluate((canvas: HTMLCanvasElement) => ({
    layers: canvas.parentElement!.querySelectorAll('canvas').length,
    painted: canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(n => n > 0),
  }))).toEqual({ layers: 1, painted: true });
  await expect(page.locator('[data-terra-environment=iberia]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(page.locator('[data-terra-environment]')).toHaveCount(0);
});
