import { expect, test } from '@playwright/test';
import { homePreviewCatalogue } from '../../lib/home/previews';
import { waitForHydration } from './census-routes';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

for (const mode of ['light', 'dark']) {
  test(`Home Screen mixes independent choices and restores a shared preview (${mode})`, async ({ page }) => {
    test.setTimeout(90_000);
    // Keep HTTP caching enabled. Playwright routing disables it, masking early image loads.
    await page.addInitScript(theme => localStorage.setItem('theme', theme), mode);
    await page.goto('/home-screen');
    await waitForHydration(page, 15_000);
    const viewport = page.locator('.event-persona-viewport');
    await expect(viewport).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(viewport).toBeVisible({ timeout: 20_000 });
    const catalogue = homePreviewCatalogue();
    const radio = (value: string) => page.locator(`input[type="radio"][value="${value}"]`);
    const pick = (value: string) => page.locator('label').filter({ has: radio(value) }).click();
    await expect(radio(catalogue.defaultBackgroundId)).toBeChecked();
    await expect(radio(catalogue.defaultThemeId)).toBeChecked();
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(catalogue.backgrounds.length + catalogue.themes.length + 1);

    await pick('bg_siesta_1');
    await expect(radio(catalogue.defaultThemeId)).toBeChecked();
    await pick('tm_hunter_1');
    await expect(radio('bg_siesta_1')).toBeChecked();
    const selection = () => Object.fromEntries(new URL(page.url()).searchParams);
    await expect.poll(selection).toMatchObject({ background: 'bg_siesta_1', theme: 'tm_hunter_1' });
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (url: string) => { document.body.dataset.copiedUrl = url; } },
      });
    });
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-copied-url', page.url());
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(radio('bg_siesta_1')).toBeChecked();
    await expect(radio('tm_hunter_1')).toBeChecked();
    const background = page.locator('.event-scene-background');
    const hud = page.getByRole('region', { name: 'Hunt home screen', exact: true });
    await expect(background).toHaveAttribute('src', /bg_siesta_1\/background\.webp/);
    await expect(hud.getByAltText('Violet Mizutsune Orchid')).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

    const full = page.getByRole('button', { name: 'Full screen', exact: true });
    await full.click();
    const dialog = page.locator('dialog.event-scene-dialog[open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('region', { name: 'Hunt home screen' })).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press('Escape');
    await expect(full).toBeFocused();
    await pick('none');
    await expect.poll(selection).toMatchObject({ background: 'bg_siesta_1', theme: 'none' });
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(radio('none')).toBeChecked();
    await expect(background).toBeVisible();
    await expect(page.locator('.event-persona-viewport')).toHaveCount(0);
  });
}

test('Dungeon Sanity backdrop animates, respects reduced motion and follows the active player', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home-screen?theme=tm_dungeon_1');
  const pot = page.locator('canvas[data-spine="looping"]');
  await expect(pot).toBeVisible({ timeout: 20_000 });
  const pose = () => pot.evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 0;
    for (const byte of pixels) hash = (Math.imul(hash, 31) + byte) | 0;
    return hash;
  });
  const still = await pose();
  expect(still).not.toBe(0);
  await pot.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await pose()).toBe(still);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(pose).not.toBe(still);
  const playing = await pose();
  await expect.poll(pose).not.toBe(playing);

  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  const dialog = page.locator('dialog.event-scene-dialog[open]');
  await expect(dialog.locator(pot)).toBeVisible({ timeout: 20_000 });
  await expect(pot).toHaveCount(1);
  await expect(dialog.locator('[data-value="sanity"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('main').locator(pot)).toBeVisible({ timeout: 20_000 });
  await page.locator('input[value="none"]').click();
  await expect(pot).toHaveCount(0);
});

test('Dungeon keeps its static Sanity backdrop if the animation cannot load', async ({ page }) => {
  const path = '/event-preview/tm_dungeon_1/sanity-spine.json';
  await page.route(url => url.pathname === path, route => route.fulfill({ status: 404, body: 'missing' }));
  const blocked = page.waitForResponse(response => response.url().endsWith(path));
  await page.goto('/home-screen?theme=tm_dungeon_1');
  expect((await blocked).status()).toBe(404);
  const still = page.locator('img[src$="/sanity-spine-still.webp"]');
  await expect(still).toBeVisible();
  await expect.poll(() => still.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('[data-value="sanity"]')).toBeVisible();
  await expect(page.locator('canvas[data-spine="looping"]')).toHaveCount(0);
});

