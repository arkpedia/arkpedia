import { expect, test } from '@playwright/test';

/*
 * The home page's three selectors (the Events tiles, the banner tabs, the Community pips)
 * answer the arrow keys, Home and End (lib/ui/carouselKeys.ts): focus moves with the choice,
 * wraps at the ends and stays visible. Under reduced motion the choice lands with no reveal.
 */
test('home selectors keep focus with the chosen item and work without motion', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-image-arrivals'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let checked = 0;
  for (const selector of ['.front-events-dot', '.front-gacha-tabs [role="tab"]', '.front-community-dot']) {
    const controls = page.locator(selector);
    const current = selector.includes('gacha') ? 'aria-selected' : 'aria-current';
    if (await controls.count() < 2) continue;
    checked++;
    const first = controls.first();
    const last = controls.last();
    await first.press('End');
    await expect(last).toBeFocused();
    await expect(last).toHaveAttribute(current, 'true');
    await last.press('ArrowRight');
    await expect(first).toBeFocused();
    await expect(first).toHaveAttribute(current, 'true');
    await first.press('ArrowLeft');
    await expect(last).toBeFocused();
    await last.press('Home');
    await expect(first).toBeFocused();
    await expect(first).toHaveAttribute(current, 'true');
    expect(await first.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
  }
  test.skip(!checked, 'No carousel has multiple items in this calendar.');
  const reveals = await page.evaluate(() => document.getAnimations().filter(a =>
    a instanceof CSSAnimation && a.animationName.startsWith('front-')).length);
  expect(reveals).toBe(0);
});
