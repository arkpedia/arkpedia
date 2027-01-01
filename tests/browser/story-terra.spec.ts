import sites from '../../lib/story/terraSites.json';
import { terraYaw, TERRA_SITES } from '../../lib/story/terraAtlas';
import { coversModel, crossesBox } from '../../lib/story/terraCaptions';
import { standardTerraDevice, switchFromTerra } from './story-views';
import { expect, test } from '@playwright/test';

test('Terra links the map, story art, real chapter dialog and authored crosslinks', async ({ page }) => {
  await page.goto('/story');
  const workspace = page.locator('[data-terra]');
  await expect(workspace.getByRole('slider')).toHaveCount(0);
  await expect(workspace.locator('[data-selected-story]')).toHaveCount(0);
  await expect(workspace.locator('[data-pin="sui"]')).toHaveText('Yan');
  await expect(workspace.locator('[data-pin="leithania"]')).toHaveText('Leithanien');
  await expect(workspace.getByRole('heading', { name: 'Story map' })).toBeVisible();
  await page.locator('[data-pin="chernobog"]').click();
  const active = page.locator('[data-node][aria-current]');
  await expect(active).toHaveText('Evil Time Part 1');
  await expect(active).toBeInViewport({ ratio: 0.96 });
  await expect(page.locator('[data-route][marker-end]').first()).toBeAttached();
  await expect(page.locator('[data-route][stroke-dasharray]').first()).toBeAttached();
  await expect(active).toBeFocused();
  await expect(page.locator('[data-region]')).toHaveText('Chernobog');
  await page.locator('[data-node]').filter({ hasText: 'Evil Time Part 2' }).click();
  await expect(active).toHaveText('Evil Time Part 2');
  // WebKit does not focus a pointer-activated link. Follow keyboard
  // activation to check where Escape returns focus in every engine.
  const open = page.getByRole('link', { name: 'Open story' });
  await open.press('Enter');
  await expect(page.locator('.story-chapter-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.story-chapter-dialog')).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.getByRole('button', { name: 'Search stories' }).click();
  const search = page.getByRole('combobox', { name: 'Search stories' });
  await search.fill('Roaring Flare');
  await search.press('Enter');
  await expect(active).toHaveText('Roaring Flare');
  await expect(page.locator('[data-node][data-exit="true"]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Story notes and connections' }).click();
  await page.getByRole('button', { name: /A Walk in the Dust/ }).filter({ hasText: /Required|context/ }).click();
  await expect(active).toHaveText('A Walk in the Dust');
  await page.getByRole('button', { name: 'Back to Terra' }).click();
  await expect(page.locator('[data-pin="chernobog"]')).toBeVisible();
  await switchFromTerra(page, 'Diagram');
  await expect(page.locator('.story-map-board')).toBeVisible();
});

test('Relaunch Anchor opens its own seven parts and never inherits Chapter 16 inspection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const active = page.locator('[data-node][aria-current]');
  const selected = page.locator('[data-selected-story]');
  const open = selected.getByRole('link', { name: 'Open story' });
  const anchor = async () => {
    await expect(active).toHaveAttribute('data-story-id', 'sandbox_2');
    await expect(active).toHaveText('Relaunch Anchor');
    await expect(selected).not.toContainText(/Bresk|Abnormal Spectrum|16-\d/);
    await expect(open).toHaveAttribute('href', '/story?chapter=sandbox_2');
    await expect(page.locator('[data-site], [data-inspect], [data-terra-references]')).toHaveCount(0);
  };
  await page.goto('/story?story=MAHdC2AP9x8');
  await anchor();
  await open.click();
  await expect(page.locator('[data-story-chapter=sandbox_2]')).toBeVisible();
  const dialog = page.locator('.story-chapter-dialog');
  await expect(dialog.getByText('Reclamation Algorithm', { exact: true })).toHaveCount(1);
  await expect(dialog).not.toContainText('Interlude');
  const parts = page.locator('.story-chapter-name');
  await expect(parts).toContainText(['Prologue', 'Ending 1', 'Ending 2', 'Ending 3', 'Ending 4', 'Part 1', 'Part 2']);
  await expect(parts).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    await expect(parts.nth(i)).toHaveAttribute('href', new RegExp(`(?:#sandbox&sandbox_2&|[?]chapter=sandbox_2&part=)${i}$`));
  }
  await page.keyboard.press('Escape');
  await anchor();
  const choose = async (id: string) => {
    await page.getByRole('button', { name: 'Search stories' }).click();
    const search = page.getByRole('combobox', { name: 'Search stories' });
    await search.fill(id);
    await search.press('Enter');
    await expect(page).toHaveURL(new RegExp('story=' + id));
  };
  await choose('main_16');
  await expect(active).toHaveText('Abnormal Spectrum');
  await expect(selected).toContainText('Bresk');
  await expect(open).toHaveAttribute('href', '/story?chapter=main_16');
  await expect(page.locator('[data-site=ursus] [data-inspect]')).toBeVisible();
  await open.click();
  await expect(dialog).toContainText('16-3');
  await expect(dialog).toContainText('16-17');
  await expect(dialog).not.toContainText('Reclamation Algorithm');
  await page.keyboard.press('Escape');
  await choose('sandbox_2');
  await anchor();
  await page.reload();
  await anchor();
});

test('Relaunch Anchor opens the same chapter in the diagram and Reclamation Algorithm library', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [view, selector] of [['diagram', '.story-map-picture'], ['list&category=sandbox', '.story-list-card']]) {
    await page.goto('/story?view=' + view);
    const cover = page.locator(selector + '[href="/story?chapter=sandbox_2"]');
    await expect(cover).toHaveAccessibleName(/Relaunch Anchor/);
    await cover.press('Enter');
    await expect(page.locator('[data-story-chapter=sandbox_2]')).toBeVisible();
    await expect(page.locator('.story-chapter-name')).toHaveCount(7);
    await expect(page.locator('.story-chapter-dialog')).not.toContainText(/Bresk|Abnormal Spectrum|16-\d/);
  }
});

test('reduced motion, search, URL, pan and zoom', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  await page.getByRole('button', { name: 'Search stories' }).click();
  const search = page.getByRole('combobox', { name: 'Search stories' });
  await search.fill('zzzz-no-story');
  await expect(page.getByText('No stories match these filters.')).toBeVisible();
  await search.fill('Separated Hearts');
  await search.press('Enter');
  await expect(page.locator('[data-node][aria-current]')).toHaveText('Separated Hearts');
  await expect(page).toHaveURL(/story=main_2/);
  await page.reload();
  await expect(page.locator('[data-node][aria-current]')).toHaveText('Separated Hearts');
  const story = page.locator('[data-node][aria-current]');
  const width = (await story.boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await story.boundingBox())!.width).toBeGreaterThan(width);
  const rect = (await story.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 42, rect.y + rect.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await story.boundingBox())!.x).toBeGreaterThan(rect.x + 34);
  await expect(page.locator('.story-chapter-dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect.poll(async () => (await story.boundingBox())!.width).toBeLessThan(width);
  await expect(story).toHaveText('Separated Hearts');
  await expect(page.locator('[data-region]')).toHaveText('Lungmen');
});

