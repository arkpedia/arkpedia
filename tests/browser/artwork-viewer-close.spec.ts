import { expect, test } from '@playwright/test';

for (const reduced of [false, true]) {
  test(`artwork opens and closes instantly and hands focus back (reduced motion ${reduced ? 'on' : 'off'})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/skin-planner');
    const card = page.locator('.skin-plan-view:not(:disabled)').first();
    await card.focus();
    const viewer = page.locator('.skin-zoom-overlay');
    // Observe the whole interaction, including animations that would finish before the viewer unmounts.
    const animations = await page.evaluateHandle(() => {
      const names: string[] = [];
      document.addEventListener('animationstart', event => {
        if ((event.target as Element).matches('.skin-zoom-overlay, .skin-zoom-stage, .skin-zoom-image')) names.push(event.animationName);
      });
      return names;
    });

    // A press before the page is interactive does nothing, so press until the viewer is there.
    await expect(async () => {
      await card.press('Enter');
      await expect(viewer).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    expect(await animations.jsonValue()).toEqual([]);
    await expect(card).toBeFocused();

    // The close button also returns to the original card after changing outfits.
    await page.keyboard.press('Enter');
    await page.locator('.skin-zoom-next').click();
    await page.locator('.skin-zoom-actions .primary').click();
    await expect(viewer).toHaveCount(0);
    expect(await animations.jsonValue()).toEqual([]);
    await expect(card).toBeFocused();
  });
}
