import { test, expect, type Locator, type Page } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra models');
const frame = (page: Page) => page.locator('canvas[data-terra-model="stultifera-navis"]');
const marker = (page: Page, key: string) => page.locator('[data-model-anchor="' + key + '"]');
const selected = (page: Page) => page.locator('[data-terra-references] [data-part]');
const lens = (page: Page) => page.locator('[data-inspect]');
async function center(target: Locator) {
  const b = (await target.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function inspect(page: Page) {
  await page.goto('/story?story=act17side');
  await expect(page.locator('[data-model-detail]')).toHaveCount(0);
  await lens(page).press('Enter');
  await expect(frame(page)).toBeVisible();
  await expect(page.locator('[data-model-detail]')).toHaveCount(4);
}

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

test('ship details open their own reference and preserve the orbit through the gallery', async ({ page, isMobile }) => {
  const references: URL[] = [];
  page.on('request', r => { if (/references|terra-details/.test(r.url())) references.push(new URL(r.url())); });
  await inspect(page);
  expect(references.some(r => r.pathname.includes('27_i31'))).toBeFalsy();
  for (const [key, stage, file] of [
    ['eye', 'SN-ST-4', '27_g19_lighthouse_front'],
    ['lantern', 'SN-10 Before', '27_i31'],
    ['glass', 'SN-ST-8', '27_g22_goldenboat_hall'],
    ['ship', 'SN-6 Before', '27_g21_goldenboat_deck'],
  ]) {
    const target = marker(page, key);
    await expect(target).toBeVisible();
    const { x, y } = await center(target);
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(selected(page)).toHaveAttribute('data-part', key);
    await expect(selected(page)).toContainText(stage);
    await expect(target).toHaveAttribute('data-chosen', 'true');
    const art = selected(page).locator('button:has(img)');
    await expect(art.locator('img')).toHaveAttribute('src', new RegExp(file));
    await expect.poll(() => art.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(600);
    if (isMobile) await art.tap();
    else await art.click();
    await expect(page.locator('[data-reference-main]')).toHaveAttribute('data-reference-main', file + '.png');
    await page.keyboard.press('Escape');
    await expect(art).toBeFocused();
    await expect(selected(page)).toHaveAttribute('data-part', key);
    await expect(frame(page)).toHaveAttribute('data-yaw', '0');
    await expect(frame(page)).toHaveAttribute('data-zoom', '1');
  }
  expect(references.every(r => r.origin === new URL(page.url()).origin)).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(lens(page)).toBeFocused();
  await expect(selected(page)).toHaveCount(0);
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'act17side');
});

test('both domes, rotation, zoom, drag cancellation and keyboard choices work on one lens', async ({ page }) => {
  await inspect(page);
  const canvas = frame(page), model = (await canvas.boundingBox())!;
  const glass = marker(page, 'glass');
  const middle = model.x + model.width / 2;
  const bow = await center(glass);
  expect(bow.x).toBeLessThan(middle);
  await page.mouse.click(model.x + .775 * model.width, model.y + .51 * model.height);
  await expect(selected(page)).toHaveAttribute('data-part', 'glass');
  await expect.poll(async () => (await center(glass)).x).toBeGreaterThan(middle);
  await page.mouse.click(bow.x, bow.y);
  await expect.poll(async () => (await center(glass)).x).toBeLessThan(middle);
  const eye = await center(marker(page, 'eye'));
  await page.mouse.move(eye.x, eye.y);
  await page.mouse.down();
  await page.mouse.move(eye.x + 55, eye.y, { steps: 4 });
  await page.mouse.up();
  await expect(canvas).not.toHaveAttribute('data-yaw', '0');
  await expect(selected(page)).toHaveAttribute('data-part', 'glass');
  await lens(page).press('0');
  await lens(page).press('ArrowRight');
  await lens(page).press('=');
  await expect(canvas).toHaveAttribute('data-zoom', '1.35');
  const ship = await center(marker(page, 'ship'));
  await page.mouse.click(ship.x, ship.y);
  await expect(selected(page)).toHaveAttribute('data-part', 'ship');
  await page.locator('[data-model-detail="lantern"]').press('Enter');
  await expect(selected(page)).toHaveAttribute('data-part', 'lantern');
  await expect(canvas).toHaveAttribute('data-zoom', '1.35');
});

test('portrait and short landscape keep the model, photo and text in view', async ({ page }) => {
  await inspect(page);
  for (const [width, height] of [
    [320, 568], [390, 844], [568, 320], [640, 360], [641, 361], [667, 375],
    [679, 375], [680, 375], [711, 375], [886, 375], [915, 375], [844, 390],
    [886, 560], [1366, 850],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    for (const key of ['glass', 'lantern', 'ship', 'eye']) {
      await page.locator('[data-model-detail="' + key + '"]').click();
      await expect(selected(page)).toHaveAttribute('data-part', key);
      await expect(selected(page)).toBeInViewport({ ratio: .99 });
      await expect(selected(page).locator('[data-reference-detail]')).toBeInViewport({ ratio: .99 });
      const body = selected(page).locator('p');
      await expect.poll(() => body.evaluate(el => el.parentElement!.scrollHeight - el.parentElement!.clientHeight),
        { message: key + ' at ' + width + '×' + height, timeout: 1700 }).toBeLessThanOrEqual(1);
    }
    const tray = (await page.locator('[data-terra-references]').boundingBox())!;
    const box = (await frame(page).boundingBox())!;
    expect(box.x + box.width < tray.x || box.y + box.height < tray.y).toBeTruthy();
  }
});