test('map toolbar fits on a small phone with a linked story selected', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story?story=act35side');
  await expect(page.locator('[data-region]')).toHaveText('Sargon');
  await expect(page.getByRole('button', { name: 'More reading options' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: 'Open story' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back to Terra' }).click();
  // Chromium sometimes reports 0.99999994 for a fully contained, transformed
  // pin. Check all four edges directly, without rounding away any clipping.
  await expect.poll(() => page.locator('[data-pin="chernobog"]').evaluate(pin => {
    const b = pin.getBoundingClientRect();
    return Math.min(b.left, b.top, innerWidth - b.right, innerHeight - b.bottom);
  })).toBeGreaterThanOrEqual(0);
  await expect(page.getByRole('combobox', { name: 'Storyline' })).toBeInViewport({ ratio: 1 });
});

test('free exploration loads no story art until a landmark or region is chosen', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('arkpedia.story-progress.v1', '{"main_0":[0],"act16d5":[0]}'));
  const covers: string[] = [];
  page.on('request', request => {
    if (/\/story-map\/(?!terra)[\w-]+\.webp/.test(request.url())) covers.push(request.url());
  });
  await page.goto('/story?timeline=1&place=chernobog');
  const model = (key: string) => page.locator(`[data-landmark="${key}"]`);
  const current = page.locator('[data-node][aria-current]');
  const title = page.locator('[data-site-title]');
  const art = page.locator('[data-local-story], [data-local-from], [data-read], [data-node], [data-route], [marker-end]');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Timeline' })).toHaveCount(0);
  await expect(model('chernobog')).toBeInViewport();
  await expect(model('catastrophe-avenue')).toBeInViewport();
  await expect(art).toHaveCount(0);
  await model('chernobog').focus();
  await expect(model('chernobog')).toHaveAccessibleName('Evil Time Part 1');
  await expect(title).toHaveCount(0);
  await expect(art).toHaveCount(0);
  expect(covers).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(current).toHaveAttribute('data-story-id', 'main_0');
  await expect(current.locator('img')).toBeVisible();
  await expect(page.locator('[data-route][marker-end]').first()).toBeAttached();
  await expect(title).toHaveCount(0);
  await page.keyboard.press(isMobile ? 'ArrowDown' : 'ArrowRight');
  await expect(current).toHaveAttribute('data-story-id', 'main_1');
  await expect(page).toHaveURL(/story=main_1/);
  await expect(page).not.toHaveURL(/place=/);
  await page.keyboard.press('Escape');
  await expect(art).toHaveCount(0);
  await page.goto('/story?place=lungmen');
  await expect(model('district-five')).toBeInViewport();
  await model('lungmen').click();
  await expect(current).toHaveAttribute('data-story-id', 'main_5');
  await page.goto('/story?place=lungmen');
  await page.locator('[data-pin=lungmen]').click();
  await expect(current).toHaveAttribute('data-story-id', 'main_2');
  await page.goto('/story?place=who-is-real');
  await expect(model('who-is-real')).toBeInViewport();
  await expect(art).toHaveCount(0);
  await model('who-is-real').click();
  await expect(page.locator('[data-site]')).toHaveAttribute('data-site', 'who-is-real');
  await expect(current).toHaveAttribute('data-story-id', 'act16d5');
  await page.goto('/story?place=who-is-real&story=act40side');
  await expect(current).toHaveAttribute('data-story-id', 'act40side');
  await expect(page.locator('[data-site]')).toHaveAttribute('data-site', sites.find(site => site.story === 'act40side')?.key ?? 'sui');
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.story-progress.v1'))).toBe('{"main_0":[0],"act16d5":[0]}');
});

test('region labels stay separate and a branched storyline leaves its landmark clear', async ({ page, isMobile, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/story');
  const pins = page.locator('[data-pin]');
  await expect(pins).toHaveCount(22);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[1366, 768], [1024, 768], [844, 390], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => pins.evaluateAll(items => {
      const boxes = items.map(item => item.getBoundingClientRect());
      return items.filter((_, i) => boxes.slice(0, i).some(other =>
        boxes[i].left < other.right && boxes[i].right > other.left &&
        boxes[i].top < other.bottom && boxes[i].bottom > other.top
      )).map(item => item.getAttribute('data-pin'));
    })).toEqual([]);
  }
  const arrows = page.locator('[data-terra] [marker-end]');
  await expect(arrows).toHaveCount(0);
  const label = page.locator('[data-pin="chernobog"]');
  await label.hover();
  await expect(arrows).toHaveCount(0);
  await label.focus();
  await expect(arrows).toHaveCount(0);
  await page.goto('/story?story=act35side');
  const site = page.locator('[data-site="sargon"]');
  await expect(site).toBeInViewport({ ratio: 0.999 });
  const active = await page.locator('[data-node][aria-current]').boundingBox();
  const model = await site.boundingBox();
  expect(Math.abs(model!.y + model!.height / 2 - active!.y - active!.height / 2))
    .toBeGreaterThan((model!.height + active!.height) / 2);
  const current = page.locator('[data-node][aria-current]');
  const chief = page.locator('[data-node]').filter({ hasText: 'The Great Chief Returns' });
  await expect(current).toBeInViewport({ ratio: .999 });
  // Follow the upper branch by dragging the map down one row. The
  // focused landmark and selected cover should stay clear throughout.
  const surface = page.getByRole('region', { name: 'Story map' });
  const frame = (await surface.boundingBox())!;
  const distance = frame.y + 18 - (await chief.boundingBox())!.y;
  const x = frame.x + 28, y = frame.y + frame.height / 3;
  if (distance > 0) {
    if (isMobile && browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance * i / 8 }] });
      }
      // Let the map consume the drag and release before detaching the touch source.
      await expect(surface).toHaveAttribute('data-drag', '');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(surface).not.toHaveAttribute('data-drag', '');
      await cdp.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + distance, { steps: 8 });
      await page.mouse.up();
    }
  }
  await expect(chief).toBeInViewport({ ratio: .999 });
  await expect(site).toBeInViewport({ ratio: .999 });
  await expect(current).toHaveAttribute('data-story-id', 'act35side');
  await expect(current).toBeInViewport({ ratio: .999 });
  if (isMobile) {
    // The card can be in the viewport before the panned layer has painted.
    await expect.poll(() => chief.evaluate(async button => {
      const before = button.getBoundingClientRect();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { x, y, width, height } = button.getBoundingClientRect();
      return x === before.x && y === before.y && button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })).toBe(true);
    await chief.tap();
  } else await chief.click();
  await expect(current).toHaveAttribute('data-story-id', 'act12d0');
  await expect(current).toHaveText(/The Great Chief Returns/);
  await expect(current).toBeInViewport({ ratio: .999 });
  await expect(page.locator('[data-site="temple"]')).toBeInViewport({ ratio: 0.999 });
});

test('the story navigation and compact list keep art in reach on small screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story');
  const navigation = page.getByRole('navigation', { name: 'Story navigation' });
  await expect(navigation.locator('a[href="/"]')).toHaveCount(0);
  await expect(page.locator('.mobile-nav-bar .site-brand')).toHaveAttribute('href', '/');
  await expect(navigation.getByRole('link', { name: 'People' })).toHaveAttribute('href', '/story/people');
  await expect(navigation.getByRole('link', { name: 'Manga' })).toHaveAttribute('href', '/manga');
  await expect(navigation.getByRole('button', { name: 'Story Map', exact: true })).toBeVisible();
  await expect(navigation.locator('[data-section] span')).toHaveCount(4);
  for (const control of await navigation.locator('[data-section] span').all()) await expect(control).toBeInViewport({ ratio: 1 });
  await switchFromTerra(page, 'Full List');
  const first = page.locator('.story-list-card').first();
  await expect(first).toBeVisible();
  const cover = await first.boundingBox();
  expect(cover!.y - (await navigation.boundingBox())!.y).toBeLessThan(180);
  await navigation.getByRole('button', { name: 'Full List' }).press('Enter');
  await page.getByRole('button', { name: 'Compact list' }).click();
  await expect.poll(async () => (await first.boundingBox())!.height).toBeLessThan(cover!.height / 2);
  await expect(page.locator('.story-list-card').nth(5)).toBeInViewport({ ratio: 1 });
  await navigation.getByRole('button', { name: 'Story Map', exact: true }).click();
  await expect(page.locator('[data-pin=chernobog]')).toBeInViewport();
});

test('story links, search and the storyline picker support arrow keys, Escape and Enter', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?story=main_0');
  const current = page.locator('[data-node][aria-current]');
  const next = isMobile ? 'ArrowDown' : 'ArrowRight';
  const branch = isMobile ? 'ArrowRight' : 'ArrowDown';
  await expect(current).toBeFocused();
  await page.keyboard.press(next);
  await expect(current).toHaveAttribute('data-story-id', 'main_1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.story-chapter-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(current).toBeFocused();
  await page.getByRole('button', { name: 'Search stories' }).click();
  const search = page.getByRole('combobox', { name: 'Search stories' });
  await search.fill('Necessary Solutions');
  await search.press('Enter');
  await expect(current).toHaveAttribute('data-story-id', 'main_5');
  await expect(current).toBeFocused();
  await page.keyboard.press(branch);
  await expect(current).toHaveAttribute('data-story-id', 'act4d0');
  await page.keyboard.press('Escape');
  await expect(current).toHaveCount(0);
  const picker = page.getByRole('combobox', { name: 'Storyline', exact: true });
  await picker.click();
  await page.getByRole('option', { name: /Chernobog/ }).click();
  await expect(current).toBeFocused();
  await page.keyboard.press(next);
  await expect(current).toHaveAttribute('data-story-id', 'main_1');
  const terrain = page.getByRole('region', { name: 'Story map' });
  await terrain.dispatchEvent('click');
  await expect(current).toHaveCount(0);
  await expect(page.locator('[data-terra] [data-route]')).toHaveCount(0);
});

