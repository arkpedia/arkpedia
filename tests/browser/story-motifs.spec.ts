import { expect, test } from '@playwright/test';

test('the boat still persists through the unanimated scene and clears before the next speaker', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=act47side&part=17#line-124');
  const boat = page.locator('[data-story-key-art="act47side_01"] img');
  await expect(boat).toHaveAttribute('src', /images\/68_i10\.png$/);
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await seek.fill('145');
  await expect(boat).toHaveCount(1);
  await seek.fill('146');
  await expect(boat).toHaveCount(0);
  await seek.fill('202');
  await expect(page.locator('[data-story-ambient="petals"]')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('[data-story-ambient="petals"]')).toHaveAttribute('data-motif', '068cg_flower');
});

test('the console stays blue until the failure and never reveals the later portrait early', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_17&part=2#line-96');
  const consoleArt = page.locator('[data-story-key-art="act4mainss_01"] img');
  const seek = page.getByRole('slider', { name:'Jump to line' });
  await expect(page.locator('[data-line="96"]')).toBeVisible();
  await expect(consoleArt).toHaveCount(0);
  await seek.fill('108');
  await expect(consoleArt).toHaveAttribute('src', /act4mainss_01\/kv_01\.png$/);
  await seek.fill('115');
  await expect(consoleArt).toHaveAttribute('src', /act4mainss_01\/kv_02\.png$/);
  await seek.fill('119');
  await expect(consoleArt).toHaveCount(0);
});

test('the water impact plays on a forward turn and stays absent after a seek', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/story/read?chapter=act25side&part=1#line-200');
  await expect(page.locator('[data-line="200"]')).toBeVisible();
  const ripple = page.locator('[data-story-impact="ripple"][data-motif="muesys_show"]');
  await page.keyboard.press('ArrowRight');
  await expect(ripple.first()).toHaveCSS('animation-name', 'story-hit');
  await page.keyboard.press('ArrowLeft');
  await expect(ripple).toHaveCount(0);
  await page.getByRole('slider', { name:'Jump to line' }).fill('202');
  await expect(ripple).toHaveCount(0);
});

test('Dolly’s closing smoke starts on Continue, can be skipped and respects reduced motion', async ({ page }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/story/read?chapter=act27side&part=9#line-189');
    await expect(page.locator('[data-line="189"]')).toBeVisible();
    const smoke = page.locator('[data-story-ambient="smoke"][data-motif="sheepshow"]');
    await expect(smoke).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    if (reducedMotion === 'no-preference') {
      await expect(smoke).toBeVisible();
      await expect(smoke).toHaveCSS('animation-name', 'story-passing');
      await expect(page.locator('[data-story-ending] [data-performer="m"]')).toHaveCSS('opacity', '0');
      await expect(page.locator('[data-story-veil]')).toHaveCSS('animation-delay', '1.5s');
      await page.keyboard.press('ArrowRight');
    }
    await expect(smoke).toHaveCount(0);
    await expect(page).toHaveURL(/part=10#line-0$/);
  }
});
