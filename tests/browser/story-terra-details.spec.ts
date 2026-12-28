import { test, expect } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires the local Terra models');

test('Lungmen inspection opens the corresponding full illustration from every visible detail', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?story=main_5');
  const lens = page.locator('[data-inspect]');
  await expect(page.locator('[data-model-anchor]')).toHaveCount(0);
  await lens.press('Enter');
  const canvas = page.locator('[data-terra-model="lungmen"]');
  await expect(canvas).toBeVisible();
  const controls = page.locator('[data-model-detail]');
  await expect(controls.first()).toBeVisible();
  const n = await controls.count();
  expect(n).toBeGreaterThanOrEqual(2);
  expect(n).toBeLessThanOrEqual(4);
  await expect(page.locator('[data-model-anchor]:visible')).toHaveCount(n);
  for (let i = n - 1; i >= 0; i--) {
    const target = page.locator('[data-model-anchor="' + i + '"]');
    const spot = (await target.boundingBox())!;
    const x = spot.x + spot.width / 2, y = spot.y + spot.height / 2;
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(controls.nth(i)).toHaveAttribute('aria-pressed', 'true');
    const detail = page.locator('[data-part="' + i + '"]');
    await expect(detail.locator('p')).not.toBeEmpty();
    await expect(detail.locator('strong')).toHaveText((await controls.nth(i).getAttribute('aria-label'))!);
    const art = detail.locator('[data-reference-detail]');
    const filename = await art.getAttribute('data-reference-detail');
    await art.click();
    await expect(page.locator('[data-reference-main]')).toHaveAttribute('data-reference-main', filename!);
    await page.keyboard.press('Escape');
    await expect(art).toBeFocused();
    await expect(canvas).toHaveAttribute('data-zoom', '1');
  }
  await controls.last().press('Enter');
  await expect(controls.last()).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(lens).toBeFocused();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'main_5');
});
