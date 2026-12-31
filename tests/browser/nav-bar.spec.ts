import { expect, test } from '@playwright/test';

/*
 * The framed bar (styles/core/nav.css): capped at the page's 1040px, with about 1px of slack at
 * that cap, so search is a magnifier and Support its heart. The clock goes below 1100px and
 * the phone bar takes over below 901px. At every width it shows, nothing in it overlaps and no
 * link's label is clipped: the links clip their own labels instead of overflowing, so this is
 * the check that would see them squeezed.
 */

const WIDTHS = [1600, 1440, 1300, 1280, 1279, 1261, 1260, 1151, 1100, 1099, 1000, 960, 959, 901];

test('the bar fits at every width it shows, without a clipped label or an overlap', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'widths are set here');
  await page.goto('/schedule');
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.site-nav .site-brand-text')).toBeVisible();
    const measured = await page.evaluate(() => {
      const items = [...document.querySelector('.site-nav-inner')!.children]
        .filter((el) => getComputedStyle(el).display !== 'none')
        .map((el) => { const box = el.getBoundingClientRect(); return { name: el.className.split(' ')[0], left: box.left, right: box.right }; });
      const overlaps = items.slice(1).filter((item, i) => item.left < items[i].right - 0.5).map((item) => item.name);
      const clipped = [...document.querySelectorAll('.site-nav-links > *, .site-nav-link, .site-nav-menu-label')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent?.trim());
      const links = document.querySelector('.site-nav-links')!;
      const inner = document.querySelector('.site-nav-inner')!;
      const padding = parseFloat(getComputedStyle(inner).paddingRight);
      return { overlaps, clipped, overflow: links.scrollWidth > links.clientWidth + 1, right: items.at(-1)!.right, end: inner.getBoundingClientRect().right - padding };
    });
    expect(measured, `${width}px`).toMatchObject({ overlaps: [], clipped: [], overflow: false });
    expect(measured.right, `${width}px: the controls end inside the frame`).toBeLessThanOrEqual(measured.end + 0.5);
  }
});

test('the Arknights home wordmark and game switch share the phone bar with four touch targets', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone navigation');
  await page.goto('/credits');
  await page.evaluate(() => document.fonts.ready);
  const bar = page.locator('.mobile-nav-bar');
  for (const width of [320, 360, 390, 416, 600, 601]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(bar.locator('a.site-brand .site-brand-text')).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Arknights', exact: true })).toBeVisible();
    const targets = await bar.locator('.mobile-nav-menu-btn, .header-utility-actions button:visible').evaluateAll(buttons =>
      buttons.map(el => el.getBoundingClientRect()).filter(rect => rect.width >= 44 && rect.right <= innerWidth).length);
    expect(targets, width + 'px').toBe(4);
  }
});

