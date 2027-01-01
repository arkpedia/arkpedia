import { expect, test, type Page } from '@playwright/test';
import type { StoryPeople } from '../../lib/story/nativeStory';

test.skip(process.env.NEXT_PUBLIC_LOCAL_TERRA_ART !== '1', 'Requires the local Terra atlas and dialogue index');
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/story-audio/**', route => route.abort());
});

const trigger = (page: Page) => page.getByRole('button', { name: 'Map markers', exact: true });
const panel = (page: Page) => page.getByRole('region', { name: 'Map markers', exact: true });
const toggle = (page: Page, name: string) => panel(page).getByRole('switch', { name });
const jump = (page: Page, id: string) => page.locator('[data-layer-jump="' + id + '"]');

test('map is clean until enabled, combines progress with types and opens the original story', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => { if (r.url().includes('/story-reader/people.json')) requests.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem('arkpedia.reader-bookmarks.v1', '[["main_5",0,1]]'));
  await page.goto('/story?place=main_5');
  const model = page.locator('[data-landmark="lungmen"]');
  await expect(model).toBeInViewport();
  await expect(page.locator('[data-layer-badge]')).toHaveCount(0);
  await trigger(page).press('Enter');
  await expect(toggle(page, 'Reading progress')).toBeFocused();
  await expect(toggle(page, 'Reading progress')).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Space');
  await expect(jump(page, 'main_5')).toBeVisible();
  await toggle(page, 'Bookmarks').click();
  await expect(jump(page, 'main_5')).toHaveCount(0);
  await toggle(page, 'Story types').click();
  await panel(page).getByRole('button', { name: 'Main Theme', exact: true }).click();
  await expect(model).toHaveAccessibleDescription('In progress · Main Theme');
  await expect(page.locator('[data-layer-site="lungmen"] [data-layer-glyph]')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(trigger(page)).toBeFocused();
  await model.click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'main_5');
  await expect(page.locator('[data-node][aria-current]')).toHaveAccessibleDescription(/In progress.*Main Theme/);
  expect(requests).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('arkpedia.reader-bookmarks.v1'))).toBe('[["main_5",0,1]]');
});

test('Twin Spires separates explicit saves, reader bookmarks and automatic reading positions', async ({ page, isMobile }) => {
  const positions = ['main_0', 'main_5', 'main_17', 'act3d0', 'act11d0'].map(id => [id, 0, 1]);
  const favorites = [{ id: 'main_0', part: 0, line: 31 }, { id: 'manga-wandering-records-gold-of-crowns', part: 1, line: 2 }];
  await page.addInitScript(({ positions, favorites, isMobile }) => {
    localStorage.setItem('theme', isMobile ? 'light' : 'dark');
    localStorage.setItem('arkpedia.reader-bookmarks.v1', JSON.stringify(positions));
    localStorage.setItem('arkpedia.story-favorites.v1', JSON.stringify(favorites));
  }, { positions, favorites, isMobile });
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/story?story=act29side');
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  const menu = panel(page);
  const story = menu.locator('[data-layer-save="stories"]');
  const place = menu.locator('[data-layer-save="places"]');
  await expect(toggle(page, 'Bookmarks')).toHaveCSS('outline-style', 'none');
  const heading = menu.getByText('Map markers', { exact: true });
  expect(await heading.evaluate(el => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
  await expect(story).toHaveText('Save story');
  await expect(place).toHaveText('Save place');
  await expect(menu).toContainText('Zwillingstürme im Herbst');
  await expect(menu).toContainText('Twin Spires');
  await expect(menu.locator('[data-layer-jump]')).toHaveCount(0);
  await expect(page.locator('[data-layer-badge] [data-layer-glyph="bookmark"]')).toHaveCount(0);
  expect(await menu.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await story.click();
  await place.click();
  await expect(place).toHaveCSS('outline-style', 'none');
  await expect(story).toHaveText('Remove');
  await expect(menu.getByText('Zwillingstürme im Herbst', { exact: false })).toHaveCount(1);
  await expect(menu.locator('[data-layer-jump]')).toHaveCount(2);
  await expect(place).toHaveAccessibleName('Remove bookmark · Twin Spires');
  await story.press('Enter');
  await expect(story).toBeFocused();
  await expect(story).toHaveCSS('outline-style', 'solid');
  await expect(story).toHaveText('Save story');
  const field = menu.getByRole('searchbox');
  await field.fill('twin spires');
  await expect(menu.getByRole('button', { name: 'Remove bookmark · Twin Spires' })).toHaveCount(1);
  await menu.getByRole('button', { name: 'Clear place search' }).click();
  await expect(field).toBeFocused();
  await menu.getByRole('button', { name: 'Reader bookmarks' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reader bookmarks' });
  await expect(menu).toBeHidden();
  await expect(dialog.getByRole('link').first()).toHaveCSS('text-shadow', 'none');
  await expect(dialog.getByRole('link').first()).toHaveAttribute('href', '/story/read?chapter=main_0&part=0#bookmark-31');
  await expect(dialog.getByRole('link').last()).toHaveAttribute('href', '/story/read?manga=manga-wandering-records-gold-of-crowns&chapter=1&page=2');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await toggle(page, 'Reading progress').click();
  await expect(menu).toContainText('Automatic reading positions');
  await expect(menu.locator('[data-layer-jump]')).toHaveCount(positions.length);
  await jump(page, 'main_5').click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'main_5');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.reader-bookmarks.v1')!))).toEqual(positions);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('arkpedia.story-favorites.v1')!))).toEqual(favorites);
});

test('saved story and saved site stay distinct, survive reload and recenter even on repeat visits', async ({ page }) => {
  await page.goto('/story?story=act17side');
  await expect(page.locator('[data-node][aria-current]')).toBeVisible();
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  await panel(page).getByRole('button', { name: /Save story · Stultifera Navis/ }).click();
  await panel(page).getByRole('button', { name: /Save place · Eye of Iberia/ }).click();
  await jump(page, 'stultifera-navis').click();
  const model = page.locator('[data-landmark="stultifera-navis"]');
  await expect(model).toBeInViewport();
  await expect(page).toHaveURL(/place=stultifera-navis/);
  const before = await model.boundingBox();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(() => model.boundingBox()).not.toEqual(before);
  await trigger(page).click();
  await jump(page, 'stultifera-navis').click();
  await expect.poll(() => model.boundingBox()).toEqual(before);
  await trigger(page).click();
  await panel(page).getByRole('button', { name: 'Clear markers' }).click();
  await expect(page.locator('[data-layer-badge]')).toHaveCount(0);
  await page.reload();
  await expect(model).toBeInViewport();
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  await expect(jump(page, 'stultifera-navis')).toBeVisible();
  await jump(page, 'act17side').click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-story-id', 'act17side');
  await trigger(page).click();
  await panel(page).getByRole('button', { name: /Remove bookmark · Eye of Iberia/ }).click();
  await expect(jump(page, 'stultifera-navis')).toHaveCount(0);
  await expect(jump(page, 'act17side')).toBeVisible();
});

test('speaking roles load on demand, recover from an error and retain a distinct story route', async ({ page }) => {
  let attempts = 0;
  await page.route('**/story-reader/people.json*', route => ++attempts === 1 ? route.abort() : route.continue());
  await page.goto('/story?place=main_5');
  await expect(page.locator('[data-landmark="lungmen"]')).toBeVisible();
  await trigger(page).click();
  expect(attempts).toBe(0);
  await toggle(page, 'Character appearances').click();
  const retry = page.waitForResponse(response => response.url().includes('/story-reader/people.json') && response.ok());
  await panel(page).getByRole('button', { name: /Retry/ }).click();
  const people: StoryPeople = await (await retry).json();
  // The original People package has 30 mapped Amiya journeys. The local
  // recompile adds her 36 lines in Relaunch Anchor. Operator records are
  // absent from both maps even though their dialogue is in the index.
  const stories = [
    ...Array.from({ length: 18 }, (_, i) => 'main_' + i),
    'act3d0', 'act13side', 'act25side', 'act33side', 'act36side',
    'act6d5', 'act10d5', 'act15d5', 'act8mini', 'act9mini', 'act16mini', 'act18mini',
  ];
  if (people.chapters.char_002_amiya.includes('sandbox_2')) {
    expect(people.journeys.char_002_amiya.find(row => row.chapter === 'sandbox_2'))
      .toMatchObject({ lines: 36, firstPart: 0, firstLine: 1 });
    stories.push('sandbox_2');
  }
  await panel(page).getByRole('searchbox').fill('Amiya');
  const amiya = panel(page).locator('[data-layer-person="char_002_amiya"]');
  await expect(amiya).toContainText(stories.length + ' stories');
  await amiya.click();
  await expect(page.locator('[data-landmark="lungmen"]')).toHaveAccessibleDescription(/Amiya speaks/);
  const routes = panel(page).locator('[data-layer-jump]');
  await expect(routes).toHaveCount(stories.length);
  expect(await routes.evaluateAll(links => links.map(link => link.getAttribute('data-layer-jump')).sort())).toEqual(stories.sort());
  await jump(page, 'main_5').click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAccessibleDescription(/Amiya speaks/);
  expect(attempts).toBe(2);
});

