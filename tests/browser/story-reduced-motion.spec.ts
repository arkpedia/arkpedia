import { expect, test } from '@playwright/test';

function motion(mode: 'off' | 'system') {
  const key = 'arkpedia:settings';
  const value = JSON.stringify({ version: 3, values: { ambientMotion: mode } });
  localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
}

test.beforeEach(async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(mobile => {
    localStorage.setItem('theme', mobile ? 'light' : 'dark');
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g' } });
    localStorage.setItem('arkpedia:terra:animation', 'high');
  }, isMobile);
  await page.addInitScript(motion, 'off' as const);
});

test('Reduced skips Terra entrance, keeps navigation instant and restores the saved preset', async ({ page }) => {
  const effects = page.locator('[data-terra-intro], [data-terra-effect], canvas[data-terra-motion], [data-orbit-bearing]');
  const atlas = page.locator('[data-terra-motion="atlas"]');
  const menu = page.getByRole('button', { name: /map settings/ });
  await page.goto('/story');
  await expect(page.locator('[data-terra] picture img').first()).toBeVisible();
  await expect(effects).toHaveCount(0);
  await menu.click();
  const high = page.getByRole('radiogroup', { name: 'Map animations' }).getByRole('radio', { name: 'High' });
  await expect(high).toBeChecked();
  await expect(high).toBeDisabled();
  await expect(page.getByRole('button', {name:'Ultra', exact:true})).toBeDisabled();
  await page.keyboard.press('Escape');
  const before = await atlas.boundingBox();
  await page.getByRole('button', {name:'Zoom in', exact:true}).click();
  await expect.poll(() => atlas.boundingBox()).not.toEqual(before);
  await expect(atlas).toHaveCSS('transition-duration', '0s');
  await expect(effects).toHaveCount(0);
  await page.evaluate(motion, 'system' as const);
  await expect(page.locator('[data-terra-effect]').first()).toBeAttached();
  await expect(page.locator('[data-terra-intro]')).toHaveCount(0);
  await page.evaluate(motion, 'off' as const);
  await expect(effects).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('arkpedia:terra:animation'))).toBe('high');
});

test('Reduced turns reader pages instantly without replaying skipped cues on restore', async ({ page }) => {
  await page.clock.install();
  await page.goto('/story/read?chapter=main_0&part=0#line-44');
  await expect(page.locator('[data-line="44"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-line="45"]')).toBeVisible();
  const cues = page.locator('[data-story-turn], [data-story-shake], [data-story-fade]');
  await expect(cues).toHaveCount(0);
  await page.evaluate(motion, 'system' as const);
  await expect(cues).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-line="44"]')).toBeVisible();
  await page.clock.fastForward(150); // The reader skips cues while paging rapidly.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-story-shake]')).toHaveCSS('animation-name', 'story-shake');
  await page.evaluate(motion, 'off' as const);
  await expect(cues).toHaveCount(0);
});
