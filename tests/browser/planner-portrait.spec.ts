import { expect, test } from '@playwright/test';

for (const theme of ['dark', 'light']) {
  test(`full planner art keeps one size across cost views and operators (${theme})`, async ({ page }, info) => {
    await page.addInitScript(theme => {
      localStorage.setItem('theme', theme);
      localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() }));
      const state = { elite: 2, level: 90, skillLevel: 7, masteryTargets: { 0: 3, 1: 3, 2: 3 }, moduleStageTargets: { 0: 3 },
        startingElite: 0, startingLevel: 1, startingSkillLevel: 1, startingMasteryLevels: {}, startingModuleStages: {} };
      localStorage.setItem('plannerState', JSON.stringify({ selectedNames: ['Surtr', 'Thorns', 'Executor', 'Młynar', 'Kroos'],
        builderStates: { Surtr: state, Thorns: state, Executor: state, 'Młynar': state, Kroos: { ...state, elite: 1, level: 55, masteryTargets: {}, moduleStageTargets: {} } } }));
    }, theme);
    await page.goto("/operator-planner");
    let size: { width: number; height: number } | undefined;
    for (const name of ['Surtr', 'Thorns', 'Executor', 'Młynar', 'Kroos']) {
      await page.getByRole('tab', { name, exact: true }).click();
      const art = page.locator('.simple-portrait-art img');
      const scene = page.locator('.simple-portrait-backdrop');
      await expect(scene).toBeVisible();
      await expect.poll(() => scene.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      const source = await scene.evaluate((img: HTMLImageElement) => decodeURIComponent(img.currentSrc));
      expect(source).toContain(name === 'Kroos' ? 'Base.webp' : 'Elite 2.webp');
      await expect(scene).toHaveCSS('object-fit', 'cover');
      await expect(art).toBeVisible();
      await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      // A fractional tab translation rounds the shared image and caption edge differently.
      await expect(page.getByRole('tabpanel', { name, exact: true })).toHaveCSS('translate', 'none');
      for (const view of ['Total', 'Separate', 'Total']) {
        await page.getByRole('button', { name: view, exact: true }).click();
        const geometry = await art.evaluate(img => {
          const frame = img.parentElement!.getBoundingClientRect();
          const image = img.getBoundingClientRect();
          const caption = img.closest('.simple-portrait')!.querySelector('.simple-portrait-caption')!.getBoundingClientRect();
          const style = getComputedStyle(img);
          return { width: image.width, height: image.height, frameWidth: frame.width, frameHeight: frame.height,
            contained: style.objectFit === 'contain' && style.transform === 'none',
            overlapsCaption: Math.min(image.right, caption.right) > Math.max(image.left, caption.left)
              && Math.min(image.bottom, caption.bottom) > Math.max(image.top, caption.top) };
        });
        size ??= geometry;
        expect(geometry.width).toBeCloseTo(size.width, 0);
        expect(geometry.height).toBeCloseTo(size.height, 0);
        expect(geometry.width).toBeCloseTo(geometry.frameWidth, 0);
        expect(geometry.height).toBeCloseTo(geometry.frameHeight, 0);
        expect(geometry.contained, 'the full image fits without zooming or cropping').toBe(true);
        expect(geometry.overlapsCaption, 'the name does not cover the artwork').toBe(false);
      }
    }
    await page.screenshot({ path: `.cache/planner-portrait-${info.project.name}-${theme}.png` });
  });
}

/* The owner, 2026-10-29: the planner's artwork opens the operator's quick preview, the gacha
   simulator's pop-up, and a keyboard reaches it and gets its focus back. */
test("the planner's artwork opens the operator preview, and focus comes back to it", async ({ page }) => {
  await page.addInitScript(() => {
    const state = { elite: 2, level: 90, skillLevel: 7, masteryTargets: { 0: 3 }, moduleStageTargets: {},
      startingElite: 0, startingLevel: 1, startingSkillLevel: 1, startingMasteryLevels: {}, startingModuleStages: {} };
    localStorage.setItem('plannerState', JSON.stringify({ selectedNames: ['Thorns'], builderStates: { Thorns: state } }));
  });
  await page.goto("/operator-planner");
  await page.getByRole('tab', { name: 'Thorns', exact: true }).click();
  const art = page.getByRole('button', { name: 'Thorns: operator preview', exact: true });
  await expect(art).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(art.locator('img')).toBeVisible();
  await art.click();
  const dialog = page.getByRole('dialog', { name: 'Thorns', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: /View operator page/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(art).toBeFocused();
  // From the keyboard too.
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close operator preview', exact: true }).click();
  await expect(art).toBeFocused();
});