test('a saved library-only place selects its own cover and keeps inspection explicit', async ({ page, isMobile }) => {
  await page.goto('/story?story=act50side');
  const card = page.locator('[data-node][data-story-id=act50side]');
  await expect(card).toBeVisible();
  await expect(page.locator('[data-inspecting="false"]')).toBeVisible();
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  await panel(page).locator('[data-layer-save="places"]').click();
  await jump(page, 'azure-dream').click();
  const model = page.locator('[data-landmark="azure-dream"]');
  await expect(model).toHaveAccessibleDescription('Bookmarked');
  if (isMobile) await model.tap();
  else await model.click();
  await expect(card).toBeVisible();
  await expect(page.locator('[data-terra-model]')).toHaveCount(0);
  await page.locator('[data-inspect]').click();
  await expect(page.locator('[data-terra-model="azure-dream"]')).toBeVisible();
  await expect(card).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(card).toBeVisible();
});

test('route-only filters provide jumps even without a miniature', async ({ page }) => {
  await page.goto('/story');
  await trigger(page).click();
  await toggle(page, 'Story types').click();
  await panel(page).locator('[data-layer-filter="other"]').click();
  await expect(panel(page).locator('[data-layer-jump]')).toHaveCount(8);
  await panel(page).getByRole('button', { name: 'All', exact: true }).click();
  await panel(page).locator('[data-layer-filter="manga"]').click();
  await expect(panel(page)).toContainText('Manga appears in storylines');
  await expect(panel(page).locator('[data-layer-jump]')).toHaveCount(18);
  await jump(page, 'manga-wandering-records-gold-of-crowns').click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAccessibleDescription('Manga');
  await expect(page.getByRole('link', { name: /Read/ }).last()).toBeVisible();
});

