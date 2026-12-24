import { expect, test, type Page } from '@playwright/test';
import { homePreviewCatalogue } from '../../lib/home/previews';
import { waitForHydration } from './census-routes';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

async function showPicker(page: Page) {
  await page.getByRole('button', { name: 'Customize', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hide picker', exact: true })).toHaveAttribute('aria-expanded', 'true');
}

async function switchPicker(page: Page, name: 'Background' | 'UI theme') {
  await page.getByRole('group', { name: 'Home screen picker' }).getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('main').getByRole('radiogroup')).toHaveAccessibleName(name);
}

test('the full-width player stays in place across picker modes and Escape restores focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home-screen?background=bg_p3r_1&theme=tm_rhodes_day');
  await waitForHydration(page, 15_000);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  const stage = page.locator('main .event-scene-stage');
  const toggle = page.getByRole('button', { name: 'Customize', exact: true });
  const groups = page.getByRole('main').getByRole('radiogroup');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(groups).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
  const before = await stage.boundingBox();
  const available = await page.locator('main').evaluate(main => {
    const css = getComputedStyle(main);
    return main.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  });
  expect(before!.width).toBeCloseTo(available, 0);
  await expect(toggle).toHaveAttribute('title', 'Customize');
  await expect(toggle.locator('svg')).toHaveCount(2);
  const closed = await toggle.boundingBox();
  expect(closed!.x + closed!.width).toBeCloseTo(before!.x + before!.width, 0);
  expect(closed!.y + closed!.height / 2).toBeCloseTo(before!.y + before!.height / 2, 0);
  expect(closed!.height).toBeGreaterThanOrEqual(44);
  if (before!.width <= 580) {
    // Keep the Operators label clear, but let a tap just left of the tab open it.
    expect(closed!.width).toBeLessThanOrEqual(before!.width * 0.045 + 0.1);
    const edge = before!.x + before!.width - 43;
    await page.touchscreen.tap(edge, closed!.y + closed!.height / 2);
    await expect(groups).toBeVisible();
    await page.getByRole('button', { name: 'Hide picker' }).click();
  }
  await showPicker(page);
  const modes = page.getByRole('group', { name: 'Home screen picker' });
  await expect(modes.getByRole('button')).toHaveCount(2);
  await expect(modes.getByRole('button', { name: 'Background' })).toHaveAttribute('aria-pressed', 'true');
  await expect(groups).toHaveAccessibleName('Background');
  const hide = page.getByRole('button', { name: 'Hide picker', exact: true });
  await expect(hide).toHaveAttribute('title', 'Hide picker');
  const handle = await hide.boundingBox();
  const drawer = await page.locator('[data-home-picker="drawer"]').boundingBox();
  const overlaysStage = drawer!.y < before!.y + before!.height;
  expect(handle!.x + handle!.width).toBeCloseTo(overlaysStage ? drawer!.x : before!.x + before!.width, 0);
  expect(handle!.y).toBeCloseTo(closed!.y, 0);
  for (const button of ['Play BGM', 'Full screen']) {
    const box = await page.getByRole('button', { name: button, exact: true }).boundingBox();
    expect(box!.y - before!.y - before!.height).toBeGreaterThanOrEqual(10);
  }
  for (const [name, id] of [['Background', 'bg_p3r_1'], ['UI theme', 'tm_rhodes_day']] as const) {
    await switchPicker(page, name);
    await expect(modes.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    const choice = page.locator(`input[value="${id}"]`);
    await expect(choice).toBeChecked();
    await expect(choice).toBeInViewport();
    expect(await stage.boundingBox()).toEqual(before);
  }
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(groups).toHaveCount(0);
  expect(await stage.boundingBox()).toEqual(before);
  await showPicker(page);
  await page.getByRole('button', { name: 'Hide picker' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('Home Screen leaves theme artwork clear of the counters and Customize tab', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home-screen?background=bg_rhodes_night&theme=none');
  await waitForHydration(page, 15_000);
  const handle = (await page.locator('[data-home-picker="handle"]').boundingBox())!;
  await showPicker(page);
  await switchPicker(page, 'UI theme');
  const hud = page.locator('main .event-persona-viewport');
  for (const { id } of homePreviewCatalogue().themes) {
    await page.locator(`label:has(input[value="${id}"])`).click();
    await expect(hud.locator(`img[src*="/${id}/"]`).first(), id).toBeAttached({ timeout: 20_000 });
    const bounds = await hud.evaluate(async screen => {
      await document.fonts.ready;
      const art = (name: string) => screen.querySelector(`img[src$="/${name}.webp"]`)?.getBoundingClientRect();
      const slot = screen.querySelector('[data-value="sanity"]')!;
      const range = document.createRange();
      range.selectNodeContents(slot);
      const sanity = range.getBoundingClientRect();
      const viewport = screen.getBoundingClientRect();
      const text = (key: string) => {
        range.selectNodeContents(screen.querySelector(`[data-value="${key}"]`)!);
        return range.getBoundingClientRect();
      };
      const currency = ['lmd', 'orundum', 'originite'].map(text);
      const tv = art('tv_frame');
      const deck = art('matte_sanity');
      const contains = (outer: DOMRect, inner: DOMRect) => inner.left >= outer.left && inner.right <= outer.right
        && inner.top >= outer.top && inner.bottom <= outer.bottom;
      return {
        inset: (sanity.left - slot.getBoundingClientRect().left) / slot.getBoundingClientRect().width,
        terminal: art('battle_terminal')?.left, valueEnd: sanity.right,
        operator: art('operator_title')?.right ?? art('title_operators')?.right,
        money: art('money_icon')!.left, arrow: art('ap_arrow_upper')?.right,
        theatre: tv && deck && {
          // The projected TV's bounding box on the original 1280 × 720 canvas.
          x: (tv.left - viewport.left) * 1280 / viewport.width,
          y: (tv.top - viewport.top) * 720 / viewport.height,
          screen: contains(tv, sanity),
          labels: contains(deck, text('sanityTitle')) && contains(deck, text('maxSanity')),
          currencyAbove: Math.max(art('money_icon')!.bottom, ...currency.map(rect => rect.bottom)) < tv.top,
          titleClear: art('terminal_t')!.left > tv.right,
          progressClear: art('bg_current')!.left > tv.right && text('progress').left > deck.right,
        },
        fits: currency.every(rect => rect.width > 0 && rect.right <= viewport.right && rect.top >= viewport.top),
      };
    });
    expect(bounds.fits, id).toBe(true);
    if (['tm_rhodes_day', 'tm_rhodes_night', 'tm_mainline_1', 'tm_rogue_3', 'tm_rogue_4', 'tm_sui_1'].includes(id)) {
      expect(bounds.inset, id).toBeGreaterThan(.5);
    }
    if (id === 'tm_p3r_1') expect(bounds.terminal, id).toBeGreaterThan(bounds.valueEnd);
    if (id === 'tm_p3r_1' || id === 'tm_rainbowsix_1') expect(bounds.operator, id).toBeLessThan(handle.x);
    if (id === 'tm_redvelvet_1') {
      expect(bounds.theatre).toMatchObject({
        screen: true, labels: true, currencyAbove: true, titleClear: true, progressClear: true,
      });
      expect(bounds.theatre!.x).toBeCloseTo(733.6, 0);
      expect(bounds.theatre!.y).toBeCloseTo(109.8, 0);
    }
    if (id === 'tm_lonetrail_1') expect(bounds.arrow, id).toBeLessThan(bounds.money);
  }
});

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
    await showPicker(page);
    const catalogue = homePreviewCatalogue();
    const radio = (value: string) => page.locator(`input[type="radio"][value="${value}"]`);
    const pick = (value: string) => page.locator('label').filter({ has: radio(value) }).click();
    await expect(radio(catalogue.defaultBackgroundId)).toBeChecked();
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(catalogue.backgrounds.length);
    await pick('bg_siesta_1');
    await switchPicker(page, 'UI theme');
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(catalogue.themes.length + 1);
    await expect(radio(catalogue.defaultThemeId)).toBeChecked();
    await pick('tm_hunter_1');
    await switchPicker(page, 'Background');
    await expect(radio('bg_siesta_1')).toBeChecked();
    const selection = () => Object.fromEntries(new URL(page.url()).searchParams);
    await expect.poll(selection).toMatchObject({ background: 'bg_siesta_1', theme: 'tm_hunter_1' });
    await page.reload();
    await waitForHydration(page, 15_000);
    await expect(radio('bg_siesta_1')).toBeChecked();
    await showPicker(page);
    await switchPicker(page, 'UI theme');
    await expect(radio('tm_hunter_1')).toBeChecked();
    await page.keyboard.press('Escape');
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
    await showPicker(page);
    await pick('none');
    await expect.poll(selection).toMatchObject({ background: 'bg_siesta_1', theme: 'none' });
    await page.reload();
    await waitForHydration(page, 15_000);
    await showPicker(page);
    await switchPicker(page, 'UI theme');
    await expect(radio('none')).toBeChecked();
    await expect(background).toBeVisible();
    await expect(page.locator('.event-persona-viewport')).toHaveCount(0);
  });
}

