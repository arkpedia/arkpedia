import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
});

for (const route of ['/recruitment', '/recruitment/popout']) {
  test(`recruitment operator previews preserve tags, focus and route on ${route}`, async ({ page }) => {
    const requests: string[] = [];
    page.on('request', request => { if (request.url().includes('/api/gacha-operator/')) requests.push(request.url()); });
    await page.goto(route);
    const statistics = page.getByRole('button', { name: 'No thanks', exact: true });
    if (await statistics.isVisible()) await statistics.click();
    await page.getByRole('button', { name: 'Robot', exact: true }).click();
    await expect(page.locator('.recruit-time')).toHaveText('3:50');
    const opener = page.getByRole('button', { name: 'View Lancet-2 details', exact: true });
    await expect(opener).toBeVisible();
    expect(requests).toEqual([]);
    const url = page.url();
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Lancet-2', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /^Stats/ })).toBeVisible();
    await expect(dialog.getByRole('img', { name: 'Lancet-2 base artwork' })).toHaveAttribute('src', /one-star-skins\/Lancet-2/);
    await expect(dialog.getByRole('img', { name: 'Lancet-2 base artwork' })).toHaveAttribute('loading', 'lazy');
    await expect(dialog.getByRole('link', { name: 'View operator page ↗' })).toHaveAttribute('href', '/operators/Lancet-2');
    expect(requests).toHaveLength(1);
    expect(page.url()).toBe(url);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
    await expect(page.getByRole('button', { name: 'Robot', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close operator preview' }).click();
    await expect(dialog).not.toBeVisible();
    await page.getByRole('button', { name: 'Clear tags', exact: true }).click();
    await page.getByRole('button', { name: 'Top Operator', exact: true }).click();
    await page.getByRole('button', { name: 'View Exusiai details', exact: true }).click();
    const sixStar = page.getByRole('dialog', { name: 'Exusiai', exact: true });
    await expect(sixStar.getByRole('heading', { name: /^Skills$/ })).toBeVisible();
    await expect(sixStar.getByRole('img', { name: 'Exusiai base artwork' })).toHaveAttribute('src', /six-star-skins\/Exusiai/);
    await page.keyboard.press('Escape');
    await expect(sixStar).not.toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the operator preview belongs to the recruitment always-on-top document', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'always-on-top is a desktop feature');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: {
      requestWindow: async () => window.open('about:blank', 'recruitment-pip-fixture', 'popup,width=480,height=760'), window: null,
    } });
  });
  await page.goto('/recruitment');
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Pop-out', exact: true }).click();
  const popup = await popupPromise;
  await popup.getByRole('button', { name: 'Robot', exact: true }).click();
  await expect(popup.locator('.recruit-time')).toHaveText('3:50');
  const help = popup.getByRole('button', { name: 'How recruitment works' });
  await help.click();
  await expect(popup.getByRole('region', { name: 'How recruitment works' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'How recruitment works' })).toHaveCount(0);
  await popup.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await help.press('Enter');
  await popup.keyboard.press('Tab');
  await expect(popup.getByRole('button', { name: 'Clear tags' })).toBeFocused();
  const opener = popup.getByRole('button', { name: 'View Lancet-2 details', exact: true });
  await opener.click();
  const dialog = popup.getByRole('dialog', { name: 'Lancet-2', exact: true });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await popup.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await popup.close();
});

for (const theme of ['dark', 'light']) {
  test(`recruitment explains tag loss and shows the timer for each target in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme);
    await page.goto('/recruitment');
    const help = page.getByRole('button', { name: 'How recruitment works' });
    await help.press('Enter');
    const guide = page.getByRole('region', { name: 'How recruitment works' });
    await expect(guide).toContainText('crossed-out');
    await expect(guide).toContainText('at least one must drop');
    await expect(guide).toContainText('PhonoR-0');
    await page.keyboard.press('Escape');
    await expect(guide).not.toBeVisible();
    await expect(help).toBeFocused();
    const tag = (name: string) => page.getByRole('button', { name, exact: true });
    await tag('Elemental').click();
    await expect(page.getByRole('button', { name: 'View PhonoR-0 details' })).toBeVisible();
    await expect(page.locator('.recruit-time')).toHaveText('3:50');
    await tag('Clear tags').click();
    await tag('Ranged').click();
    await page.getByRole('checkbox', { name: /Prioritize/ }).uncheck();
    await expect(page.locator('.recruit-time')).toHaveText(['9:00', '7:30', '3:50']);
    await expect(page.locator('.recruit-combo-range [title]')).toHaveText([/3–5★.*9:00/, /2★.*7:30/, /1★.*3:50/]);
    await tag('Clear tags').click();
    await tag('Starter').click();
    await expect(page.locator('.recruit-time')).toHaveText('7:30');
    await tag('Clear tags').click();
    await tag('Top Operator').click();
    await expect(page.locator('.recruit-time')).toHaveText('9:00');
    await page.getByRole('tab', { name: 'Guarantee cheat sheet' }).click();
    await expect(page.locator('.recruit-sheet-pairing').first()).toContainText('9:00');
    await expect(page.locator('.recruit-sheet-pairing').filter({ hasNotText: '9:00' })).toHaveCount(0);
    await help.click();
    await expect(guide).toContainText('Top Operator');
    await page.keyboard.press('Escape');
    await expect(help).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