test('same-named Kazimierz places keep distinct bookmark labels and destinations', async ({ page }) => {
  await page.goto('/story');
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  const field = panel(page).getByRole('searchbox');
  await expect(panel(page)).toContainText('Select a story on the map or search for a place to save.');
  await field.fill('Grand Knight Territory');
  for (const title of ['Maria Nearl', 'Near Light']) {
    const save = panel(page).getByRole('button', { name: 'Save place · Grand Knight Territory · ' + title, exact: true });
    await save.click();
    await expect(panel(page).getByRole('button', { name: 'Remove bookmark · Grand Knight Territory · ' + title, exact: true })).toBeVisible();
  }
  await field.clear();
  for (const [site, name] of [['qualifiers-bar', 'Maria Nearl'], ['kazimierz', 'Near Light']]) {
    await expect(jump(page, site)).toHaveAccessibleName('Grand Knight Territory · ' + name);
    await jump(page, site).click();
    await expect(page).toHaveURL(new RegExp('place=' + site));
    await expect(page.locator('[data-landmark="' + site + '"]')).toBeInViewport();
    await trigger(page).click();
  }
});

test('blocked local storage gives an honest page-only save with a working jump', async ({ page }) => {
  await page.addInitScript(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'arkpedia.terra.bookmarks.v1') throw new DOMException('Blocked', 'QuotaExceededError');
      put.call(this, key, value);
    };
  });
  await page.goto('/story?story=main_5');
  await expect(page.locator('[data-node][aria-current]')).toBeVisible();
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  await page.locator('[data-layer-save="places"]').click();
  await expect(panel(page).getByRole('status')).toContainText('Storage unavailable');
  await jump(page, 'lungmen').click();
  await expect(page).toHaveURL(/\/story\?place=lungmen$/);
  await expect(page.locator('[data-landmark="lungmen"]')).toHaveAccessibleDescription('Bookmarked');
  await page.reload();
  await expect(page.locator('[data-landmark="lungmen"]')).toBeInViewport();
  await expect(page.locator('[data-layer-site="lungmen"] [data-layer-glyph="bookmark"]')).toHaveCount(0);
});