test('Garden Visit keeps the pavilion and sky distinct when the second scene fades in', async ({ page }) => {
  await page.clock.install();
  await page.goto('/home-screen?background=bg_rogue_5&theme=none');
  const canvas = page.locator('main .event-scene-native');
  await expect(page.getByAltText('Garden Visit', { exact: true })).toBeVisible();
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  // The full-frame particle is opaque by 3s. The first frame alone looks
  // correct even if the shader samples a single diagonal of that texture.
  await page.clock.fastForward(10_000);
  const [pavilion, sky] = await canvas.evaluate((element: HTMLCanvasElement) => {
    const gl = element.getContext('webgl2')!;
    const patch = (x: number, y: number) => {
      const size = Math.round(element.height * .04);
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(Math.round(element.width * x - size / 2), Math.round(element.height * (1 - y) - size / 2),
        size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let redMinusBlue = 0;
      for (let i = 0; i < pixels.length; i += 4) redMinusBlue += pixels[i] - pixels[i + 2];
      return redMinusBlue / (size * size);
    };
    return [patch(.16, .18), patch(.52, .27)];
  });
  expect(pavilion).toBeLessThan(-50);
  expect(sky).toBeGreaterThan(50);
});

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
  await showPicker(page);
  await switchPicker(page, 'UI theme');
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
  await showPicker(page);
  const lists = page.getByRole('main').getByRole('radiogroup');
  await switchPicker(page, 'UI theme');
  const themes = page.getByRole('radiogroup', { name: 'UI theme' });
  const strips = themes.locator('img');
  await expect(strips).toHaveCount(homePreviewCatalogue().themes.length);
  // Only use the versioned application art, never cached previews from the old path.
  expect(await strips.evaluateAll(images => images.every(image =>
    /^\/event-preview\/home-screen\/v\d+\/tm_[^/]+\.webp$/.test(new URL((image as HTMLImageElement).src).pathname)))).toBe(true);

  const viewports = isMobile
    ? [[390, 844], [430, 932], [320, 640]]
    : [[1440, 900], [1200, 720], [852, 900], [801, 900]];
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.fonts.ready);
    for (const category of ['Background', 'UI theme'] as const) {
      await switchPicker(page, category);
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
          const rows = new Set(visible.map(label => label.offsetTop)).size;
          const lastPage = grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 1;
          const expected = rows * 2 - Number(lastPage && labels.length % 2 === 1);
          if (!rows || visible.length !== expected) issues.push('Expected complete two-column rows');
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
    }
    await themes.locator('label').last().scrollIntoViewIfNeeded();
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
  await showPicker(page);
  await switchPicker(page, 'UI theme');
  const list = page.getByRole('radiogroup', { name: 'UI theme' });
  const up = page.getByRole('button', { name: 'Scroll back through UI theme' });
  const down = page.getByRole('button', { name: 'Scroll on through UI theme' });
  await expect(up).toHaveAttribute('aria-controls', (await list.getAttribute('id'))!);
  await expect(up).toBeDisabled();
  await expect(down).toBeEnabled();
  const selected = list.locator('input:checked');
  const first = await selected.inputValue();
  const perPage = await list.evaluate(grid => {
    const labels = grid.querySelectorAll('label');
    const rowHeight = labels[2].offsetTop - labels[0].offsetTop;
    return 2 * Math.round(grid.clientHeight / rowHeight);
  });
  await down.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => list.evaluate((grid, index) => Math.abs(grid.querySelectorAll('label')[index].offsetTop - grid.scrollTop), perPage))
    .toBeLessThanOrEqual(1);
  await expect(up).toBeEnabled();
  await expect(down).toBeFocused();
  const pages = Math.ceil(await list.getByRole('radio').count() / perPage);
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

