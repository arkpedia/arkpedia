import { expect, test, type Page } from '@playwright/test';

/*
 * The Beta label beside the wordmark brings out the Endministrator, who links to Arkpedia
 * Endfield (components/edition/EditionSwitch.tsx). The character stays ten seconds, held
 * while the reader is on it, and ducks back on Escape; the link goes to the other site
 * with the arrival hash its head script reads (lib/edition/editions.ts).
 */

const label = (page: Page) => page.locator('[data-edition-label]:visible').first();
const peek = (page: Page) => page.locator('[data-edition-peek]');

test('Beta brings out a link to Arkpedia Endfield, which goes away after ten seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/credits');
  // The phone bar keeps its brand plain; the drawer's switch is opened from the menu.
  if (test.info().project.name === 'mobile') await page.locator('.mobile-nav-menu-btn:visible').first().click();
  await expect(label(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(peek(page)).toHaveCount(0);

  await label(page).click();
  await expect(label(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(peek(page)).toBeVisible();
  await expect(peek(page)).toHaveAccessibleName('Switch to Arkpedia Endfield');
  const href = new URL(await peek(page).getAttribute('href') ?? '');
  expect(href.hash).toBe('#from-arknights');

  // A pointer that rests where Beta was does not hold the countdown: only one that moves onto it.
  await page.clock.runFor(9_000);
  await expect(peek(page)).toBeVisible();
  await page.clock.runFor(1_500);
  await expect(peek(page)).toHaveCount(0);
  await expect(label(page)).toHaveAttribute('aria-expanded', 'false');
});

test('from the keyboard the character takes focus, holds while focused, and Escape returns to Beta', async ({ page }) => {
  test.skip(test.info().project.name === 'mobile', 'the desktop bar');
  await page.clock.install();
  await page.goto('/credits');
  await label(page).focus();
  await page.keyboard.press('Enter');
  await expect(peek(page)).toBeFocused();
  await page.clock.runFor(12_000);
  await expect(peek(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(peek(page)).toHaveCount(0);
  await expect(label(page)).toBeFocused();
});