test('a building opens its own storyline and a temporary close-up restores the same camera', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  await expect(page.locator('[data-pin=chernobog]')).toBeVisible();
  const tile = page.locator('[data-detail]');
  await expect(tile).toHaveCount(0);
  const atlas = page.locator('[data-terra] picture img');
  await atlas.evaluate((image: HTMLImageElement) => image.decode());
  const bounds = (await atlas.boundingBox())!;
  const { focus } = sites.find(site => site.key === 'chernobog')!;
  await page.mouse.click(bounds.x + bounds.width * focus.x / 1200, bounds.y + bounds.height * (focus.y + 400) / 1600);
  const active = page.locator('[data-node][aria-current]');
  const inspect = page.getByRole('button', { name: 'Inspect landmark' });
  await expect(active).toHaveText('Evil Time Part 1');
  await expect(tile).toHaveAttribute('data-detail', 'chernobog');
  await expect(inspect).toHaveAttribute('aria-pressed', 'false');
  const rect = (await inspect.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 - 18, rect.y + rect.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  await expect(inspect).toHaveAttribute('aria-pressed', 'false');
  const before = (await active.boundingBox())!;
  await inspect.press('Enter');
  await expect(inspect).toHaveAttribute('aria-pressed', 'true');
  await expect(inspect).toBeInViewport({ ratio: .999 });
  expect((await inspect.boundingBox())!.width).toBeGreaterThan(rect.width * 1.45);
  await expect(page.locator('[data-selected-story]')).toContainText('Evil Time Part 1');
  await page.keyboard.press('Escape');
  await expect(inspect).toBeFocused();
  await expect(active).toBeVisible();
  await expect.poll(() => active.boundingBox()).toEqual(before);
  await expect(tile).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to Terra' }).click();
  await expect(tile).toHaveCount(0);
});

test('a delayed or failed detail tile leaves a single usable atlas on the selected story', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  // Fail both tiers, including cities that may already be in the relief.
  await page.route(/\/sites\/(?:medium\/)?[\w-]+\.webp/, async route => {
    if (route.request().url().includes('/sites/chernobog.webp')) await held;
    await route.abort();
  });
  await page.goto('/story?story=main_0', { waitUntil: 'domcontentloaded' });
  const tile = page.locator('[data-detail]');
  await expect(tile).toHaveAttribute('data-detail', 'chernobog');
  await expect(tile).toHaveCSS('opacity', '0');
  await page.getByRole('button', { name: 'Search stories' }).click();
  const search = page.getByRole('combobox', { name: 'Search stories' });
  await search.fill('Necessary Solutions');
  await search.press('Enter');
  await expect(tile).toHaveAttribute('data-detail', 'lungmen');
  release();
  await expect(tile).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('[data-detail][data-state=ready]')).toHaveCount(0);
  await expect(tile).toHaveCSS('opacity', '0');
  await expect(page.locator('[data-terra] picture img')).toBeVisible();
  await expect(page.locator('[data-node][aria-current]')).toHaveText('Necessary Solutions');
  for (const [width, height] of [[568, 320], [320, 568], [844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    const inspect = page.getByRole('button', { name: 'Inspect landmark' });
    await inspect.click();
    await expect(inspect).toHaveAttribute('aria-pressed', 'true');
    await expect(inspect).toBeInViewport({ ratio: .999 });
    await inspect.locator('svg').click();
    await expect(inspect).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-node][aria-current]')).toHaveText('Necessary Solutions');
  }
});

test('switching stories keeps the decoded neighboring city when its full tile fails', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/sites/lungmen.webp*', async route => {
    await held;
    await route.abort();
  });
  await page.goto('/story?story=main_0');
  await expect(page.locator('[data-neighbor=lungmen][data-level=medium]')).toHaveAttribute('data-state', 'ready');
  await page.getByRole('button', { name: 'Search stories' }).click();
  const search = page.getByRole('combobox', { name: 'Search stories' });
  await search.fill('Necessary Solutions');
  await search.press('Enter');
  const full = page.locator('[data-detail=lungmen][data-level=full]');
  const ready = page.locator('[data-detail][data-state=ready]');
  const checkPainting = async () => {
    await expect(ready).toHaveCount(1);
    await expect(ready).toHaveAttribute('data-detail', 'lungmen');
    await expect(ready).toHaveAttribute('data-level', 'medium');
    await expect(ready).toHaveCSS('opacity', '1');
    await expect(ready).toBeInViewport();
    await expect(full).toHaveCSS('opacity', '0');
  };
  await expect(full).toHaveAttribute('data-state', 'loading');
  await checkPainting();
  release();
  await expect(full).toHaveAttribute('data-state', 'failed');
  await checkPainting();
  await expect(page.locator('[data-node][aria-current]')).toHaveText('Necessary Solutions');
});

test('the Arknights mark leads home and story navigation keeps its fixed-dark accent', async ({ page }) => {
  await page.goto('/story');
  const nav = page.locator('[data-story-nav]');
  const logo = page.locator('.site-nav:visible .site-brand, .mobile-nav-bar:visible .site-brand');
  await expect(logo).toHaveAttribute('href', '/');
  await expect(nav.locator('a[href="/"], .site-brand-text')).toHaveCount(0);
  await expect(logo.locator('img')).toHaveAttribute('src', /essential-icons\/Arkpedia\.webp/);
  await expect(logo.locator('.site-brand-text')).toHaveText('ARKPEDIA');
  for (const theme of ['dark', 'light']) {
    await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
    await expect(nav.locator('[aria-current="page"]')).toHaveCSS('color', 'rgb(95, 217, 198)');
  }
});

test('world zoom sharpens neighboring sites before selection and keeps a decoded tile on failure', async ({ page }) => {
  await page.addInitScript(standardTerraDevice);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const image = { contentType: 'image/png', body: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1kAAAAASUVORK5CYII=', 'base64') };
  await page.route(/\/terra(-small)?\.webp/, route => route.fulfill(image));
  await page.route(/\/sites\/(medium\/)?[\w-]+\.webp/, route =>
    route.request().url().includes('/sites/chernobog.webp') ? route.abort() : route.fulfill(image));
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  const tile = (id: string, level: string) => page.locator(`[data-detail="${id}"][data-level="${level}"]`);
  await expect(atlas).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // Keep the focus between the two cities on the projected atlas.
  const a = sites.find(site => site.key === 'chernobog')!.focus;
  const b = sites.find(site => site.key === 'lungmen')!.focus;
  const wheel = async (factor: number) => {
    const bounds = (await atlas.boundingBox())!;
    // Chromium rounds WheelEvent.clientX/Y to CSS pixels.
    const clientX = Math.round(bounds.x + bounds.width * (a.x + b.x) / 2 / 1200);
    const clientY = Math.round(bounds.y + bounds.height * ((a.y + b.y) / 2 + 400) / 1600);
    const u = (clientX - bounds.x) / bounds.width, v = (clientY - bounds.y) / bounds.height;
    await atlas.dispatchEvent('wheel', { clientX, clientY, deltaY: -Math.log(factor) / .002 });
    await expect.poll(async () => (await atlas.boundingBox())!.width / bounds.width).toBeCloseTo(factor, 2);
    const next = (await atlas.boundingBox())!;
    expect(Math.abs(next.x + next.width * u - clientX)).toBeLessThan(1);
    expect(Math.abs(next.y + next.height * v - clientY)).toBeLessThan(1);
  };
  await wheel(1.5);
  await expect(page.locator('[data-terra] [data-route]')).toHaveCount(0);
  await expect(page.locator('[data-local-story]')).toHaveCount(0);
  await expect(page.locator('[data-detail]')).toHaveCount(0);
  await wheel(2.1 / 1.5);
  await expect(page.locator('[data-landmark=chernobog]')).toBeAttached();
  await expect(page.locator('[data-landmark=lungmen]')).toBeAttached();
  await expect(page.locator('[data-local-story], [data-local-from], [data-read]')).toHaveCount(0);
  await expect(page).not.toHaveURL(/story=/);
  for (const id of ['chernobog', 'lungmen']) await expect(tile(id, 'medium')).toHaveAttribute('data-state', 'ready');
  await wheel(5.8 / 2.1);
  await expect(tile('lungmen', 'full')).toHaveAttribute('data-state', 'ready');
  await expect(tile('chernobog', 'full')).toHaveAttribute('data-state', 'failed');
  await expect(tile('chernobog', 'medium')).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-terra] [data-route]')).toHaveCount(0);
  await expect(page.locator('[data-terra] [marker-end]')).toHaveCount(0);
  await expect(page.locator('[data-node]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(page.locator('[data-detail]')).toHaveCount(0);
  await expect(atlas).toBeVisible();
});

test('rapid zoom bursts settle on the last camera position, including after zooming back out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  const tiles = page.locator('[data-detail]');
  await expect(page.locator('[data-pin="chernobog"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const width = (await atlas.boundingBox())!.width;
  // Dispatch the burst within one sample. Reading the first frame instead
  // of the live camera skips the incoming tiles and leaves stale ones on exit.
  const burst = (factor: number) => atlas.evaluate((el, multiplier) => {
    const box = el.getBoundingClientRect();
    for (let i = 0; i < 6; i++) {
      el.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaY: -Math.log(multiplier) / (.002 * 6),
        clientX: box.left + box.width * 748 / 1200,
        clientY: box.top + box.height * 635 / 1600,
      }));
    }
  }, factor);
  await burst(2.16);
  await expect.poll(async () => (await atlas.boundingBox())!.width / width).toBeCloseTo(2.16);
  for (const id of ['chernobog', 'lungmen']) await expect(page.locator(`[data-detail="${id}"]`)).toHaveCount(1);
  await burst(1.03 / 2.16);
  await expect.poll(async () => (await atlas.boundingBox())!.width / width).toBeCloseTo(1.03);
  await expect(tiles).toHaveCount(0);
  await expect(page.locator('[data-selected-story]')).toHaveCount(0);
});

