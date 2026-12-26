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

test('a filtered strategy, operator and Isomorph survive reload and clear together on reset', async ({ page }) => {
  await page.goto(`${mode}/stronghold-companion`);
  const next = page.locator('.gm-co-stepnext');
  const pools = page.locator('.gm-co-threats .gm-co-threat');
  await pools.nth(0).click();
  await pools.nth(1).click();
  await page.locator('.gm-co-boss').first().click();
  await next.click();
  await page.locator('.gm-co-banpick').nth(1).click();
  await next.click();

  const search = page.getByRole('searchbox', { name: 'Find a leader or effect' });
  await search.fill('nomatchzz');
  await expect(page.locator('.gm-co-step [role="status"]')).toHaveText('No matching strategies');
  await search.fill('Warfarin');
  await page.locator('.gm-co-strats button').first().click();
  await next.click();
  // A third Yan member would activate the alliance and open the onboarding
  // hints. In Regulation the first operator on the shelf belongs to Yan.
  await page.locator('.gm-co-acts .gm-co-face:not([aria-label*="Yan"])').first().click();
  const owned = page.locator('.gm-co-ownedbtn');
  await expect(owned).toContainText('1');
  const yan = page.locator('.gm-co-ally[aria-label*="Yan"]');
  await yan.click();
  await page.locator('.gm-co-labeliso').first().click();
  const count = page.locator('.gm-co-isocount').first();
  await count.click();
  await expect(count).toHaveText('x2');

  await page.reload();
  await expect(owned).toContainText('1');
  await expect(page.locator('main')).toContainText('Warfarin');
  await yan.click();
  await expect(count).toHaveText('x2');
  const reset = page.locator('.gm-co-reset');
  await reset.click();
  await reset.click();
  await expect(next).toBeDisabled();
  await page.locator('.gm-co-stepskip').click();
  await expect(owned).toContainText('0');
  await yan.click();
  await expect(count).toHaveCount(0);
});

test('setup keeps selections while finding a strategy and revisiting restrictions', async ({ page }) => {
  await page.goto(`${mode}/stronghold-companion`);
  const progress = page.locator('.gm-co-stepdots button');
  const strategy = progress.last();
  await expect(strategy).toBeDisabled();
  await page.locator('.gm-co-threat').first().click();
  await page.locator('.gm-co-threat').nth(1).click();
  const boss = page.locator('.gm-co-boss').first();
  await boss.click();
  await expect(boss).toContainText('HP');
  await strategy.click();
  const search = page.locator('.gm-co-step input');
  const leaders = page.locator('.gm-co-strats button');
  const first = leaders.first();
  await expect(first).toBeVisible();
  const all = await leaders.count();
  const name = (await first.getAttribute('aria-label'))!.split(/[,·]/)[0].trim();
  await search.fill('xxxxx-no-matches');
  await expect(leaders).toHaveCount(0);
  await search.press('Escape');
  await expect(leaders).toHaveCount(all);
  await search.fill(name);
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await progress.nth(1).click();
  await page.locator('.gm-co-banpick').first().click();
  await progress.first().click();
  await expect(boss).toHaveAttribute('aria-pressed', 'true');
  await strategy.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(leaders).toHaveCount(all);
  await page.locator('.gm-co-stepnext').click();
  await expect(page.locator('.gm-co-allrow .gm-co-ally.out')).toHaveCount(1);
  await expect(page.locator('.gm-co-band')).toHaveCount(6);
});

test('the companion defaults to 120% and respects an existing zoom preference', async ({ page }) => {
  await page.goto(`${mode}/stronghold-companion`);
  const size = page.locator('.gm-co-sizenow');
  await expect(size).toHaveText('120%');
  await page.evaluate(() => localStorage.setItem('gm-co-zoom', '1.5'));
  await page.reload();
  await expect(size).toHaveText('150%');
  await size.click();
  await expect(size).toHaveText('120%');
});
