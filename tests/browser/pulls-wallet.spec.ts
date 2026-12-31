import { expect, test } from '@playwright/test';

/*
 * The pull planner's wallet fields share one line for their boxes (r11, 2026-09-28).
 * At 360 "Originite Prime" wraps to two lines beside a one-line "Orundum", and the row's
 * cells were centred, so its box sat 3px under Orundum's (styles/pulls/pulls-workspace
 * .module.css). At 320, 360 and 390, the boxes on each row of the wallet's grid start on
 * one line (1px) and are one height. Box edges only.
 */
test("the wallet's fields keep their boxes on one line when a label wraps", async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the two-column phone layout');
  await page.goto("/pull-planner");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(150);
    const boxes = await page.locator('[class*="wallet"] .pulls-field-box').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top * 10) / 10, height: Math.round(r.height * 10) / 10, label: el.closest('.pulls-field')?.querySelector('.pulls-field-label')?.textContent?.trim() ?? '' };
    }));
    expect(boxes.length, `${width}px: the four wallet fields`).toBe(4);
    for (const [a, b] of [[0, 1], [2, 3]]) {
      expect(Math.abs(boxes[a].top - boxes[b].top), `${width}px: ${boxes[a].label} at ${boxes[a].top}, ${boxes[b].label} at ${boxes[b].top}`).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes[a].height - boxes[b].height), `${width}px: ${boxes[a].label} and ${boxes[b].label} are one height`).toBeLessThanOrEqual(1);
    }
  }
});

test('desktop resources align in one column beneath the heading lock', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the desktop side panel');
  await page.goto("/pull-planner");
  const heading = page.locator('#pull-resources-heading');
  const lock = page.locator('[class*="wallet"] .lock-toggle');
  await expect(lock).toBeVisible();
  const boxes = await page.locator('[class*="wallet"] .pulls-field-box').evaluateAll(fields =>
    fields.map(field => field.getBoundingClientRect().toJSON()));
  expect(boxes).toHaveLength(4);
  const title = await heading.boundingBox();
  const button = await lock.boundingBox();
  expect(button!.x).toBeGreaterThan(title!.x + title!.width);
  expect(Math.abs(button!.y + button!.height / 2 - title!.y - title!.height / 2)).toBeLessThanOrEqual(2);
  for (const [index, box] of boxes.entries()) {
    expect(box.top).toBeGreaterThan(index ? boxes[index - 1].bottom : button!.y + button!.height);
    expect(Math.abs(box.right - button!.x - button!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.width - boxes[0].width)).toBeLessThanOrEqual(1);
  }
});

/*
 * Pressing the lock swaps "Locked" for "Unlocked". The button used to be as wide as its word,
 * so the wallet's last column, and with it all four boxes, moved on every press
 * (components/ui/LockToggle: both words share one cell).
 */
test('pressing the resources lock does not move or resize anything in the wallet', async ({ page }) => {
  await page.goto("/pull-planner");
  const lock = page.locator('[class*="wallet"] .lock-toggle');
  await expect(lock).toBeVisible();
  const panel = page.locator('section[aria-labelledby="pull-resources-heading"]');
  const inputs = panel.locator('.pulls-field-box input');
  await expect(inputs).toHaveCount(4);
  const measure = () => panel.locator('.pulls-field-box, .lock-toggle').evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10);
  }));
  await page.evaluate(() => document.fonts.ready);
  await lock.scrollIntoViewIfNeeded();
  const before = await measure();
  expect(before).toHaveLength(5);
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  for (const field of await inputs.all()) await expect(field).not.toBeEditable();
  await page.waitForTimeout(150);
  expect(await measure(), 'every box and the button keep their place and size').toEqual(before);
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'false');
  for (const field of await inputs.all()) await expect(field).toBeEditable();
  await page.waitForTimeout(150);
  expect(await measure()).toEqual(before);
});