test('a real two-finger pinch updates visible detail and releases it on return to the world', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'multi-touch uses Chromium CDP on the mobile viewport');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  const tiles = page.locator('[data-detail]');
  await expect(page.locator('[data-pin="chernobog"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const box = (await atlas.boundingBox())!;
  const x = Math.round(box.x + box.width * 748 / 1200);
  const y = Math.round(box.y + box.height * 635 / 1600);
  const cdp = await page.context().newCDPSession(page);
  const pinch = async (widths: number[]) => {
    for (const [i, d] of widths.entries()) {
      await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await pinch([32, 42, 55, 61, 69]);
  await expect.poll(async () => (await atlas.boundingBox())!.width / box.width).toBeCloseTo(69 / 32);
  await expect(tiles.first()).toHaveAttribute('data-level', 'medium');
  await pinch([32, 38, 50, 65, 82, 95]);
  await expect(page.locator('[data-detail][data-level="full"]').first()).toBeAttached();
  await pinch([118, 98, 75, 50, 19]);
  await expect.poll(async () => (await atlas.boundingBox())!.width / box.width).toBeCloseTo(1.03, 2);
  await expect(tiles).toHaveCount(0);
  await expect(page.locator('[data-selected-story]')).toHaveCount(0);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
});

test('an atlas failure before hydration restores the local backup without incompatible details', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Hold the bundles long enough for the server-rendered image to fail first.
  const requests: string[] = [];
  await page.route('**/_next/static/chunks/**/*.js*', async route => {
    await new Promise(resolve => setTimeout(resolve, 375));
    await route.continue();
  });
  await page.route('**/local-terra-v50/terra*.webp*', route => route.abort('failed'));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/local-terra-')) requests.push(path);
  });
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  await expect(atlas).toBeVisible();
  const local = await atlas.evaluate((el: HTMLImageElement) => el.src.includes('/local-terra-'));
  test.skip(!local, 'the backup is exclusive to the local art review build');
  const file = (page.viewportSize()?.width ?? 1024) <= 700 ? 'terra-small.webp' : 'terra.webp';
  await expect.poll(() => atlas.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => atlas.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain('/local-terra-fallback-v50/' + file);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.locator('[data-pin="chernobog"]').evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator('[data-node][aria-current]')).toHaveText('Evil Time Part 1');
  await expect(page.locator('[data-detail]')).toHaveCount(0);
  expect(requests).toEqual(['/local-terra-v50/' + file, '/local-terra-fallback-v50/' + file]);
});

test('story pins continue the authored reading line with sparse sections and saved line positions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  await expect(page.locator('[data-pin=chernobog]')).toBeVisible();
  const current = page.locator('[data-node][aria-current]');
  const saved = {
    main_0: [0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 14, 15, 16],
    main_1: [0, 1, 3, 4, 5, 6, 7, 8, 9, 11, 13, 15],
    act16d5: Array.from({ length: 17 }, (_, i) => i),
    act6d5: [1],
    act4d0: [1],
  };
  await page.evaluate(progress => localStorage.setItem('arkpedia.story-progress.v1', JSON.stringify(progress)), saved);
  await page.reload();
  await page.locator('[data-pin=chernobog]').click();
  await expect(current).toHaveAttribute('data-story-id', 'main_2');
  await page.goto('/story?place=who-is-real');
  // Bring the Yan pin clear of both navigation bars on wider displays.
  await expect(page.locator('[data-landmark=who-is-real]')).toBeInViewport();
  await page.getByRole('region', { name: 'Story map' }).press('ArrowUp');
  await page.locator('[data-pin=sui]').click();
  await expect(current).toHaveAttribute('data-story-id', 'act15side');
  await page.evaluate(() => localStorage.setItem('arkpedia.story-reader-place.v1.main_1.0', '35'));
  await page.evaluate(() => localStorage.removeItem('arkpedia.story-progress.v1'));
  await page.goto('/story');
  await page.locator('[data-pin=chernobog]').click();
  await expect(current).toHaveAttribute('data-story-id', 'main_1');
  await page.goto('/story?place=chernobog');
  await page.locator('[data-landmark=chernobog]').click();
  await expect(current).toHaveAttribute('data-story-id', 'main_0');
});

test('Terra keeps the first wheel gesture that interrupts the flight back to the unlinked world', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story');
  const world = page.locator('[data-terra] picture img');
  const pin = page.locator('[data-pin=chernobog]');
  await expect(pin).toBeVisible();
  // Measure the overview after the initial responsive camera has settled.
  await world.evaluate(async image => {
    await Promise.all(image.closest('[data-terra-motion]')!.getAnimations().map(animation => animation.finished));
  });
  const width = (await world.boundingBox())!.width;
  const arrows = page.locator('[data-terra] [marker-end]');
  await expect(arrows).toHaveCount(0);
  await pin.click();
  await expect(page.locator('[data-node][aria-current]')).toBeFocused();
  await expect(arrows.first()).toBeAttached();
  // Interrupt at the first possible instant, before the observer reports
  // the expanded viewport that replaces the panel.
  await page.locator('[data-terra]').evaluate(terra => {
    const observer = new MutationObserver(() => {
      if (terra.getAttribute('data-focused') !== 'false') return;
      observer.disconnect();
      terra.querySelector('picture img')!.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaY: -270, clientX: 190, clientY: 215,
      }));
    });
    observer.observe(terra, { attributes: true, attributeFilter: ['data-focused'] });
  });
  await page.keyboard.press('Escape');
  await expect(arrows).toHaveCount(0);
  await page.waitForTimeout(740); // Inspect the camera after the original transition duration.
  expect((await world.boundingBox())!.width / width).toBeCloseTo(Math.exp(.54), 2);
  await expect(page.locator('[data-local-story]')).toHaveCount(0);
  await expect(arrows).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(arrows).toHaveCount(0);
});

test('the Yan painting is a local story target only, never visible or clickable on the wide map', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1366, height: 768 });
  const requests: string[] = [];
  page.on('request', req => { if (req.url().includes('who-is-real.webp')) requests.push(req.url()); });
  await page.addInitScript(standardTerraDevice);
  await page.addInitScript(() => localStorage.setItem('arkpedia.story-progress.v1', JSON.stringify({
    act16d5: Array.from({ length: 17 }, (_, i) => i),
  })));
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  const model = page.locator('[data-local-landmark="who-is-real"]');
  const tile = page.locator('[data-detail="who-is-real"]');
  const card = page.locator('[data-local-story="act16d5"]');
  await expect(page.locator('[data-pin=sui]')).toBeVisible();
  const bounds = (await atlas.boundingBox())!;
  const { focus } = sites.find(site => site.key === 'who-is-real')!;
  const clickSite = async () => {
    const rect = (await atlas.boundingBox())!;
    await page.mouse.click(rect.x + rect.width * focus.x / 1200, rect.y + rect.height * (focus.y + 400) / 1600);
  };
  // Zoom toward the far edge to keep the scroll among the nearest tiles
  // in the capped detail budget. Click the painted centre at each scale.
  const clientX = Math.round(bounds.x + bounds.width * (focus.x + 100) / 1200);
  const clientY = Math.round(bounds.y + bounds.height * (focus.y + 340) / 1600);
  const wheel = (factor: number) => atlas.dispatchEvent('wheel', { clientX, clientY, deltaY: -Math.log(factor) / .002 });
  await clickSite();
  await expect(page.locator('[data-selected-story]')).toHaveCount(0);
  await wheel(1.96);
  await expect(page.locator('[data-detail=sui]')).toBeAttached();
  await expect(model).toHaveCount(0);
  await expect(tile).toHaveCount(0);
  await expect(card).toHaveCount(0);
  expect(requests).toEqual([]);
  await wheel(2.35 / 1.96);
  await expect(model).toBeInViewport();
  await expect(card).toHaveCount(0);
  await expect(tile).toHaveAttribute('data-state', 'ready');
  await wheel(1.93 / 2.35);
  await expect(model).toBeInViewport();
  await expect(card).toHaveCount(0);
  await wheel(1.78 / 1.93);
  await expect(card).toHaveCount(0);
  await expect(model).toHaveCount(0);
  await expect(tile).toHaveCount(0);
  await wheel(3 / 1.78);
  await expect(model).toBeInViewport();
  await clickSite();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'act16d5');
  await expect(page.locator('[data-site="who-is-real"]')).toBeVisible();
  await expect(model).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(model).toBeInViewport();
  await expect.poll(async () => (await atlas.boundingBox())!.width / bounds.width).toBeCloseTo(3, 3);
  await expect(card).toHaveCount(0);
  await expect(page.locator('[data-selected-story]')).toHaveCount(0);
  await page.getByRole('region', { name: 'Story map' }).press('Home');
  await expect(tile).toHaveCount(0);
  await expect(model).toHaveCount(0);
});