test('home picker shows whole rows and fresh theme strips through the last choice', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await page.goto('/home-screen');
  await waitForHydration(page, 15_000);
  const lists = page.getByRole('main').getByRole('radiogroup');
  await expect(lists).toHaveCount(2);
  const themes = lists.last();
  const strips = themes.locator('img');
  await expect(strips).toHaveCount(homePreviewCatalogue().themes.length);
  // The old unversioned URLs may still have immutable button art in browser caches.
  expect(await strips.evaluateAll(images => images.filter(image =>
    /^\/home-screen\/tm_[^/]+\.webp$/.test(new URL((image as HTMLImageElement).src).pathname)).length)).toBe(0);

  const viewports = isMobile
    ? [[390, 844], [430, 932], [320, 640]]
    : [[1440, 900], [1200, 720], [852, 900], [801, 900]];
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.fonts.ready);
    for (const position of [0, .4, 1]) {
      await lists.evaluateAll((grids, ratio) => grids.forEach(grid => { grid.scrollTop = ratio * grid.scrollHeight; }), position);
      await expect.poll(() => lists.evaluateAll(grids => grids.flatMap(grid => {
        const box = grid.getBoundingClientRect();
        const labels = [...grid.querySelectorAll('label')];
        const visible = labels.filter(label => {
          const rect = label.getBoundingClientRect();
          return rect.bottom > box.top + 1 && rect.top < box.bottom - 1;
        });
        const issues: string[] = [];
        if (visible.length < 3 || visible.length > 4 || new Set(visible.map(label => label.offsetLeft)).size !== 2
          || new Set(visible.map(label => label.offsetTop)).size !== 2) issues.push('Expected two rows of two columns');
        const music = document.querySelector('.music-player.collapsed')?.getBoundingClientRect();
        const picker = grid.parentElement!.getBoundingClientRect();
        if (music && picker.right > music.left && picker.bottom > music.top && picker.top < music.bottom) {
          issues.push('Music player covers picker');
        }
        const labelOffsets = new Set<number>();
        for (const label of visible) {
          const rect = label.getBoundingClientRect();
          const caption = label.querySelector('span')!;
          labelOffsets.add(Math.round(caption.getBoundingClientRect().top - rect.top));
          const image = label.querySelector('img');
          if (image && image.clientHeight < 40) issues.push('Artwork too short');
          if (getComputedStyle(caption).alignItems !== 'center') issues.push('Caption not centered');
          if (rect.top < box.top - 1 || rect.bottom > box.bottom + 1
            || caption.scrollHeight > caption.clientHeight || caption.scrollWidth > caption.clientWidth) {
            issues.push(label.innerText);
          }
        }
        if (labelOffsets.size !== 1) issues.push('Misaligned captions');
        return issues;
      })), { message: `Picker at ${width}px, scroll fraction ${position}` }).toEqual([]);
    }
    if (height === 640) await themes.locator('label').last().scrollIntoViewIfNeeded();
    await expect(themes.locator('label').last()).toBeInViewport();
    for (const id of ['tm_sanrio_1', 'tm_volcano_1', 'tm_p3r_1']) {
      const image = themes.locator(`label:has(input[value="${id}"]) img`);
      await expect(image).toHaveCSS('object-fit', 'contain');
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([288, 96]);
    }
  }
});

test('home picker arrows page the gallery without changing the preview or losing focus', async ({ page }) => {
  await page.goto('/home-screen');
  await waitForHydration(page, 15_000);
  const list = page.getByRole('radiogroup', { name: 'UI theme' });
  const up = page.getByRole('button', { name: 'Scroll back through UI theme' });
  const down = page.getByRole('button', { name: 'Scroll on through UI theme' });
  await expect(up).toHaveAttribute('aria-controls', (await list.getAttribute('id'))!);
  await expect(up).toBeDisabled();
  await expect(down).toBeEnabled();
  const selected = list.locator('input:checked');
  const first = await selected.inputValue();
  await down.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => list.evaluate(grid => Math.abs(grid.querySelectorAll('label')[4].offsetTop - grid.scrollTop)))
    .toBeLessThanOrEqual(1);
  await expect(up).toBeEnabled();
  await expect(down).toBeFocused();
  const pages = Math.ceil(await list.getByRole('radio').count() / 4);
  for (let i = 2; i < pages; i++) await page.keyboard.press('Enter');
  await expect(down).toBeDisabled();
  await expect(down).toBeFocused();
  await expect(selected).toHaveValue(first);
  await up.click();
  await expect(down).toBeEnabled();
  await expect(selected).toHaveValue(first);
  await selected.focus();
  await page.keyboard.press('ArrowDown');
  await expect(list.getByRole('radio').nth(3)).toBeChecked();
  await page.keyboard.press('End');
  await expect(list.getByRole('radio').last()).toBeChecked();
  await expect(list.getByRole('radio').last()).toBeFocused();
  await expect(down).toBeDisabled();
});
