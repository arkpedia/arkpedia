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

test('the server error page asks for the address that failed again, in the same document, and lists where to carry on', async ({ page, request }) => {
  // The first answer for /support is the 500 page, as a failed render is served.
  const failed = await (await request.get('/500')).text();
  await page.route((url) => url.pathname === '/support', (route) => route.request().isNavigationRequest()
    ? route.fulfill({ status: 500, contentType: 'text/html', body: failed })
    : route.continue());
  expect((await page.goto('/support'))?.status()).toBe(500);
  await expect(page.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Where to go instead' }).getByRole('link')).toHaveCount(4);
  await page.evaluate(() => { (window as unknown as { kept?: boolean }).kept = true; });
  // Before the page wakes a press does nothing, so press until it answers.
  await expect(async () => {
    await page.locator('main').getByRole('button', { name: 'Try again' }).click({ timeout: 1000 });
    await expect(page.getByRole('heading', { level: 1, name: 'Something went wrong' })).toHaveCount(0, { timeout: 5000 });
  }).toPass();
  await expect(page).toHaveURL(/\/support$/);
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
});

for (const { name, address, data } of [
  { name: 'is still failing', address: '/operators/Exusiai', data: 500 },
  { name: 'has a #hash', address: '/operators/Exusiai#skills', data: 200 },
]) {
  test(`the server error page loads the address whole when it ${name}`, async ({ page, request }) => {
    const failed = await (await request.get('/500')).text();
    let documents = 0;
    await page.route((url) => url.pathname === '/operators/Exusiai', (route) => {
      if (!route.request().isNavigationRequest()) return route.continue();
      documents += 1;
      return route.fulfill({ status: 500, contentType: 'text/html', body: failed });
    });
    if (data === 500) await page.route((url) => url.pathname.startsWith('/_next/data/') && url.pathname.includes('Exusiai'), (route) => route.fulfill({ status: 500, body: '{}' }));
    await page.goto(address);
    expect(documents).toBe(1);
    await expect(async () => {
      await page.locator('main').getByRole('button', { name: 'Try again' }).click({ timeout: 1000 });
      await expect.poll(() => documents, { timeout: 5000 }).toBeGreaterThan(1);
    }).toPass();
    await expect(page.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeVisible();
  });
}