test('a missing local painting leaves search usable and no invisible target', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/who-is-real.webp*', route => route.abort());
  await page.route('**/terra-local.webp*', route => route.abort());
  await page.goto('/story?place=who-is-real');
  await expect(page.locator('[data-detail="who-is-real"]')).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('[data-local-grid]')).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('[data-local-landmark=who-is-real]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Search stories' }).click();
  const search = page.getByRole('combobox', { name: 'Search stories' });
  await search.fill('Who Is Real');
  await search.press('Enter');
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'act16d5');
  await expect(page.locator('[data-site=sui]')).toBeVisible();
  await expect(page.locator('[data-inspect]')).toHaveCount(0);
});

test('Iberian coastal models open their own stories and leaving inspection restores directional reading', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?place=iberia');
  const current = page.locator('[data-node][aria-current]');
  const coast = page.locator('[data-local-landmark="under-tides"]');
  await expect(coast).toBeInViewport();
  await expect(page.locator('[data-local-landmark="stultifera-navis"]')).toBeInViewport();
  await expect(coast).toHaveAccessibleName('Under Tides');
  await expect(page.locator('[data-local-story], [data-local-from], [data-read], [data-route]')).toHaveCount(0);
  await expect(page.locator('[data-terra-effect]')).toHaveCount(0);
  const title = page.locator('[data-site-title]');
  await coast.focus();
  await expect(coast.locator('svg')).toBeVisible();
  await expect(title).toHaveCount(0);
  const ship = page.locator('[data-landmark="stultifera-navis"]');
  await ship.focus();
  await expect(ship).toHaveAccessibleName('Stultifera Navis');
  await expect(title).toHaveCount(0);
  await ship.blur();
  await expect(title).toHaveCount(0);
  if (isMobile) await coast.tap();
  else {
    await coast.hover();
    await expect(title).toHaveCount(0);
    await coast.click();
  }
  await expect(title).toHaveCount(0);
  await expect(current).toHaveAttribute('data-story-id', 'act18d3');
  await expect(page.locator('[data-site="under-tides"]')).toBeVisible();
  await expect(page.locator('[data-region]')).toHaveText('Iberia');
  const inspect = page.locator('[data-inspect]');
  await inspect.click();
  await expect(inspect).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(inspect).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press(isMobile ? 'ArrowDown' : 'ArrowRight');
  await expect(current).toHaveAttribute('data-story-id', 'act17side');
  await expect(page.locator('[data-site="stultifera-navis"]')).toBeVisible();
  await expect(page.locator('[data-region]')).toHaveText('Iberia');
});

test('when 3D effects fail, map plumes and streams animate and the reader can pause both', async ({ page }) => {
  await page.route('**/map-motion-v17/**', route => route.abort());
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: location.search.includes('slow=1') ? 4 : 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: location.search.includes('low=1') ? 4 : 8 });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story?place=victoria');
  const smoke = page.locator('[data-effect-site="victoria"] [data-terra-effect="steam"]');
  await expect(smoke).toHaveCount(4);
  const phases = await smoke.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationDelay));
  expect(new Set(phases).size).toBe(4);
  // Sample a cycle without relying on the host frame rate.
  const movement = (node: Element) => {
    const animation = node.getAnimations()[0];
    const { delay = 0, duration } = animation.effect!.getTiming();
    const cycle = Math.ceil(Math.abs(delay) / Number(duration));
    animation.pause();
    const at = (fraction: number) => {
      animation.currentTime = delay + (cycle + fraction) * Number(duration);
      return { y: node.getBoundingClientRect().top, opacity: Number(getComputedStyle(node).opacity) };
    };
    const early = at(.15), late = at(.86);
    animation.play();
    return { dy: late.y - early.y, fade: early.opacity - late.opacity };
  };
  const plume = await smoke.first().evaluate(movement);
  expect(plume.dy).toBeLessThan(-10);
  expect(plume.fade).toBeGreaterThan(.4);
  const menu = page.getByRole('button', { name: 'More reading options' });
  await menu.click();
  await page.getByRole('button', { name: 'Pause map animations' }).click();
  await expect(menu).toBeFocused();
  const accents = page.locator('[data-terra-effect]');
  await expect(accents).toHaveCount(0);
  await page.goto('/story?place=sami');
  await expect(page.locator('[data-detail="sami"][data-state="ready"]')).toBeAttached();
  await expect(accents).toHaveCount(0);
  await menu.click();
  await page.getByRole('button', { name: 'Resume map animations' }).click();
  const stream = page.locator('[data-effect-site="sami"] [data-terra-effect="water"]');
  await expect(stream).toHaveCount(4);
  expect((await stream.first().evaluate(movement)).dy).toBeGreaterThan(10);
  for (const mode of ['slow', 'low']) {
    await page.goto('/story?place=victoria&' + mode + '=1');
    await expect(page.locator('[data-detail="victoria"][data-state="ready"]').first()).toBeAttached();
    await expect(accents).toHaveCount(0);
    await menu.click();
    await expect(page.getByRole('button', { name: /map animations/ })).toHaveCount(0);
  }
});

test('the visible atlas animates within budget and native terrain arrives only up close', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    Object.defineProperty(navigator, 'connection', { value: { saveData: location.search.includes('save=1') } });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story');
  const accents = page.locator('[data-terra-effect]');
  const ground = page.locator('[data-terrain]');
  await expect(accents.first()).toBeAttached();
  expect(await accents.count()).toBeLessThanOrEqual(5);
  await expect(page.locator('[data-terra-cue]')).toHaveCount(0);
  await expect(page.locator('[data-detail], [data-terrain], [data-local-story]')).toHaveCount(0);
  await page.goto('/story?place=stultifera-navis');
  await expect(page.locator('[data-terra-effect="beacon"]')).toBeInViewport();
  expect(await accents.count()).toBeLessThanOrEqual(16);
  await expect(page.locator('[data-terrain][data-state="ready"]').first()).toBeAttached();
  expect(await ground.count()).toBeLessThanOrEqual(6);
  // The two responsive overview images and every visible tier must change
  // URLs when the corresponding source pixels change during local review.
  const unversioned = await page.locator('[data-terra] picture source, [data-terra] picture img, [data-terrain], [data-detail], [data-local-grid]')
    .evaluateAll(images => images.flatMap(el => {
      const url = new URL(el.getAttribute(el.tagName === 'SOURCE' ? 'srcset' : 'src')!, location.href);
      return url.pathname.startsWith('/local-terra-v50/') && !url.searchParams.get('v') ? [url.pathname] : [];
    }));
  expect(unversioned).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(accents).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/story?place=lake-silberneherze');
  await expect(page.locator('[data-effect-site="lake-silberneherze"] [data-terra-effect="snow"]')).toBeInViewport();
  await page.goto('/story?place=lungmen-new-year');
  await expect(page.locator('[data-terra-effect="fireworks"]')).toBeInViewport();
  const screen = page.locator('[data-effect-site="lungmen-new-year"] [data-terra-cue="scan"]');
  await expect(screen).toBeInViewport();
  await expect(screen).toHaveCSS('animation-name', 'terra-scan');
  // The local review serves binary meshes; the published atlas wraps them in JSON.
  await page.route(/\/map-motion-v17\/crimson-castle\.(?:bin|json)(?:\?|$)/, route => route.abort());
  await page.goto('/story?place=crimson-castle');
  const candles = page.locator('[data-effect-site="crimson-castle"] [data-terra-cue="flicker"]');
  await expect(candles).toHaveCount(2);
  await expect(candles.first()).toHaveCSS('animation-name', 'terra-flicker');
  expect(await accents.count()).toBeLessThanOrEqual(16);
  await page.goto('/story?place=sal-viento&save=1');
  await expect(page.locator('[data-local-landmark="under-tides"]')).toBeInViewport();
  await expect(ground).toHaveCount(0);
  await expect(accents).toHaveCount(0);
});