test('translated menus keep short labels intact beside the game subtitle', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop navigation');
  for (const language of ['ru', 'es']) {
    await page.goto('/credits?lang=' + language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1440, 1280, 1100, 901]) {
      await page.setViewportSize({ width, height: 900 });
      const clipped = await page.locator('.site-nav-menu-label').evaluateAll(labels =>
        labels.filter(el => el.textContent!.length <= 8 && el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
      expect(clipped, `${language} at ${width}px`).toEqual([]);
      expect(await page.locator('.site-nav-links').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test('the clock goes below 1100px and the phone bar takes over below 901px', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'widths are set here');
  await page.goto('/schedule');
  const state = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    return page.evaluate(() => ({
      clock: getComputedStyle(document.querySelector('.site-nav .site-nav-clock')!).display !== 'none',
      bar: getComputedStyle(document.querySelector('.site-nav')!).display !== 'none',
    }));
  };
  expect(await state(1100)).toEqual({ clock: true, bar: true });
  expect(await state(1099)).toEqual({ clock: false, bar: true });
  expect((await state(900)).bar).toBe(false);
  await expect(page.locator('.mobile-nav-bar')).toBeVisible();
});

test('the "/" key beside the search takes only the room the menus leave', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'widths are set here');
  const trigger = page.locator('.site-nav .site-search-trigger');
  // Is the key drawn inside the button, and what do the menus and the utilities get with it and without it?
  const measure = () => page.evaluate(() => {
    const button = document.querySelector('.site-nav .site-search-trigger')!;
    const key = button.querySelector('kbd')!;
    const box = button.getBoundingClientRect();
    const keyBox = key.getBoundingClientRect();
    const menus = () => [...document.querySelectorAll('.site-nav-links > *')].map((el) => Math.round(el.getBoundingClientRect().width));
    const shown = getComputedStyle(key).display !== 'none' && keyBox.bottom <= box.bottom;
    const withKey = menus();
    key.style.display = 'none';
    const without = menus();
    key.style.display = '';
    return { shown, height: box.height, width: Math.round(box.width), withKey, without };
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/schedule');
  await expect(trigger).toBeVisible();
  const english = await measure();
  expect(english).toMatchObject({ shown: true, height: 36, withKey: english.without });
  await page.setViewportSize({ width: 1279, height: 900 });
  expect(await measure()).toMatchObject({ shown: false, width: 36, height: 36 });
  // At 1300px translated menus regain their chevrons, leaving room for only the magnifier.
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.goto('/schedule?lang=ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.evaluate(() => document.fonts.ready);
  const long = await measure();
  // It may keep the few pixels the menus leave over, short of the key's room.
  expect(long).toMatchObject({ shown: false, height: 36, withKey: long.without });
  expect(long.width).toBeGreaterThanOrEqual(36);
  expect(long.width).toBeLessThan(english.width);
});

test('About groups site information and Support', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the desktop bar');
  await page.goto('/schedule');
  await page.locator('.site-nav').getByRole('button', { name: 'About', exact: true }).click();
  await expect(page.locator('.site-nav-pop').getByRole('link', { name: 'Support', exact: true })).toHaveAttribute('href', '/support');
  await expect(page.locator('.site-nav-pop').getByRole('link', { name: /^What's new/ })).toHaveAttribute('href', "/whats-new");
});

test('long menus stay reachable in a short window and close before header utilities open', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets desktop and phone viewports itself');
  await page.setViewportSize({ width: 1100, height: 320 });
  await page.goto('/schedule');
  await page.locator('.site-nav').getByRole('button', { name: 'Database', exact: true }).click();
  const last = page.locator('.site-nav-pop').getByRole('link', { name: 'Voice Actors', exact: true });
  await last.scrollIntoViewIfNeeded();
  const box = await last.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(320);
  await page.locator('.site-nav').getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('.site-nav-menu .site-nav-pop')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Settings', exact: true })).toBeVisible();
  // The menu opens on the game server, its first choice (the Endfield site's Settings layout).
  const settings = page.getByRole('region', { name: 'Settings', exact: true });
  const servers = settings.getByRole('group', { name: 'Game server' }).getByRole('button');
  await expect(servers).toHaveText([/^Global/, /^Japan/, /^Korea/]);
  await expect(servers.nth(0)).toBeFocused();
  await expect(page.getByRole('checkbox', { name: 'Event Music', exact: true })).toBeDisabled();
  for (const index of [1, 2]) {
    await page.keyboard.press('Tab');
    await expect(servers.nth(index)).toBeFocused();
  }
  for (const name of ['Top bar', 'Left sidebar', /Switch to (light|dark) mode/, 'System', 'Reduced']) {
    await page.keyboard.press('Tab');
    await expect(settings.getByRole('button', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: 'Use original visualizer waves' })).toBeFocused();
  // Account and data close the menu's tab order.
  for (const name of ['Import / export', 'Account settings', 'Privacy choices']) {
    await page.keyboard.press('Tab');
    await expect(settings.getByRole(name === 'Privacy choices' ? 'link' : 'button', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(page.locator('.site-nav .site-nav-clock button')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.site-nav .profile-avatar-trigger')).toBeFocused();
  await expect(page.getByRole('region', { name: 'Settings', exact: true })).toHaveCount(0);
  await page.locator('.site-nav').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('region', { name: 'Settings', exact: true })).toHaveCount(0);
});

/* Schedule is a menu of its two views (the owner, 2026-10-29), not a link with tabs on the
   page: the menu names both, lights the one showing, and picking one switches the page. */
test('Schedule is a menu of Events and Calendar, lit by the view showing', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the phone bar has the drawer instead');
  await page.goto('/schedule');
  await expect(page.getByRole('tablist', { name: 'Schedule view' })).toHaveCount(0);
  const trigger = page.locator('[data-menu="schedule"]');
  await expect(trigger.locator('.site-nav-icon')).toHaveCount(0);
  await expect(trigger.locator('.site-nav-chev')).toBeVisible();
  await expect(trigger).toHaveClass(/\bactive\b/);
  await trigger.click();
  const menu = page.locator('#site-nav-schedule');
  await expect(menu.getByRole('link')).toHaveText(['Events', 'Calendar']);
  await expect(menu.getByRole('link', { name: 'Events' })).toHaveClass(/\bactive\b/);
  await menu.getByRole('link', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/\/schedule\?view=calendar$/);
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
  await trigger.click();
  await expect(menu.getByRole('link', { name: 'Calendar' })).toHaveClass(/\bactive\b/);
  await expect(menu.getByRole('link', { name: 'Events' })).not.toHaveClass(/\bactive\b/);
  await menu.getByRole('link', { name: 'Events' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(page.getByRole('heading', { name: 'Events', level: 1 })).toBeVisible();
  // Elsewhere neither is lit, and the menu is not.
  await page.goto('/farming');
  await expect(trigger).not.toHaveClass(/\bactive\b/);
});

test('desktop layout and motion persist without replacing the mobile drawer', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'switches viewports itself');
  await page.goto('/schedule');
  const bar = page.locator('.site-nav');
  const settings = bar.getByRole('button', { name: 'Settings', exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await settings.click();
  await button('Reduced').click();
  await button('Left sidebar').click();
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-ambient', 'off');
  await expect(button('Expand navigation')).toBeVisible();
  await expect(page.locator('.site-nav-spacer')).toBeHidden();
  await button('Database').click();
  await expect(bar.getByRole('link', { name: 'Operators', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('Database')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button('Expand navigation')).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar).toBeHidden();
  await expect(page.locator('.mobile-nav-menu-btn')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await button('Expand navigation').click();
  await settings.click();
  await button('Top bar').click();
  await button('System').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-ambient', 'off');
  await expect(page.locator('.site-nav-spacer')).toBeVisible();
  await expect(button('Expand navigation')).toBeHidden();
});
