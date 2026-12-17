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

test('a card opens its class word and branch on focus, with and without motion', async ({ page }) => {
  await page.goto('/operators');
  await expect(page.locator('.roster-grid .roster-card').nth(29)).toBeVisible();
  const card = page.locator('.roster-card').filter({ has: page.locator('.op-card-class-word') }).first();
  const image = card.locator('.op-card-art img').last();
  const word = card.locator('.op-card-class-word'), branch = card.locator('.op-card-branch');
  await expect(card.locator('.op-name')).toBeVisible();
  await expect(word).toHaveCSS('clip-path', 'inset(0px 100% 0px 0px)');
  await expect(branch).toHaveCSS('opacity', '0');
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    await card.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(card).toBeFocused();
    await expect(word).toHaveCSS('clip-path', 'inset(0px)');
    await expect(branch).toHaveCSS('opacity', '1');
    if (reducedMotion === 'reduce') {
      await expect(image).toHaveCSS('scale', 'none');
      await expect(word).toHaveCSS('transition-duration', '0s');
    } else {
      await expect(image).toHaveCSS('scale', '1.055');
    }
  }
});

test('every card has the same foot, and a long name is set smaller to stay in it', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/operators?q=the');
    await expect(page.locator('.op-card', { hasText: 'Skadi the Corrupting Heart' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const cards = await page.locator('.op-card').evaluateAll(els => els.map(el => {
      const name = el.querySelector<HTMLElement>('.op-card-name')!, text = name.firstElementChild as HTMLElement;
      return { foot: el.querySelector<HTMLElement>('.op-card-foot')!.offsetHeight, fits: text.offsetWidth <= name.offsetWidth && text.offsetHeight <= name.offsetHeight + 1 };
    }));
    expect(new Set(cards.map(card => card.foot)).size).toBe(1);
    expect(cards.every(card => card.fits)).toBe(true);
  }
});