for (const id of ['act21mini', 'act50side']) {
  const site = sites.find(item => item.story === id);
  if (!site) continue;
  test(`the ${id} library landmark focuses one clickable cover from map, search and chapter links`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/story?place=' + site.key);
    const model = page.locator(`[data-local-landmark="${site.key}"]`);
    await expect(model).toBeInViewport();
    const before = await page.locator('[data-terra] picture img').boundingBox();
    const title = id === 'act21mini' ? 'Bolívar Diagnosed' : 'Thunder in the Azure Dream';
    const card = page.locator('[data-node]');
    const lens = page.locator('[data-inspect]');
    const selected = async () => {
      await expect(page.locator(`[data-site="${site.key}"]`)).toBeInViewport();
      await expect(lens).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('[data-ground-ring] ellipse')).toBeVisible();
      await expect(card).toHaveCount(1);
      await expect(card).toHaveAttribute('aria-current', 'true');
      await expect(card).toHaveAttribute('data-story-id', id);
      await expect(card).toContainText(title);
      await expect(card).toBeInViewport({ ratio: .98 });
      await expect(card.locator('img')).toHaveAttribute('src', new RegExp('timo-' + id));
      await expect(page.locator('[data-route], [data-terra-model], .story-chapter-dialog')).toHaveCount(0);
      await expect(page.locator('[data-selected-story]')).toContainText(title);
      await expect(page).toHaveURL(new RegExp('story=' + id));
      await expect(page.getByRole('link', { name: 'Open story' })).toHaveAttribute('href', '/story?chapter=' + id);
    };
    await model.click();
    await selected();
    await expect(card).toBeFocused();
    await card.press('ArrowRight');
    await card.press('Enter');
    await expect(page.locator('.story-chapter-dialog')).toBeVisible();
    await expect(page).toHaveURL(new RegExp('chapter=' + id));
    await page.keyboard.press('Escape');
    await selected();
    await expect(card).toBeFocused();
    await lens.press('Enter');
    await expect(lens).toHaveAttribute('aria-pressed', 'true');
    await expect(card).toBeHidden();
    await page.keyboard.press('Escape');
    await selected();
    await expect(lens).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(model).toBeInViewport();
    await expect(model).toBeFocused();
    await expect.poll(() => page.locator('[data-terra] picture img').boundingBox()).toEqual(before);
    await page.getByRole('button', { name: 'Search stories' }).click();
    const search = page.getByRole('combobox', { name: 'Search stories' });
    await search.fill(id === 'act21mini' ? 'Blackflow' : 'Gyorin');
    await expect(page.getByRole('option').filter({ hasText: title })).toBeVisible();
    await search.press('Enter');
    await selected();
    await page.getByRole('button', { name: 'Back to Terra' }).first().click();
    await expect.poll(() => page.locator('[data-terra] picture img').boundingBox()).toEqual(before);
    await page.goto('/story?chapter=' + id);
    await expect(page.locator('.story-chapter-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Show on map' }).click();
    await selected();
  });
}

test('a fast regional drag retains each painting and sharpens on a pause before release', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(limited => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: limited ? 4 : 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: limited ? 4 : 8 });
  }, isMobile);
  const atlas = page.locator('[data-terra-motion=atlas]');
  const surface = page.getByRole('region', { name: 'Story map' });
  const layers = () => page.locator('[data-detail], [data-terrain]').evaluateAll(images =>
    images.map(image => image.getAttribute('src')));
  const models = sites.filter(s => s.localOnly).map(({ key, focus }) => ({ key, focus }));
  for (const scale of [2.35, 6.5]) {
    await page.goto('/story?place=chernobog');
    await expect(page.locator('[data-local-grid]')).toHaveAttribute('data-state', 'ready');
    const view = (await surface.boundingBox())!;
    const x = view.x + view.width * .85, y = view.y + view.height * .5;
    const start = await atlas.evaluate(el => new DOMMatrix(getComputedStyle(el).getPropertyValue('--camera')).a);
    await atlas.dispatchEvent('wheel', { clientX: view.x + view.width / 2, clientY: y, deltaY: -Math.log(scale / start) / .002 });
    const level = scale > 4 ? 'full' : 'medium';
    await expect(page.locator(`[data-detail=chernobog][data-level=${level}]`)).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('[data-detail][data-state=loading], [data-terrain][data-state=loading]')).toHaveCount(0);
    const initial = await layers();
    const before = (await atlas.boundingBox())!;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - view.width * .7, y, { steps: 9 });
    // Hold the drag across several sampling intervals. A new city may
    // already be on screen before the camera's next visibility sample.
    const visible = await atlas.evaluate((el, local) => {
      const frame = el.closest('[role=region]')!.getBoundingClientRect();
      const b = el.getBoundingClientRect(), k = b.width / 1200;
      return local.filter(({ focus }) => b.left + k * focus.x > frame.left && b.left + k * focus.x < frame.right &&
        b.top + k * focus.y > frame.top && b.top + k * focus.y < frame.bottom).map(({ key }) => ({
          key, count: el.querySelectorAll(`[data-detail="${key}"][data-state=ready], [data-preview="${key}"]`).length,
        }));
    }, models);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.filter(site => site.count !== 1)).toEqual([]);
    // The destination gets sharp even if the finger is still down.
    await expect.poll(layers).not.toEqual(initial);
    await expect(surface).toHaveAttribute('data-drag', '');
    expect(before.x - (await atlas.boundingBox())!.x).toBeCloseTo(view.width * .7, -1);
    await page.mouse.up();
    for (const { key } of visible) await expect(page.locator(`[data-local-landmark="${key}"]`)).toBeInViewport();
    await expect(page.locator('[data-selected-story]')).toHaveCount(0);
  }
});

test('a shared sheet fills regional gaps without painting through decoded details or exposing blank targets', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(limited => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: limited ? 4 : 8 });
    Object.defineProperty(navigator, 'deviceMemory', { value: limited ? 4 : 8 });
    Object.defineProperty(navigator, 'connection', { value: { saveData: limited } });
  }, isMobile);
  const sheets: string[] = [];
  page.on('request', request => { if (request.url().includes('/terra-local.webp')) sheets.push(request.url()); });
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  const source = page.locator('[data-local-grid]');
  const site = page.locator('[data-landmark="chernobog"]');
  await expect(site).toBeInViewport();
  const map = (await atlas.boundingBox())!;
  const zoom = (factor: number) => atlas.dispatchEvent('wheel', {
    clientX: Math.round(map.x + map.width * 735 / 1200),
    clientY: Math.round(map.y + map.width * 635 / 1200),
    deltaY: -Math.log(factor) / .002,
  });
  await zoom(1.96);
  await expect(page.locator('[data-detail]').first()).toBeAttached();
  await expect(source).toHaveCount(0);
  expect(sheets).toEqual([]);
  await zoom(2.06 / 1.96);
  await expect(source).toHaveAttribute('data-state', 'ready');
  const assertComplete = async () => {
    await expect(page.locator('[data-detail][data-state="loading"]')).toHaveCount(0);
    expect(await page.locator('[data-detail]').count()).toBeLessThanOrEqual(isMobile ? 12 : 20);
    expect(await page.locator('[data-detail][data-level="full"]').count()).toBeLessThanOrEqual(isMobile ? 3 : 6);
    await expect.poll(() => atlas.evaluate((el, models) => {
      const frame = el.closest('[role=region]')!.getBoundingClientRect();
      const bounds = el.getBoundingClientRect(), scale = bounds.width / 1200;
      const expected = models.filter(({ bounds: [x1, y1, x2, y2] }) =>
        bounds.left + x2 * scale > frame.left && bounds.left + x1 * scale < frame.right &&
        bounds.top + (y2 + 400) * scale > frame.top && bounds.top + (y1 + 400) * scale < frame.bottom);
      const missing = expected.filter(({ key }) => !document.querySelector(`[data-local-landmark="${key}"]`) ||
        document.querySelectorAll(`[data-detail="${key}"][data-state="ready"], [data-preview="${key}"]`).length !== 1);
      return { missing: missing.map(site => site.key), extra: document.querySelectorAll('[data-local-landmark]').length - expected.length };
    }, sites.filter(site => site.localOnly).map(({ key, bounds }) => ({ key, bounds })))).toEqual({ missing: [], extra: 0 });
    await expect(page.locator('[data-preview]').first()).toBeAttached();
    await expect(page.locator('[data-node], [data-route], [data-read]')).toHaveCount(0);
  };
  await assertComplete();
  await zoom(1.83 / 2.06);
  await expect.poll(async () => (await atlas.boundingBox())!.width / map.width).toBeCloseTo(1.83, 2);
  await assertComplete();
  expect(sheets).toHaveLength(1);
  await zoom(1.79 / 1.83);
  await expect(page.locator('[data-local-grid], [data-preview], [data-local-landmark]')).toHaveCount(0);
});

