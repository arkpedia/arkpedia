import { expect, test } from '@playwright/test';

/* The artwork viewer closes back onto the picture it opened from (SkinZoomOverlay, motion.css). */
for (const reduced of [false, true]) {
  test(`the artwork viewer closes ${reduced ? 'at once under reduced motion' : 'onto its picture'} and hands focus back`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/skin-planner');
    const card = page.locator('.skin-plan-view:not(:disabled)').first();
    await card.focus();
    const viewer = page.locator('.skin-zoom-overlay');
    /* Every closing mark the viewer wears, kept from before the press. */
    const watch = () => page.evaluate(() => {
      const marks: string[] = [];
      (window as unknown as { closingMarks: string[] }).closingMarks = marks;
      new MutationObserver((records) => {
        for (const { target } of records) {
          const mark = (target as Element).getAttribute('data-zoom-closing');
          if (mark && !marks.includes(mark)) marks.push(mark);
        }
      }).observe(document.querySelector('.skin-zoom-overlay')!, { attributeFilter: ['data-zoom-closing'] });
    });
    const marks = () => page.evaluate(() => (window as unknown as { closingMarks: string[] }).closingMarks);

    // A press before the page is interactive does nothing, so press until the viewer is there.
    await expect(async () => {
      await card.press('Enter');
      await expect(viewer).toBeVisible({ timeout: 1000 });
    }).toPass();
    await watch();
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    expect(await marks()).toEqual(reduced ? [] : ['picture']);
    await expect(card).toBeFocused();

    // Stepped to another outfit, there is no one picture to go back to: it only falls away.
    await page.keyboard.press('Enter');
    await page.locator('.skin-zoom-next').click();
    await watch();
    await page.locator('.skin-zoom-actions .primary').click();
    await expect(viewer).toHaveCount(0);
    expect(await marks()).toEqual(reduced ? [] : ['fallback']);
    await expect(card).toBeFocused();
  });
}
