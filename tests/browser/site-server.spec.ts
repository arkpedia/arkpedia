import { expect, test } from '@playwright/test';

// The reset label in the nav switches the whole site's server (lib/time/siteServer.ts).
test('the reset label steps the site through Global, Japan and Korea, and the choice survives a reload', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile) await page.getByRole('button', { name: 'Open navigation menu', exact: true }).click();
  const button = page.locator('.site-nav-clock-server:visible').first();
  await expect(button).toHaveText(/^EN (Reset|RST)$/);
  await button.click();
  await expect(button).toHaveText(/^JP (Reset|RST)$/);
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
  // The phone clock now lives in the drawer; changing region keeps that drawer open.
  await expect(page.locator('.mobile-nav-drawer.open')).toHaveCount(isMobile ? 1 : 0);
  await button.click();
  await expect(button).toHaveText(/^KR (Reset|RST)$/);
  await page.reload();
  if (isMobile) await page.getByRole('button', { name: 'Open navigation menu', exact: true }).click();
  await expect(page.locator('.site-nav-clock-server:visible').first()).toHaveText(/^KR (Reset|RST)$/);
  await page.locator('.site-nav-clock-server:visible').first().click();
  await expect(page.locator('.site-nav-clock-server:visible').first()).toHaveText(/^EN (Reset|RST)$/);
  await expect(page.locator('html')).not.toHaveAttribute('data-site-server', /./);
});

// Settings says the same choice in words. It is its own setting: the language does not move it.
test('Settings offers the game server, apart from the language', async ({ page }) => {
  await page.goto('/?lang=ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  // A Japanese reader is still on Global until they say otherwise.
  await expect(page.locator('html')).not.toHaveAttribute('data-site-server', /./);
  await page.getByRole('button', { name: '設定', exact: true }).click();
  const servers = page.locator('.site-server-options:visible');
  // Each choice names its server over its UTC offset.
  await expect(servers.getByRole('button')).toHaveText([/^グローバルUTC−7$/, /^日本UTC\+9$/, /^韓国UTC\+9$/]);
  await expect(servers.getByRole('button', { name: 'グローバル' })).toHaveAttribute('aria-pressed', 'true');
  // Each choice says its own server's reset.
  await expect(servers.getByRole('button', { name: '日本' })).toHaveAttribute('title', /04:00.*UTC\+9/);
  // The menu holds its choices without a scroll: the language choice sits under this one.
  expect(await servers.evaluate(group => { const menu = group.parentElement!; return menu.scrollHeight <= menu.clientHeight + 1; })).toBe(true);
  await servers.getByRole('button', { name: '日本' }).click();
  await expect(servers.getByRole('button', { name: '日本' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
  // The server moved; the language did not.
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-site-server', 'jp');
});