test('the local sheet can replace failed detail once decoded and never follows a selected story', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let resume!: () => void;
  const held = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/terra-local.webp*', async route => { await held; await route.continue(); });
  await page.route('**/who-is-real.webp*', route => route.abort());
  await page.goto('/story?place=who-is-real', { waitUntil: 'domcontentloaded' });
  const model = page.locator('[data-local-landmark=who-is-real]');
  await expect(page.locator('[data-local-grid]')).toHaveAttribute('data-state', 'loading');
  await expect(page.locator('[data-detail=who-is-real]')).toHaveAttribute('data-state', 'failed');
  await expect(model).toHaveCount(0);
  resume();
  await expect(page.locator('[data-preview=who-is-real]')).toBeInViewport();
  await expect(model).toBeInViewport();
  await model.click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'act16d5');
  await expect(page.locator('[data-local-grid], [data-preview], [data-local-landmark]')).toHaveCount(0);
  await expect(page.locator('[data-site=sui]')).toBeVisible();
});

test('regional zoom keeps every country emblem beside its name and clear of local models', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  await expect(page.locator('[data-landmark=chernobog]')).toBeInViewport();
  await page.evaluate(() => document.fonts.ready);
  const map = (await atlas.boundingBox())!;
  const pins = page.locator('[data-pin]');
  await expect(pins).toHaveCount(22);
  let zoom = 1;
  for (const to of [2.06, 1.83, 3.8, 5.6]) {
    await atlas.dispatchEvent('wheel', {
      clientX: map.x + map.width * 597 / 1200, clientY: map.y + map.width * 690 / 1200,
      deltaY: -Math.log(to / zoom) / .002,
    });
    zoom = to;
    await expect.poll(async () => (await atlas.boundingBox())!.width / map.width).toBeCloseTo(to, 2);
    await expect(page.locator('[data-regional=true]')).toBeVisible();
    const boxes = await pins.evaluateAll(items => {
      const map = document.querySelector('[data-terra] picture img')!.getBoundingClientRect();
      const k = map.width / 1200;
      return items.map(pin => {
        const image = pin.querySelector('img')!.getBoundingClientRect();
        const text = pin.querySelector('span')!.getBoundingClientRect();
        return {
          id: pin.getAttribute('data-pin'), icon: image.width,
          left: (image.left - map.left) / k, right: (text.right - map.left) / k,
          top: (Math.min(image.top, text.top) - map.top) / k - 400,
          bottom: (Math.max(image.bottom, text.bottom) - map.top) / k - 400,
        };
      });
    });
    for (const [i, box] of boxes.entries()) {
      expect(box.icon, box.id!).toBeGreaterThan(10);
      expect(boxes.slice(0, i).filter(other => crossesBox(box, other)), box.id!).toEqual([]);
      expect(TERRA_SITES.filter(site => coversModel(box, site)).map(site => site.key), box.id!).toEqual([]);
    }
  }
});

test('intermediate zoom leaves country labels anchored clear of the cities', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  const atlas = page.locator('[data-terra] picture img');
  await expect(page.locator('[data-landmark=chernobog]')).toBeInViewport();
  await page.evaluate(() => document.fonts.ready);
  const map = (await atlas.boundingBox())!;
  const positions = async () => atlas.evaluate(el => {
    const rect = el.getBoundingClientRect(), scale = rect.width / 1200;
    const ids = ['sui', 'lungmen', 'ursus', 'chernobog'];
    return ids.map(id => {
      const r = document.querySelector(`[data-pin="${id}"]`)!.getBoundingClientRect();
      return [Math.round(((r.left + r.right) / 2 - rect.x) / scale), Math.round(((r.top + r.bottom) / 2 - rect.y) / scale)];
    });
  });
  const wide = await positions();
  let zoom = 1;
  for (const to of [1.4, 1.55, 1.75, 1.98]) {
    await atlas.dispatchEvent('wheel', { clientX: 212, clientY: 288, deltaY: -Math.log(to / zoom) / .002 });
    await expect.poll(async () => (await atlas.boundingBox())!.width / map.width).toBeCloseTo(to, 2);
    expect(await positions()).toEqual(wide);
    zoom = to;
  }
});

test('place searches name the depicted vignette while keeping its anthology title', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  for (const [query, collection, region, scene] of [
    ['Crisscrossing Shadows', 'Rewinding Breeze', 'Rhodes Island', 'Crisscrossing Shadows'],
    ['Lungmen Bridge', 'Beyond Here', 'Lungmen', 'No Sequel'],
    ['North of Iberia', 'Preluding Lights', 'Iberia', 'Forgotten Lighthouse'],
    ['Siesta hotel', 'To Be Continued', 'Siesta', 'Harmony in Difference'],
    ['Blesk', 'Abnormal Spectrum', 'Ursus', 'Bresk'],
    ['Lab Six', 'Critical Phase Transition', 'Ursus', 'Zelgrad'],
  ]) {
    await page.getByRole('button', { name: 'Search stories' }).click();
    const input = page.getByRole('combobox', { name: 'Search stories' });
    await input.fill(query);
    await input.press('Enter');
    await expect(page.locator('[data-node][aria-current]')).toContainText(collection);
    await expect(page.locator('[data-region]')).toHaveText(region);
    await expect(page.locator('[data-selected-story]')).toContainText(scene);
  }
});

test('unselecting a story preserves the regional pan and hysteresis after navigation, inspection and zoom', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?place=under-tides');
  const atlas = page.locator('[data-terra] picture img');
  const coast = page.locator('[data-landmark=under-tides]');
  const surface = page.getByRole('region', { name: 'Story map' });
  await expect(coast).toBeInViewport();
  const model = (await coast.boundingBox())!;
  const x = model.x + model.width / 2, y = model.y + model.height / 2;
  // At 1.93× the regional layer stays open only when approached from above.
  const start = await atlas.evaluate(image => new DOMMatrix(getComputedStyle(image).getPropertyValue('--camera')).a);
  await atlas.dispatchEvent('wheel', { clientX: x, clientY: y, deltaY: -Math.log(1.93 / start) / .002 });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 48, y + 31, { steps: 5 });
  await page.mouse.up();
  await expect(coast).toBeInViewport();
  const before = (await atlas.boundingBox())!;
  // Open water south-east of Sal Viento. Home is an explicit reset.
  const coastFocus = sites.find(s => s.key === 'under-tides')!.focus;
  await page.mouse.click(before.x + (coastFocus.x + 26) * before.width / 1200,
    before.y + (400 + coastFocus.y + 54) * before.height / 1600);
  expect(await atlas.boundingBox()).toEqual(before);
  for (const close of ['escape', 'back', 'terrain']) {
    await coast.click();
    const story = page.locator('[data-node][aria-current]');
    await expect(story).toHaveAttribute('data-story-id', 'act18d3');
    await page.keyboard.press(isMobile ? 'ArrowDown' : 'ArrowRight');
    await expect(story).toHaveAttribute('data-story-id', 'act17side');
    await page.locator('[data-inspect]').click();
    await expect(page.locator('[data-inspecting=true]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    // Empty terrain keeps the displayed projection. Explicit returns
    // restore the pre-selection regional camera instead.
    const expected = close === 'terrain' ? await atlas.boundingBox() : before;
    if (close === 'terrain') await surface.dispatchEvent('click');
    else if (close === 'escape') await page.keyboard.press('Escape');
    else await page.getByRole('button', { name: 'Back to Terra' }).click();
    await expect(story).toHaveCount(0);
    await expect(coast).toBeInViewport();
    await expect.poll(() => atlas.boundingBox()).toEqual(expected);
    await expect(page.locator('[data-regional=true]')).toBeVisible();
    await expect(page.locator('[data-read], [data-route]')).toHaveCount(0);
  }
  await surface.press('Home');
  await expect(page.locator('[data-regional=true]')).toHaveCount(0);
  await expect(coast).toHaveCount(0);
});