test('short screens keep the current layer and search results reachable by touch and keyboard', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await page.goto('/story');
  await trigger(page).click();
  const character = toggle(page, 'Character appearances');
  const close = panel(page).getByRole('button', { name: 'Close markers' });
  if (isMobile) {
    for (const button of [close, character, panel(page).getByRole('button', { name: /Show options · Bookmarks/ })]) {
      const box = await button.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }
    await character.tap();
  } else await character.press('Space');
  const field = panel(page).getByRole('searchbox');
  const first = panel(page).locator('[data-layer-person]').first();
  await expect(first).toBeInViewport({ ratio: 0.98 });
  await field.fill('Amiya');
  await expect(first).toBeInViewport({ ratio: 0.98 });
  await expect(close).toBeInViewport({ ratio: 0.98 });
  await field.press('ArrowDown');
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(field).toBeFocused();
  await field.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(character).toBeFocused();
  await expect(character).toHaveAccessibleDescription(/Amiya/);
  await expect(panel(page).locator('[data-layer-jump]').first()).toBeInViewport({ ratio: 0.98 });
  await panel(page).getByRole('button', { name: 'Change', exact: true }).click();
  await expect(field).toBeFocused();
  await field.fill('zzzz_no_speaker');
  await expect(panel(page).getByRole('status')).toHaveText('No matches');
  await page.setViewportSize({ width: 568, height: 320 });
  await field.fill('Inquisitor Irene');
  await expect(panel(page).locator('[data-layer-person]')).toHaveCount(1);
  await expect(first).toBeInViewport({ ratio: 0.98 });
  if (isMobile) await first.tap();
  else await first.click();
  await expect(panel(page).locator('[data-layer-jump]').first()).toBeInViewport({ ratio: 0.98 });
  await page.keyboard.press('Escape');
  await expect(trigger(page)).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
});

test('short screens show a matching place and a route-only story beneath their controls', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/story?story=main_0');
  await trigger(page).click();
  await toggle(page, 'Bookmarks').click();
  const field = panel(page).getByRole('searchbox');
  if (isMobile) await field.tap();
  await field.fill('lungmen');
  const place = panel(page).locator('[data-results] > button').first();
  await expect(field).toBeInViewport({ ratio: 0.98 });
  await expect(place).toBeInViewport({ ratio: 0.98 });
  await field.press('ArrowDown');
  await expect(place).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(field).toBeFocused();
  await panel(page).getByRole('button', { name: 'Clear place search' }).click();
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 0.98 });
  await toggle(page, 'Story types').click();
  const manga = panel(page).locator('[data-layer-filter="manga"]');
  await expect(manga).toBeInViewport({ ratio: 0.98 });
  if (isMobile) await manga.tap();
  else await manga.click();
  await expect(panel(page).locator('[data-layer-jump]').first()).toBeInViewport({ ratio: 0.98 });
});
