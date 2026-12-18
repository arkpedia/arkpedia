import { expect, test } from '@playwright/test';

test('Endfield About and the footer link to the shared pages in this edition', async ({ page }, info) => {
  await page.goto('/endfield');
  const mobile = info.project.name === 'mobile';
  if (mobile) await page.locator('.mobile-nav-menu-btn:visible').click();
  else await page.locator('.site-nav [data-menu="About"]').click();
  const menu = page.locator(mobile ? '.mobile-nav-drawer-links' : '.site-nav-pop');
  for (const name of ['about', 'whats-new', 'credits', 'support', 'privacy', 'cookies']) {
    await expect(menu.locator(`a[href="/endfield/${name}"]`)).toBeVisible();
  }
  await menu.locator('a[href="/endfield/about"]').click();
  await expect(page.locator('h1')).toHaveText('About Arkpedia Endfield');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.arkpedia.net/endfield/about');
  await page.locator('.information-content a[href="/endfield/credits"]').click();
  await expect(page.locator('#credits-game + ul')).toContainText('EndfieldAssets');
  await page.locator('footer[data-site-footer] a[href="/endfield/privacy"]').click();
  await expect(page.locator('#rights a[href="/endfield/account"]')).toBeVisible();
  await expect(page.locator('.information-pages [aria-current="page"]')).toHaveAttribute('href', '/endfield/privacy');
  await page.locator('#rights a[href="/endfield/cookies"]').click();
  await expect(page.locator('h1')).toHaveText('Cookies & privacy choices');
  await expect(page.locator('html')).toHaveAttribute('data-edition', 'endfield');
  await expect(page.locator('.statistics-prompt')).toHaveCount(0);
});

test('first visit privacy choices stay in Endfield and apply to both editions', async ({ page }) => {
  await page.goto('/endfield/about');
  await page.evaluate(() => localStorage.removeItem('arkpedia:privacy:v1'));
  await page.reload();
  await page.locator('.media-choice-prompt a[href="/endfield/cookies"]').click();
  await expect(page.locator('h1')).toHaveText('Cookies & privacy choices');
  await expect(page.locator('.statistics-prompt')).toHaveCount(0);
  const media = page.getByRole('checkbox', { name: 'Allow external media' });
  await expect(media).not.toBeChecked();
  await media.check();
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    page.getByRole('button', { name: 'Save privacy choices' }).click(),
  ]);
  await expect(page).toHaveURL(/\/endfield\/cookies$/);
  await expect(media).toBeChecked();
  await page.goto('/cookies');
  await expect(media).toBeChecked();
  await page.getByRole('button', { name: 'Use necessary only' }).click();
  await expect(media).not.toBeChecked();
  await page.goto('/endfield/cookies');
  await expect(media).not.toBeChecked();
});