test('a miniature takes a direct path into focus while its full-size image is pending', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 }));
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  // Exercise the sheet-to-full transition even on dense phones that
  // would normally have already decoded a sharper medium tile.
  await page.route(/\/sites\/(?:medium\/)?under-tides\.webp/, async route => { await held; await route.continue(); });
  try {
    await page.goto('/story?place=iberia', { waitUntil: 'domcontentloaded' });
    const model = page.locator('[data-landmark=under-tides]');
    await expect(model).toBeInViewport();
    await expect(page.locator('[data-preview=under-tides]')).toBeInViewport();
    const focus = sites.find(s => s.key === 'under-tides')!.focus;
    const rows = await model.evaluate(async (button, point) => {
      const image = document.querySelector('[data-terra] picture img')!;
      const read = () => {
        const box = image.getBoundingClientRect();
        const scale = box.width / 1200;
        return [box.left + point.x * scale, box.top + (400 + point.y) * scale, scale];
      };
      const before = read();
      (button as HTMLButtonElement).click();
      await new Promise(requestAnimationFrame);
      const flight = image.closest('[data-terra-motion=atlas]')!.getAnimations()
        .find(animation => (animation as CSSTransition).transitionProperty === 'transform')!;
      flight.pause();
      const duration = Number(flight.effect!.getComputedTiming().duration);
      const samples = Array.from({ length: 17 }, (_, i) => {
        flight.currentTime = duration * i / 16;
        return read();
      });
      flight.finish();
      return [before, ...samples];
    }, focus);
    for (let i = 0; i < 3; i++) {
      const path = rows.reduce((d, p, j) => d + (j ? Math.abs(p[i] - rows[j - 1][i]) : 0), 0);
      expect(Math.abs(rows[1][i] - rows[0][i])).toBeLessThan(.06);
      expect(path - Math.abs(rows.at(-1)![i] - rows[0][i])).toBeLessThan(.1);
    }
    await expect(page.locator('[data-detail=under-tides][data-level=full]')).toHaveAttribute('data-state', 'loading');
    await expect(page.locator('[data-carry=under-tides]')).toBeInViewport();
    await expect(page.locator('[data-site=under-tides]')).toBeInViewport();
    await expect(page.locator('[data-preview], [data-landmark]')).toHaveCount(0);
  } finally { release(); }
  await expect(page.locator('[data-detail=under-tides][data-state=ready]')).toBeAttached();
  await expect(page.locator('[data-carry]')).toHaveCount(0);
});

test('the northern Stargate is reachable through place links, the free camera and its Sami reading route', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?place=north-pole');
  const target = page.locator('[data-landmark=joklumarkar-gate]');
  await expect(target).toBeInViewport({ ratio: .99 });
  const image = page.locator('[data-terra] picture img');
  const start = await image.boundingBox();
  await target.click();
  await expect(page.locator('[data-selected-story]')).toContainText('Infy Icefield');
  await expect(page.locator('[data-selected-story]')).toContainText('Stargate');
  await expect(page.getByRole('combobox', { name: 'Storyline' })).toContainText('Sami');
  await page.keyboard.press('Escape');
  await expect.poll(() => image.boundingBox()).toEqual(start);
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 26, y + 48, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await target.boundingBox())!.y - box.y).toBeCloseTo(48, 1);
});


test('a selected local story preserves fine detail on neighboring cities', async ({ page }) => {
  await page.setViewportSize({ width: 1095, height: 706 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?story=act29side');
  const subject = page.locator('[data-detail=zwillingsturme][data-level=full]');
  const neighbor = page.locator('[data-terra-relief] [data-neighbor=laterano]');
  await expect(subject).toHaveAttribute('data-state', 'ready');
  await expect(neighbor).toHaveAttribute('data-state', 'ready');
  await expect(neighbor).toBeInViewport();
  // Neighbours keep their detail beneath the shade. The selected tile
  // sits above it even when the user disables all movement.
  const shade = page.locator('[data-terra-shade]');
  await expect(shade).toHaveCSS('opacity', '0.77');
  await expect(shade).toHaveCSS('transition-duration', '0s');
  const level = await shade.evaluate(el => +getComputedStyle(el).zIndex);
  expect(await subject.evaluate(el => +getComputedStyle(el).zIndex)).toBeGreaterThan(level);
  expect(await neighbor.evaluate(el => +getComputedStyle(el).zIndex)).toBeLessThan(level);
  await expect(page.locator('[data-terra-relief]')).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-local-landmark], [data-local-grid], canvas[data-terra-motion]')).toHaveCount(0);
  await page.locator('[data-inspect]').click();
  await expect(neighbor).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(subject).toHaveAttribute('data-state', 'ready');
  await expect(neighbor).toHaveAttribute('data-state', 'ready');
});

test('focused stories label the illustrated setting, independently of the reading group', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [story, site, name] of [
    ['main_6', 'frost-rings', 'Lungmen'],
    ['main_7', 'core-city', 'Chernobog'],
    ['act18d0', 'reefsteep-market', 'Sargon'],
    ['act45side', 'castle-of-dreams', 'Victoria'],
    ['rogue_1', 'crimson-castle', 'Victoria'],
    ['act16d5', 'who-is-real', 'Yan'],
  ]) {
    await page.goto('/story?story=' + story, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-site="' + site + '"] [data-region]')).toHaveText(name);
    await expect(page.locator('[data-selected-story]')).toContainText(name);
    await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', story);
    const tile = page.locator('[data-detail="' + site + '"][data-state=ready]');
    await expect(tile).toBeInViewport();
    const model = sites.find(s => s.key === site)!;
    const delta = await tile.evaluate((element, model) => {
      const atlas = document.querySelector('[data-terra] picture img')!.getBoundingClientRect();
      const scale = atlas.width / 1200;
      const box = element.getBoundingClientRect();
      return Math.hypot(box.x + box.width / 2 - atlas.x - scale * model.x,
        box.y + box.height / 2 - atlas.y - scale * (400 + model.y));
    }, model);
    expect(delta).toBeLessThan(.02);
  }
});

test('keyboard focus keeps an adjacent whole tile clickable across overlapping model bounds', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story?place=act14side');
  const ridge = page.locator('[data-landmark=kjerag]');
  const city = page.locator('[data-landmark=kazimierz]');
  await expect(ridge).toBeInViewport();
  await expect(city).toBeAttached();
  await page.keyboard.press('Tab');
  await ridge.focus();
  await expect(ridge.locator('polygon')).toBeVisible();
  const cell = terraYaw(487.5, 282.75);
  const [x, y, z] = sites.find(s => s.key === 'kazimierz')!.ground.cells.find(([cx, cy]) =>
    Math.hypot(cx - cell.x, cy - cell.y) < 1e-6)!;
  const point = await ridge.evaluate((button, [x, y, z]) => {
    const rect = button.getBoundingClientRect();
    const map = document.querySelector('[data-terra-motion=atlas]')!.getBoundingClientRect();
    const px = map.left + x * map.width / 1200;
    const py = map.top + (y + 7 - z) * map.width / 1200;
    return { x: px, y: py, insideBox: px > rect.left && px < rect.right && py > rect.top && py < rect.bottom,
      hit: document.elementFromPoint(px, py)?.closest('[data-landmark]')?.getAttribute('data-landmark') };
  }, [x, y, z]);
  expect(point.insideBox).toBe(true);
  expect(point.hit).toBe('kazimierz');
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('[data-site=kazimierz]')).toBeVisible();
});

test('route outlines and active highlights stop at the arrow notch, clear of the card', async ({ page }) => {
  await page.goto('/story?story=act13side');
  const active = page.locator('[data-route][marker-end="url(#route-bright)"]').first();
  await expect(active).toBeAttached();
  const shapes = await page.locator('[data-terra] marker[id^="route-"]').evaluateAll(markers =>
    markers.map(marker => {
      const arrow = marker as SVGMarkerElement;
      return [arrow.refX.baseVal.value, arrow.refY.baseVal.value, arrow.orientType.baseVal,
        arrow.markerWidth.baseVal.value / arrow.viewBox.baseVal.width];
    }));
  expect(shapes).toEqual(Array(3).fill([6, 10, 1, 1])); // rear notch, auto orientation, unit scale
  const layers = await active.evaluate(path => Array.from(path.parentElement!.querySelectorAll('path'), line =>
    [line.getAttribute('d') === path.getAttribute('d'), getComputedStyle(line).strokeLinecap]));
  expect(layers).toEqual(Array(3).fill([true, 'butt'])); // backing, shaft, animated trace
});

test('site navigation overlays Terra and leaves room for sticky story controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  const header = page.locator('.story-site-header');
  const nav = page.locator('[data-story-nav]');
  const map = page.locator('[data-terra]');
  await expect(nav).toBeVisible();
  await expect.poll(async () => {
    const frame = (await map.boundingBox())!;
    return frame.y === (await header.boundingBox())!.height && frame.y + frame.height === page.viewportSize()!.height;
  }).toBe(true);
  const phone = await header.locator('.mobile-nav-bar').isVisible();
  await header.locator(phone ? '.mobile-nav-menu-btn' : '.site-nav-trigger').first().click();
  const popup = header.locator(phone ? '.mobile-nav-drawer.open' : '.site-nav-pop');
  await popup.locator('a[href]').first().click({ trial: true });
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await nav.locator('[data-section=list]').click();
  const filters = page.locator('.story-library-tools');
  await expect(filters).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 560));
  await expect.poll(async () => {
    const site = (await header.boundingBox())!;
    const story = (await nav.boundingBox())!;
    return story.y === site.height && (await filters.boundingBox())!.y >= story.y + story.height - 1;
  }).toBe(true);
});
