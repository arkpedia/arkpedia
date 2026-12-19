import { expect, test, type Page } from '@playwright/test';

const mode = '/game-modes/stronghold-protocol';

async function checkCompanion(screen: Page) {
  await expect(screen.locator('.gm-co-threats')).toHaveCSS('display', 'grid');
  await expect(screen.locator('.gm-co-stepfoot')).toHaveCSS('position', 'sticky');

  const language = screen.locator('.gm-co-langselect').getByRole('combobox');
  await language.press('ArrowDown');
  await expect(screen.getByRole('listbox')).toBeVisible();
  await language.press('Escape');
  await expect(screen.getByRole('listbox')).toHaveCount(0);
  await expect(language).toBeFocused();

  await screen.locator('.gm-co-stepskip').click();
  await expect(screen.locator('.gm-co-topbar')).toHaveCSS('position', 'sticky');
  await expect(screen.locator('.gm-co-bands')).toHaveCSS('display', 'grid');
}

test('Stronghold loads its companion layout on entry and keeps it in each window', async ({ page, isMobile }) => {
  // Give the real PiP portal and stylesheet copy a clean document on headless browsers.
  if (!isMobile) await page.addInitScript(() => {
    Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: {
      requestWindow: async () => window.open('about:blank', 'stronghold-pip', 'popup,width=390,height=844'),
    } });
  });
  await page.goto('/game-modes');
  // The index only lists the modes. Check the compiled sheets before opening Stronghold.
  const hasCompanionGrid = await page.evaluate(() => Array.from(document.styleSheets).some(sheet =>
    (!sheet.href || new URL(sheet.href).origin === location.origin)
      && Array.from(sheet.cssRules).some(rule => rule.cssText.includes('.gm-co-threats'))));
  expect(hasCompanionGrid).toBe(false);
  await page.locator(`main a[href="${mode}"]`).click();

  if (isMobile) {
    const launch = page.locator('a.gm-toplanner');
    await launch.click();
    await checkCompanion(page);
    await page.locator('.mobile-nav-back').click();
    await expect(page.locator('body')).not.toHaveClass(/gm-companionpage/);
    await launch.click();
    await expect(page.locator('.gm-co-topbar')).toHaveCSS('position', 'sticky');
    return;
  }

  const opened = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'On top' }).click();
  const pip = await opened;
  await checkCompanion(pip);
  await pip.close();

  const newTab = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'New tab' }).click();
  const tab = await newTab;
  await expect(tab.locator('body')).toHaveClass(/gm-popout/);
  await expect(tab.locator('.gm-co-head')).toBeHidden();
  await checkCompanion(tab);
  await tab.close();
});
