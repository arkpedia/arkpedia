import { test, expect } from '@playwright/test';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires local Terra map art');
test.beforeEach(async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(mobile => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', saveData: location.search.includes('save=1') } });
    localStorage.setItem('theme', mobile ? 'light' : 'dark');
  }, isMobile);
});

test('quality and map animation choices work independently before selection and persist', async ({ page, isMobile }) => {
  const menu = page.getByRole('button', { name: /map settings/ });
  const quality = page.getByRole('radiogroup', { name: 'Map quality' });
  const animation = page.getByRole('radiogroup', { name: 'Map animations' });
  const active = page.locator('canvas[data-terra-motion][data-motion=running]');
  const art = page.locator('[data-terra] picture img');
  await page.goto('/story?place=chernobog');
  await expect(active.first()).toBeInViewport();
  const before = await art.boundingBox();
  await menu.click();
  await expect(quality.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await expect(animation.getByRole('radio', { name: 'Auto' })).toBeChecked();
  const high = animation.getByRole('radio', { name: 'High' });
  await high.check();
  await expect.poll(() => active.count()).toBeGreaterThan(isMobile ? 1 : 3);
  expect(await active.count()).toBeLessThanOrEqual(isMobile ? 4 : 8);
  await expect(page.locator('[data-inspect], [data-selected-story]')).toHaveCount(0);
  await quality.getByRole('radio', { name: 'Low' }).check();
  await expect(page.locator('[data-terrain], [data-detail][data-level=full]')).toHaveCount(0);
  await expect(active.first()).toBeInViewport();
  await expect(high).toBeChecked();
  await page.reload();
  await expect(active.first()).toBeInViewport();
  await menu.click();
  await expect(high).toBeChecked();
  const low = quality.getByRole('radio', { name: 'Low' });
  await expect(low).toBeChecked();
  await low.press('ArrowRight');
  await expect(quality.getByRole('radio', { name: 'High' })).toBeChecked();
  await expect(page.locator('[data-terrain]')).not.toHaveCount(0);
  await animation.getByRole('radio', { name: 'Low' }).check();
  await expect(active).toHaveCount(0);
  await expect(page.locator('[data-terra-effect]').first()).toBeAttached();
  await animation.getByRole('radio', { name: 'Off' }).check();
  await expect(page.locator('[data-terra-effect], canvas[data-terra-motion]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect.poll(() => art.boundingBox()).toEqual(before);
});

test('previous pause is honored and system motion and Data Saver always win', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:terra:paused', '1'));
  const menu = page.getByRole('button', { name: /map settings/ });
  const animation = page.getByRole('radiogroup', { name: 'Map animations' });
  const visual = page.locator('canvas[data-terra-motion], [data-terra-effect]');
  await page.goto('/story?place=sami');
  await menu.click();
  await expect(animation.getByRole('radio', { name: 'Off' })).toBeChecked();
  await expect(visual).toHaveCount(0);
  const high = animation.getByRole('radio', { name: 'High' });
  await high.check();
  await expect(page.locator('canvas[data-terra-motion=sami]')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(high).toBeDisabled();
  await expect(visual).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story?place=sami&save=1');
  await menu.click();
  await expect(high).toBeDisabled();
  await expect(page.getByRole('radiogroup', { name: 'Map quality' }).getByRole('radio', { name: 'High' })).toBeDisabled();
  await expect(visual).toHaveCount(0);
});
