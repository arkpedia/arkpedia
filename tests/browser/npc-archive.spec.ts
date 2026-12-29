import { expect, test, type Page } from '@playwright/test';

const figure = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1800"><path d="M0 0h1600v1800H0z" fill="grey"/></svg>' };
const fullArt = /\/assets\/dyn\/avg\/characters\/|\/avgs\/npcs\/|\/skin\/char_|arknights\.wiki\.gg\/images\/|\/content-art\/story-npcs\//;
const npc = (page: Page, name: string) => page.getByRole('button', { name: 'View ' + name + ' artwork', exact: true });
const choose = async (page: Page, field: string, value: string) => {
  await page.getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('option', { name: value, exact: true }).click();
};
const details = async (page: Page) => {
  const button = page.getByRole('dialog').getByRole('button', { name: 'Details' });
  if (await button.isVisible()) await button.click();
};

test.beforeEach(async ({ page }) => {
  // The NPC index and its portraits now share the same CDN.
  await page.route('https://assets.arkpedia.net/**', route =>
    route.request().resourceType() === 'image' ? route.fulfill(figure) : route.fallback());
  await page.route(fullArt, route => route.fulfill(figure));
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('Database opens the NPC Archive after Story, then the grid grows without fetching full art', async ({ page }) => {
  const images: string[] = [];
  page.on('request', request => { if (fullArt.test(request.url())) images.push(request.url()); });
  await page.goto('/npcs?q=Jun');
  await expect(npc(page, 'Jun')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Open navigation menu' });
  const database = page.getByRole('button', { name: 'Database', exact: true });
  if (await menu.isVisible()) {
    await menu.click();
    await expect(database).toHaveAttribute('aria-expanded', 'true');
  } else await database.click();
  const link = page.getByRole('link', { name: 'NPC Archive', exact: true });
  await expect(link).toHaveAttribute('href', '/npcs');
  expect(await link.evaluate(item => [item.previousElementSibling?.getAttribute('href'), item.nextElementSibling?.getAttribute('href')])).toEqual(['/story', '/manga']);
  await link.click();
  const cards = page.locator('[data-npc]');
  await expect(cards.nth(10)).toBeAttached();
  const initial = await cards.count();
  expect(initial).toBeLessThan(150);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(cards.nth(initial + 4)).toBeAttached();
  expect(images).toEqual([]);
  const deep = cards.nth(initial + 4);
  await deep.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await deep.click();
  await page.getByRole('button', { name: 'Close artwork' }).click();
  await expect(deep).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
  await page.getByRole('searchbox', { name: 'Search NPCs' }).fill('Space Finbeast');
  await expect(npc(page, '054')).toBeInViewport();
  await expect(page).toHaveURL(/q=Space(?:\+|%20)Finbeast/);
  await page.reload();
  await expect(npc(page, '054')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search NPCs' }).fill('no_such_npc_xyz');
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(cards.nth(10)).toBeAttached();
});

test('story, type, variant and bio filters intersect and expose sourced information only on request', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/npcs');
  const cards = page.locator('[data-npc]');
  await expect(cards.first()).toBeVisible();
  const filters = page.getByRole('button', { name: /^Filters/ });
  const phone = await filters.isVisible();
  if (phone) await filters.click();
  await choose(page, 'Story type', 'Side story');
  await choose(page, 'Story or record', 'Mansfield Break');
  await choose(page, 'Artwork', 'Multiple artworks');
  await page.getByRole('checkbox', { name: 'Official bio' }).check();
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page).toHaveURL(/story=act15d0/);
  await expect(page).toHaveURL(/bio=1/);
  await npc(page, 'Jesselton Williams').click();
  const dialog = page.getByRole('dialog', { name: 'Jesselton Williams artwork' });
  await expect(dialog).toBeVisible();
  await details(page);
  const source = dialog.getByText('Enemy archive', { exact: false });
  await expect(source).toBeHidden();
  await dialog.getByText('Official bio · spoilers').click();
  await expect(source).toBeVisible();
  await expect(dialog.getByRole('link', { name: /Mansfield Break/ })).toHaveAttribute('href', '/story/read?chapter=act15d0&part=10#line-7');
  await expect(dialog.getByRole('link', { name: /in People/ })).toHaveAttribute('href', '/story/people?person=act15d0_Jesselton');
  await page.keyboard.press('Escape');
  await expect(npc(page, 'Jesselton Williams')).toBeFocused();
  if (phone) await filters.click();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await choose(page, 'Sort NPCs by', 'Name');
  const first = await cards.first().getAttribute('data-npc');
  await page.getByRole('button', { name: /Switch to descending/ }).click();
  await expect(cards.first()).not.toHaveAttribute('data-npc', first!);
  await choose(page, 'Sort NPCs by', 'Appearances');
  await expect(cards.first()).toContainText(/appearances/);
  await choose(page, 'Sort NPCs by', 'Total lines');
  await expect(cards.first()).toContainText(/lines/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Jun opens one image at a time and keeps the archive and People selection intact', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (fullArt.test(request.url())) requests.push(request.url()); });
  await page.goto('/npcs?q=Jun');
  const card = npc(page, 'Jun');
  await expect(card).toBeVisible();
  await card.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Jun artwork' });
  const viewport = dialog.locator('[data-zoom]');
  await expect(viewport).toHaveAttribute('aria-busy', 'false');
  expect(requests).toHaveLength(1);
  await expect(dialog.getByRole('img')).toHaveCSS('object-fit', 'contain');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('img', { name: 'Jun artwork 2' })).toBeVisible();
  await expect(viewport).toHaveAttribute('aria-busy', 'false');
  expect(requests).toHaveLength(2);
  await viewport.focus();
  await page.keyboard.press('+');
  await expect(viewport).not.toHaveAttribute('data-zoom', '1');
  await page.keyboard.press('Home');
  await expect(viewport).toHaveAttribute('data-zoom', '1');
  await dialog.getByRole('button', { name: 'Previous artwork' }).click();
  await expect(dialog.getByRole('img', { name: 'Jun artwork 1' })).toBeVisible();
  await details(page);
  await expect(dialog.getByRole('link', { name: /First of A Thousand Autumns/ })).toHaveAttribute('href', '/story/read?chapter=act49side&part=6#line-81');
  await expect(dialog.getByText(/Official bio/)).toHaveCount(0);
  await dialog.getByRole('link', { name: 'View Jun in People' }).click();
  await expect(page).toHaveURL(/story\/people\?person=npc_Jun/);
  const portrait = npc(page, 'Jun');
  await expect(portrait).toBeVisible();
  const graph = page.locator('[data-network]');
  const camera = () => graph.evaluate(node => [node.dataset.zoom, node.dataset.centerX, node.dataset.centerY]);
  const before = await camera();
  // The very corner is inside the portrait on collapsed phones, away from the expand trigger.
  await portrait.click({ position: { x: 12, y: 12 } });
  await expect(dialog.getByRole('img', { name: 'Jun artwork 1' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(portrait).toBeFocused();
  await expect(graph.locator('[aria-current="true"]')).toHaveAttribute('data-person', 'npc_Jun');
  expect(await camera()).toEqual(before);
  await page.goBack();
  await expect(card).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search NPCs' })).toHaveValue('Jun');
});

test('Jun keeps an immediate zoom after image load and fits on a real resize or variant change', async ({ page }) => {
  await page.goto('/npcs?q=Jun');
  await npc(page, 'Jun').click();
  const dialog = page.getByRole('dialog', { name: 'Jun artwork' });
  const viewport = dialog.locator('[data-zoom]');
  await expect(viewport).toHaveAttribute('aria-busy', 'false');
  await viewport.focus();
  // Press + as soon as the second image becomes ready, before the next layout notification.
  await viewport.evaluate(element => {
    const ready = new MutationObserver(() => {
      if (element.getAttribute('aria-busy') !== 'false') return;
      ready.disconnect();
      element.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    });
    ready.observe(element, { attributes: true, attributeFilter: ['aria-busy'] });
  });
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('img', { name: 'Jun artwork 2' })).toBeVisible();
  await expect(viewport).toHaveAttribute('aria-busy', 'false');
  await viewport.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await viewport.getAttribute('data-zoom')).toBe('1.25');
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: height - 90 });
  await expect(viewport).toHaveAttribute('data-zoom', '1');
  await viewport.press('+');
  await expect(viewport).toHaveAttribute('data-zoom', '1.25');
  await dialog.getByRole('button', { name: 'Previous artwork' }).click();
  await expect(dialog.getByRole('img', { name: 'Jun artwork 1' })).toBeVisible();
  await expect(viewport).toHaveAttribute('data-zoom', '1');
});

test('Paganini keeps keyboard navigation after pointer zoom, fit and variant switches', async ({ page }) => {
  await page.goto('/npcs?q=Paganini');
  await npc(page, 'Paganini').click();
  const dialog = page.getByRole('dialog', { name: 'Paganini artwork' });
  const viewer = dialog.locator('[data-zoom]');
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByRole('img', { name: 'Paganini artwork 2' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Zoom in' }).click();
  await expect(viewer).not.toHaveAttribute('data-zoom', '1');
  await dialog.getByRole('button', { name: 'Fit artwork' }).click();
  await expect(viewer).toHaveAttribute('data-zoom', '1');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('img', { name: 'Paganini artwork 1' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Next artwork' }).click();
  await expect(dialog.getByRole('img', { name: 'Paganini artwork 2' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByRole('img', { name: 'Paganini artwork 1' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(npc(page, 'Paganini')).toBeFocused();
});

test('failed archives and art can be retried, and spoiler artwork is never requested before reveal', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route('**/story-reader/npcs.json*', route => route.fulfill({ status: 503 }), { times: 1 });
  const images: string[] = [];
  page.on('request', request => { if (fullArt.test(request.url())) images.push(request.url()); });
  await page.goto('/npcs?q=Sui');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('unavailable');
  await page.getByRole('button', { name: 'Retry' }).click();
  await npc(page, 'Sui').click();
  const dialog = page.getByRole('dialog', { name: 'Sui artwork' });
  await expect(dialog.getByRole('img', { name: 'Sui portrait' })).toBeVisible();
  expect(images).toHaveLength(0);
  await page.route(fullArt, route => route.fulfill({ status: 404 }), { times: 1 });
  await dialog.getByRole('button', { name: /Reveal artwork/ }).click();
  await expect(dialog.getByRole('status')).toContainText('Showing portrait');
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog.getByRole('img', { name: 'Sui artwork 1' })).toBeVisible();
  await expect(dialog.locator('[data-zoom]')).toHaveAttribute('aria-busy', 'false');
  expect(images).toHaveLength(2);
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
});
