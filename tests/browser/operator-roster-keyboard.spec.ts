import { expect, test } from '@playwright/test';

/* The roster's tiles (pages/operators/index.tsx): arrow keys walk the grid by its displayed
   columns (lib/ui/gridArrows.ts), rendering the next batch when a key reaches past it, and a
   tile's class mark opens on keyboard focus, at once under reduced motion. */

test('roster arrows follow the displayed columns and keep the focused link clear of sticky controls', async ({ page }, info) => {
  await page.goto('/operators');
  const cards = page.locator('.roster-grid .roster-card');
  await expect(cards.nth(29)).toBeVisible();
  const columns = () => cards.evaluateAll(links =>
    links.findIndex(el => (el as HTMLElement).offsetTop !== (links[0] as HTMLElement).offsetTop));
  const move = async (key: string, index: number) => {
    await page.keyboard.press(key);
    await expect(cards.nth(index)).toBeFocused();
  };
  // The link is named by its visible name once: the portrait's alt is empty.
  const name = await cards.first().locator('.op-name').innerText();
  const [accessible] = (await cards.first().ariaSnapshot()).split('\n');
  expect(accessible.split(name)).toHaveLength(2);
  // ...and first: the class mark is hidden, its word read later in the tile's hint row.
  expect(accessible.startsWith(`- link "${name}`)).toBe(true);
  await cards.first().focus();
  await move('ArrowRight', 1);
  await move('Shift+ArrowRight', 1);
  await move('ArrowLeft', 0);
  await move('Tab', 1);
  await move('Shift+Tab', 0);
  await move('ArrowDown', await columns());
  await move('ArrowUp', 0);
  // The site's one focus ring (styles/core/shared.css), not a heavier roster-only one.
  await expect(cards.first()).toHaveCSS('outline-style', 'solid');
  await expect(cards.first()).toHaveCSS('outline-width', '2px');
  await page.setViewportSize(info.project.name === 'desktop' ? { width: 1024, height: 590 } : { width: 570, height: 530 });
  const stride = await columns();
  expect(stride).toBeGreaterThan(1);
  // Past the first batch of 30: the key renders the next batch before it moves.
  let i = 0;
  while (i < 31) {
    i += stride;
    await move('ArrowDown', i);
  }
  await move('ArrowUp', i - stride);
  await move('ArrowUp', i - 2 * stride);
  await expect.poll(() => cards.nth(i - 2 * stride).evaluate(card => {
    const bar = document.querySelector('.sticky-controls');
    const top = Math.max(...Array.from(document.querySelectorAll('.site-nav,.mobile-nav-bar'), nav => nav.getBoundingClientRect().bottom),
      bar?.getAttribute('data-sticky') === 'true' ? bar.getBoundingClientRect().bottom : 0);
    const rect = card.getBoundingClientRect();
    return rect.top >= top && rect.bottom <= innerHeight;
  })).toBe(true);
  const href = await cards.nth(i - 2 * stride).getAttribute('href');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new URL(href!, page.url()).href);
});

test('a portrait opens its name and class on focus with and without motion', async ({ page }) => {
  await page.goto('/operators');
  await expect(page.locator('.roster-grid .roster-card').nth(29)).toBeVisible();
  const card = page.locator('.roster-card').filter({ has: page.locator('.roster-plate') }).first();
  const image = card.locator('.avatar img');
  const mark = card.locator('.roster-plate');
  await expect(mark).toHaveCSS('clip-path', 'inset(calc(100% - 32px) calc(100% - 32px) 0px 0px)');
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    await card.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(card).toBeFocused();
    await expect(mark).toHaveCSS('clip-path', 'inset(0px)');
    if (reducedMotion === 'reduce') {
      await expect(image).toHaveCSS('scale', 'none');
      await expect(mark).toHaveCSS('transition-duration', '0s');
    } else {
      await expect(image).toHaveCSS('scale', '1.055');
    }
  }
});
