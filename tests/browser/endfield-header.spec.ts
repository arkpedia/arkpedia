import { expect, test } from '@playwright/test';

test('Endfield fits the profile button alongside the game switch and header controls', async ({ page }, info) => {
  await page.goto('/endfield');
  await page.evaluate(() => document.fonts.ready);
  const mobile = info.project.name === 'mobile';
  const bar = page.locator(mobile ? '.mobile-nav-bar' : '.site-nav-inner');
  for (const width of mobile ? [320, 390, 445, 466, 601, 900] : [901, 960, 1000, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 830 });
    await expect(bar.locator('.profile-avatar-trigger')).toBeInViewport();
    await expect(bar.getByRole('button', { name: 'Endfield', exact: true })).toBeVisible();
    const clipped = await bar.evaluate(el => [...el.querySelectorAll('button, a, .site-nav-menu-label')]
      .filter(item => item.scrollWidth > item.clientWidth + 1 || item.getBoundingClientRect().right > innerWidth)
      .map(item => item.textContent));
    expect(clipped, width + 'px').toEqual([]);
  }
});

test('Endfield settings use Zhuang Fangyi, keep the Endfield server and share the visualizer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/endfield');
  const open = page.getByRole('button', { name: 'Settings', exact: true });
  const menu = page.getByRole('region', { name: 'Settings' });
  await open.click();
  await menu.getByRole('button', { name: /^Asia/ }).click();
  await expect(menu).toContainText('UTC+8');
  const mode = menu.getByRole('button', { name: 'Switch to light theme' });
  await expect(mode.locator('img')).toHaveAttribute('src', /Zhuang(?:%20| )Fangyi\.webp/);
  await mode.click();
  await expect(menu.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Privacy choices' })).toHaveAttribute('href', '/endfield/cookies');
  await expect(menu.getByRole('button', { name: 'Account settings' })).toBeVisible();
  await expect(menu.getByRole('checkbox', { name: 'Event Music' })).toHaveCount(0);
  const waves = menu.getByRole('checkbox', { name: 'Use original visualizer waves' });
  const before = await waves.isChecked();
  await waves.click();
  await page.goto('/credits');
  await open.click();
  await expect(waves).toBeChecked({ checked: !before });
  await expect(menu.getByRole('button', { name: /^Global/ })).toBeVisible();
});

for (const theme of ['light', 'dark']) test('text selection uses the edition palette in ' + theme, async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('theme', value), theme);
  for (const path of ['/credits', '/endfield/credits']) {
    await page.goto(path);
    const text = page.locator('.credits-intro');
    await expect(text).toBeVisible();
    await expect(text).toHaveCSS('user-select', 'text');
    await expect.poll(() => text.evaluate(el => {
      const selection = window.getSelection()!;
      selection.selectAllChildren(el);
      const paint = getComputedStyle(el, '::selection');
      // Compare computed colours, whatever notation the theme tokens use.
      const probe = document.createElement('span');
      probe.style.cssText = 'color:var(--teal-ink);background-color:var(--teal-fill)';
      el.append(probe);
      const palette = getComputedStyle(probe);
      const matches = paint.color === palette.color && paint.backgroundColor === palette.backgroundColor;
      probe.remove();
      return { selected: selection.toString().length > 0, matches };
    })).toEqual({ selected: true, matches: true });
  }
});
