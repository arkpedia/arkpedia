import { expect, test, type Locator, type Page } from '@playwright/test';

/*
 * The Arknights subtitle beside the wordmark brings out the Endministrator, who links to Arkpedia
 * Endfield (components/edition/EditionSwitch.tsx). The character stays ten seconds, held
 * while the reader is on it, and ducks back on Escape; the link goes to the other edition
 * with the arrival hash that page's head script reads (lib/edition/editions.ts).
 */

const label = (page: Page) => page.locator('[data-edition-label]:visible').first();
const peek = (page: Page) => page.locator('[data-edition-peek]');

test('Arknights brings out a link to Arkpedia Endfield, which goes away after ten seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/credits');
  await expect(label(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(peek(page)).toHaveCount(0);

  await label(page).click();
  await expect(label(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(peek(page)).toBeVisible();
  await expect(peek(page)).toHaveAccessibleName('Switch to Arkpedia Endfield');
  await expect(peek(page)).toHaveAttribute('href', '/endfield#from-arknights');

  // A pointer that rests over the game name does not hold the countdown: only one that moves onto it.
  await page.clock.runFor(9_000);
  await expect(peek(page)).toBeVisible();
  await page.clock.runFor(1_500);
  await expect(peek(page)).toHaveCount(0);
  await expect(label(page)).toHaveAttribute('aria-expanded', 'false');
});

test('from the keyboard the character takes focus, holds while focused, and Escape returns to Arknights', async ({ page }) => {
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

for (const game of [
  { name: 'Arknights', status: 'Beta', path: '/credits', home: '/', mascot: 'Endministrator', bubble: 'Endfield?' },
  { name: 'Endfield', status: 'Alpha', path: '/endfield', home: '/endfield', mascot: 'The Doctor', bubble: 'Arknights?' },
]) {
  test(`${game.name} opens the character from the game name, keeping home and status separate`, async ({ page }, info) => {
    const mobile = info.project.name === 'mobile';
    const backToName = async (name: Locator) => {
      await name.press('Enter');
      await expect(peek(page)).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(peek(page)).toHaveCount(0);
      await expect(name).toBeFocused();
      await expect(name).toHaveCSS('opacity', '1');
    };
    await page.goto(game.path);
    const bar = page.locator(mobile ? '.mobile-nav-bar' : '.site-nav');
    const trigger = bar.getByRole('button', { name: game.name, exact: true });
    await expect(bar.locator('a.site-brand')).toHaveAttribute('href', game.home);
    // Both the brand and the label affect the switch's position. The font
    // set can be ready before the first layout has requested either face.
    await trigger.evaluate(async el => {
      await Promise.all([el, el.parentElement!.querySelector('.site-brand-text')!].map(node => {
        const font = getComputedStyle(node);
        return document.fonts.load(`${font.fontWeight} ${font.fontSize} ${font.fontFamily}`, node.textContent!);
      }));
      await document.fonts.ready;
    });
    const before = await trigger.boundingBox();
    await trigger.click();
    await expect(peek(page).getByRole('img')).toHaveAttribute('alt', game.mascot);
    await expect(peek(page)).toHaveText(game.bubble);
    expect(await trigger.boundingBox()).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(peek(page)).toHaveCount(0);

    await page.setViewportSize({ width: mobile ? 360 : 901, height: 800 });
    await backToName(trigger);
    if (mobile) await bar.locator('.mobile-nav-menu-btn').click();
    else await page.setViewportSize({ width: 1440, height: 900 });
    const header = mobile ? page.getByRole('dialog') : bar;
    const status = header.getByText(game.status, { exact: true });
    await expect(status).toBeVisible();
    await status.click();
    await expect(peek(page)).toHaveCount(0);
    const subtitle = header.getByRole('button', { name: game.name, exact: true });
    if (game.name === 'Arknights') {
      const emblem = subtitle.locator('[data-glyph="brand"]');
      await expect(emblem).toBeVisible();
      await expect(emblem).toHaveCSS('mask-image', /Rhodes%20Island\.webp/);
      await expect(emblem).toHaveCSS('mask-mode', 'luminance');
      await expect(emblem).toHaveCSS('width', '19px');
      await expect(emblem).toHaveCSS('height', '19px');
    }
    await backToName(subtitle);
    await subtitle.press('Enter');
    await expect(peek(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(peek(page)).toHaveCount(0);
    await expect(subtitle).toBeFocused();
    if (mobile) {
      await page.keyboard.press('Escape');
      await expect(header).toBeHidden();
    }
  });
}

test('the Endministrator stays clear of the home link and first desktop menu', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'compact desktop bar');
  await page.goto('/credits');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [901, 960, 1100, 1190]) {
    await page.setViewportSize({ width, height: 800 });
    await label(page).press('Enter');
    await expect(peek(page)).toBeFocused();
    const [home, character, firstMenu] = await Promise.all([
      page.locator('.site-nav .site-brand'), peek(page), page.locator('.site-nav-trigger').first(),
    ].map(el => el.boundingBox()));
    expect(character!.x).toBeGreaterThan(home!.x + home!.width);
    expect(character!.x + character!.width).toBeLessThan(firstMenu!.x);
    await page.keyboard.press('Escape');
    await expect(peek(page)).toHaveCount(0);
  }
});
