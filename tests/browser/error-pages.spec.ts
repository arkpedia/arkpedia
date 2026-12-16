import { expect, test } from '@playwright/test';

/* The 404 and 500 pages (components/errors/ErrorScreen.tsx). page-bounds.spec.ts checks the
   404 in both themes. */

test('a missing address offers search for what was asked, and its words move nothing under them', async ({ page }) => {
  const response = await page.goto('/events/a-really-long-address-that-goes-on-and-on');
  expect(response?.status()).toBe(404);
  const action = page.locator('main').getByRole('link', { name: /^Search for “a really long/ });
  await expect(action).toHaveAttribute('href', '/search?s=a+really+long+address+that+goes+on+and+on');
  const places = page.getByRole('navigation', { name: 'Where to go instead' }).getByRole('link');
  await expect(places).toHaveCount(4);
  await expect(places.first()).toHaveAttribute('href', '/operators');
  // The static page says only "Search" there; the panel and the list under it keep their places.
  const moved = await action.evaluate((link) => {
    const boxes = () => [...document.querySelectorAll('main .panel, main h2, [data-place-row]')].map((el) => { const box = el.getBoundingClientRect(); return [box.top, box.height]; });
    const label = link.querySelector('span')!;
    const guessed = boxes();
    const words = label.textContent;
    label.textContent = 'Search';
    const plain = boxes();
    label.textContent = words;
    return { guessed, plain };
  });
  expect(moved.guessed).toEqual(moved.plain);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('the server error page reloads, and lists where to carry on', async ({ page }) => {
  await page.goto('/500');
  await expect(page.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Where to go instead' }).getByRole('link')).toHaveCount(4);
  const reload = page.locator('main').getByRole('button', { name: 'Try again' });
  // Before the page wakes a press does nothing, so press until it reloads.
  await page.evaluate(() => { (window as unknown as { before?: boolean }).before = true; });
  await expect(async () => {
    await reload.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { before?: boolean }).before), { timeout: 2000 }).toBeUndefined();
  }).toPass();
});
