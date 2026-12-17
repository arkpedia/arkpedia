import { expect, test } from '@playwright/test';

test('browsing the roster only loads the operator the reader activates', async ({ page }) => {
  const details: string[] = [];
  page.on('request', request => {
    // Next sends a separate HEAD for revalidation after an SSG navigation.
    if (request.method() !== 'GET') return;
    const path = new URL(request.url()).pathname;
    if (/^\/_next\/data\/[^/]+\/operators\/[^/]+\.json$/.test(path)) details.push(path);
  });
  await page.goto('/operators');
  const cards = page.locator('a.roster-card');
  const href = await cards.nth(2).getAttribute('href');
  // That card itself, not "the third card": an operator whose release the reader's clock
  // reaches can join the roster after load and move which card is third.
  const chosen = page.locator(`a.roster-card[href="${href}"]`);
  await cards.first().hover();
  await cards.nth(1).dispatchEvent('touchstart');
  await chosen.focus();
  expect(details).toEqual([]);
  await chosen.press('Enter');
  await expect(page).toHaveURL(href!);
  expect(details).toHaveLength(1);
  await page.goBack();
  await expect(chosen).toBeVisible();
});

test('a directory → operator → browser Back journey keeps the directory position', async ({ page }) => {
  await page.goto('/artists');
  const operator = page.locator('.credit-person').nth(20).locator('a.credit-op').first();
  await operator.scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => scrollY);
  expect(position).toBeGreaterThan(500);
  await operator.click();
  await expect(page).toHaveURL(/\/operators\//);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(100);
  await page.goBack();
  await expect(page).toHaveURL(/\/artists$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(position, -1);
  await expect(operator).toBeInViewport();
});

test('a lazily loaded event archive restores its later batches and scroll position on Back', async ({ page }) => {
  await page.goto('/schedule?past=1');
  await expect(page.getByRole('button', { name: 'Past', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const rows = page.locator('.events-row-main');
  for (let batch = 0; batch < 4 && await rows.count() <= 50; batch++) {
    const count = await rows.count();
    await rows.last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 900);
    await expect.poll(() => rows.count()).toBeGreaterThan(count);
  }
  const event = rows.nth(50);
  await event.scrollIntoViewIfNeeded();
  // A queued wheel update can make click() scroll the row again. Compare Back
  // with the position at the actual click, which is where the reader left it.
  const [position] = await Promise.all([
    page.evaluate(() => new Promise<number>(resolve => {
      window.addEventListener('click', () => resolve(scrollY), { capture: true, once: true });
    })),
    event.click(),
  ]);
  expect(position).toBeGreaterThan(500);
  await expect(page).toHaveURL(/\/events\//);
  await expect(page.locator('.event-detail-layout')).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(100);
  await page.goBack();
  await expect(page).toHaveURL(/\/schedule\?past=1/);
  await expect.poll(async () => Math.abs(await page.evaluate(() => scrollY) - position), { timeout: 10000 }).toBeLessThanOrEqual(8);
  await expect(event).toBeInViewport();
});
