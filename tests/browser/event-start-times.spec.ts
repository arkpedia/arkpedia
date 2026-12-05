import { expect, test } from '@playwright/test';
import { readOnly } from './census-routes';
import { managedPages, publicPageVisibility, type PageVisibilitySetting } from '../../lib/page-visibility/settings';

for (const theme of ['dark', 'light']) {
  test(`an archived event opens its launch card from the end of the tabs (${theme})`, async ({ page }) => {
    await readOnly(page);
    await page.addInitScript(theme => {
      localStorage.setItem('theme', theme);
      localStorage.setItem('arkpedia:event-start-clock', '24h');
    }, theme);
    await page.goto('/events/' + encodeURIComponent('Duel Channel: Ivy Vine'));
    const nav = page.locator('.event-detail-nav');
    const launch = page.getByRole('button', { name: 'Launch Time', exact: true });
    await expect(nav).toBeVisible();
    const activeJump = nav.locator('.event-jump-link[aria-current="true"]');
    const originalSection = (await activeJump.count()) ? await activeJump.first().textContent() : null;
    const navRight = await nav.evaluate(el => el.getBoundingClientRect().right);
    expect(await launch.evaluate(button => button.getBoundingClientRect().right)).toBeCloseTo(navRight, 0);
    await launch.focus();
    await page.keyboard.press('Enter');
    const card = page.getByRole('dialog', { name: 'Duel Channel: Ivy Vine · Start times' });
    await expect(card.getByRole('button', { name: '24h', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(card.getByRole('img', { name: /worldwide start times/ })).toBeVisible({ timeout: 20000 });
    await card.getByRole('button', { name: 'View as text' }).click();
    await expect(card.locator('caption')).toContainText('Global event · Start · 23 Sept 2026');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await expect(launch).toBeFocused();
    if (originalSection) await expect(activeJump.first()).toHaveText(originalSection);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the Obliteration launch actions follow scheduled CCB visibility', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await readOnly(page);
  await page.addInitScript(theme => localStorage.setItem('theme', theme), isMobile ? 'light' : 'dark');
  const start = Date.UTC(2026, 11, 2, 13);
  let serverTime = start;
  const setting: PageVisibilitySetting = {
    id: 'ccb', mode: 'scheduled', showAt: start + 500, hideAt: start + 1_000, revision: 1,
  };
  await page.route('**/api/page-visibility', route => route.fulfill({ json: publicPageVisibility([setting], serverTime) }));
  const firstVisibility = page.waitForResponse('**/api/page-visibility');
  await page.goto('/events/' + encodeURIComponent('Contingency Contract Obliteration'), { waitUntil: 'domcontentloaded' });
  await firstVisibility;

  const launch = page.getByRole('button', { name: 'Launch Time', exact: true });
  const battleplan = page.getByRole('link', { name: 'Open CCB Battleplan', exact: true });
  await expect(launch).toBeVisible();
  await expect(battleplan).toHaveCount(0);
  await launch.focus();

  serverTime = setting.showAt!;
  await expect(battleplan).toHaveAttribute('href', managedPages.ccb.href);
  await expect(launch).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  serverTime = setting.hideAt!;
  await expect(battleplan).toHaveCount(0);
  await expect(launch).toBeFocused();

  setting.mode = 'listed';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(battleplan).toBeVisible();
  await battleplan.click();
  await expect(page).toHaveURL(managedPages.ccb.href);
  await expect(page.getByRole('heading', { level: 1, name: 'Contingency Contract', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Battlefields', exact: true })).toBeVisible();
});
