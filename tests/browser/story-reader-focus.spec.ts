import { expect, test } from '@playwright/test';
import { storyTimingFixture } from './storyTimingFixture';

for (const mode of ['Scene', 'Script']) test(mode + ' turns keep pointer focus quiet and Tab focus visible', async ({ page, isMobile }) => {
  await storyTimingFixture(page);
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/story/read?chapter=main_10&part=1#line-147');
  const button = (name:string) => page.getByRole('button', { name, exact:true });
  await button(mode).click();
  const picture = button('Turn the page');
  const next = button('Next line');
  const controls = [picture, next];
  if (mode === 'Scene') controls.push(page.locator('[data-reader-dialogue]'));
  for (const control of controls) {
    if (isMobile) await control.tap();
    else await control.click();
    await expect(page).toHaveURL(/#line-148$/);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#line-149$/);
    await expect(control).toHaveCSS('outline-style', 'none');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/#line-147$/);
  }
  await button('Bookmark this line').focus();
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await expect(next).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowRight');
  await expect(next).toHaveCSS('outline-style', 'solid');
  await expect(page).toHaveURL(/#line-148$/);
});