for (const theme of ['light', 'dark']) {
  test(`Home Screen keeps BGM across backgrounds and dismisses the picker outside (${theme})`, async ({ page }, info) => {
    test.setTimeout(60_000);
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await page.goto('/home-screen?background=bg_rhodes_day');
    await waitForHydration(page, 15_000);
    const closed = page.getByRole('button', { name: 'Customize', exact: true });
    const pick = async (id: string) => {
      const radio = page.locator(`input[value="${id}"]`);
      await page.locator('label').filter({ has: radio }).click();
      await expect(radio).toBeChecked();
      await expect(page.getByRole('button', { name: 'Hide picker' })).toBeVisible();
    };
    const audio = page.locator('main audio[loop]');
    const playing = async (id: string) => {
      await expect(audio).toHaveAttribute('src', `/event-preview/${id}/music.m4a`);
      await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0)).toBe(true);
    };
    const play = page.getByRole('button', { name: 'Play BGM' });
    await showPicker(page);
    await play.click();
    await expect(closed).toBeVisible();
    await playing('bg_rhodes_day');
    await showPicker(page);
    await pick('bg_siesta_1');
    await playing('bg_siesta_1');
    const sameTrack = await audio.elementHandle();
    await switchPicker(page, 'UI theme');
    await pick('none');
    await pick('tm_rhodes_day');
    await expect(page.locator('main .event-persona-viewport')).toBeVisible();
    expect(await sameTrack.evaluate(el => el.isConnected)).toBe(true);
    await switchPicker(page, 'Background');
    await pick('bg_rhodes_night');
    await expect(audio).toHaveCount(0);
    await pick('bg_redvelvet_1');
    await expect(play).toBeVisible();
    await expect(audio).not.toHaveAttribute('src');
    await pick('bg_rhodes_day');
    await playing('bg_rhodes_day');
    const stage = page.locator('main .event-scene-stage');
    if (info.project.name === 'mobile') await stage.tap();
    else await stage.click();
    await expect(closed).toBeVisible();
    await showPicker(page);
    const full = page.getByRole('button', { name: 'Full screen', exact: true });
    await full.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Pause BGM' }).click();
    await page.keyboard.press('Escape');
    await expect(full).toBeFocused();
    await expect(closed).toBeVisible();
    await showPicker(page);
    await pick('bg_siesta_1');
    await expect(play).toBeVisible();
    await expect(audio).not.toHaveAttribute('src');
    await page.getByRole('heading', { name: 'Home Screen', level: 1 }).click();
    await expect(closed).toBeVisible();
  });
}

test('Home Screen recovers after an unavailable track and yields to site music', async ({ page }) => {
  await page.route('**/bg_siesta_1/music.m4a', route => route.fulfill({ status: 404 }));
  await page.goto('/home-screen?background=bg_rhodes_day&theme=none');
  await waitForHydration(page, 15_000);
  const play = page.getByRole('button', { name: 'Play BGM' });
  const pause = page.getByRole('button', { name: 'Pause BGM' });
  await play.click();
  await expect(pause).toBeVisible();
  await showPicker(page);
  const pick = (id: string) => page.locator('label').filter({ has: page.locator(`input[value="${id}"]`) }).click();
  await pick('bg_siesta_1');
  await expect(page.getByText('BGM unavailable.')).toBeVisible();
  await pick('bg_rhodes_day');
  await expect(pause).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('arkpedia:main-audio-start')));
  await expect(play).toBeVisible();
  await pick('bg_p3r_1');
  await expect(page.locator('input[value="bg_p3r_1"]')).toBeChecked();
  await expect(page.locator('main audio[loop]')).not.toHaveAttribute('src');
});
