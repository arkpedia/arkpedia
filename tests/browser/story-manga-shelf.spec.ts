import { expect, test } from '@playwright/test';
import map from '../../data/story-map.json';
import { STORY_PROGRESS_KEY, formatStoryFile, parseStoryFile } from '../../lib/story/storyProgress';

const comic = map.manga.find(item => item.section === 'Rhine Lab')!;
const unplaced = map.manga.find(item => item.section === null)!;
const read = (id: string) => '/story/read?manga=' + encodeURIComponent(id);

test('every comic appears once on the diagram and list including the original Rhine Lab cover', async ({ page }) => {
  const expected = map.manga.map(item => read(item.id)).sort();
  for (const [url, selector] of [
    ['/story?view=diagram', '.story-map-picture'],
    ['/story?view=list&category=manga', '.story-list-card'],
  ]) {
    await page.goto(url);
    const cards = page.locator(selector + '[href^="/story/read?manga="]');
    await expect(cards).toHaveCount(expected.length);
    expect(await cards.evaluateAll(elements => elements.map(el => el.getAttribute('href')).sort())).toEqual(expected);
    expect(await cards.evaluateAll(elements => elements.every(el => !el.hasAttribute('target')))).toBe(true);
  }
  await page.locator('.story-list-card').filter({ hasText: unplaced.title }).click();
  await expect(page).toHaveURL(new RegExp('manga=' + unplaced.id));
  await expect(page.getByRole('slider', { name: 'Jump to page' })).toBeVisible();
});

test('Terra search finds unplaced manga, opens Rhine Lab on its existing route and keeps a reader bookmark', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/story');
  await expect(page.locator('[data-terra]').getByRole('link', { name: 'Manga', exact: true })).toHaveAttribute('href', '/manga');
  for (const item of [unplaced, comic]) {
    await page.getByRole('button', { name: 'Search stories' }).click();
    const search = page.getByRole('combobox', { name: 'Search stories' });
    await search.fill(item.title);
    await search.press('Enter');
    await expect(page.getByRole('link', { name: 'Read manga' })).toHaveAttribute('href', read(item.id));
  }
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-node', comic.onBoard!);
  await page.getByRole('link', { name: 'Read manga' }).click();
  const slider = page.getByRole('slider', { name: 'Jump to page' });
  await expect(slider).toBeVisible();
  await slider.fill('3');
  await expect(page).toHaveURL(/&chapter=1&page=3/);
  await page.locator('a[href="/manga?manga=' + comic.id + '"]').click();
  const dialog = page.getByRole('dialog', { name: comic.title });
  await expect(dialog.getByRole('link', { name: /Continue/ })).toHaveAttribute('href', read(comic.id));
  await page.keyboard.press('Escape');
  const cover = page.locator('[data-comic="' + comic.id + '"]');
  await expect(cover).toContainText('Ch. 1 · p. 3');
  await cover.getByRole('link', { name: /Continue/ }).click();
  await expect(slider).toHaveValue('3');
});

test('search and chapter picker retain latest, the original site and all chapters without loading page lists', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const lists: string[] = [];
  page.on('request', request => {
    if (/\/story-reader\/manga\/[^/]+\/\d+\.json/.test(request.url())) lists.push(request.url());
  });
  await page.goto('/manga');
  const shelf = page.locator('[data-comic]');
  await expect(shelf).toHaveCount(map.manga.length);
  await expect(shelf.first().getByRole('link', { name: /Start reading/ })).toBeInViewport();
  await expect(shelf.nth(2).getByRole('button', { name: /^Chapters of/ })).toBeInViewport();
  await page.getByRole('searchbox', { name: 'Search manga' }).fill('lab RHINE');
  await expect(shelf).toHaveCount(1);
  await expect(page.getByText('Latest update')).toHaveCount(0);
  await shelf.getByRole('button', { name: /^Chapters of/ }).click();
  const dialog = page.getByRole('dialog', { name: comic.title });
  await expect(dialog.locator('ol li')).toHaveCount(comic.chapters);
  await expect(dialog.getByRole('link', { name: /Latest chapter/ })).toHaveAttribute('href', read(comic.id) + '&chapter=' + comic.chapters + '&page=1');
  await expect(dialog.getByRole('link', { name: /Official site/ })).toHaveAttribute('href', comic.url);
  await expect(dialog.locator('ol li').nth(1).locator('a').first()).toHaveAttribute('href', read(comic.id) + '&chapter=2&page=1');
  expect(lists).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await dialog.getByRole('link', { name: /View on Terra/ }).click();
  await expect(page.locator('[data-node][aria-current]')).toHaveAttribute('data-node', comic.onBoard!);
});

test('manga completion survives story export alongside episodes and missing chapter metadata keeps official fallback', async ({ page }) => {
  const progress = { main_0: [0, 3], [comic.id]: Array.from({ length: comic.chapters }, (_, index) => index + 1) };
  const restored = parseStoryFile(formatStoryFile(progress));
  expect(restored).toEqual(progress);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORY_PROGRESS_KEY, JSON.stringify(restored)]);
  await page.route('**/story-reader/manga/' + comic.id + '.json*', route => route.fulfill({ status: 404 }));
  await page.goto('/manga?manga=' + comic.id);
  const dialog = page.getByRole('dialog', { name: comic.title });
  await expect(dialog.getByRole('status')).toContainText('Chapter details are unavailable');
  await expect(dialog.getByRole('link', { name: /Latest on official site/ })).toHaveAttribute('href', comic.latestUrl);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-comic="' + comic.id + '"]')).toHaveAttribute('data-read-state', 'read');
  await page.goto('/story?story=' + comic.id);
  await expect(page.locator('[data-selected-story]')).toHaveAttribute('data-read-state', 'read');
  await page.goto('/story?view=list&category=manga');
  await expect(page.locator('.story-list-card').filter({ hasText: comic.title })).toHaveAttribute('data-read-state', 'read');
});

test('an imported series starts at the first unread chapter and completed titles restart at page one', async ({ page }) => {
  await page.addInitScript(([key, id]) => localStorage.setItem(key, JSON.stringify({ [id]: [1, 2] })), [STORY_PROGRESS_KEY, comic.id]);
  await page.goto('/manga');
  const title = page.locator('[data-comic="' + comic.id + '"]');
  await expect(title.getByRole('link', { name: /Continue/ })).toHaveAttribute('href', read(comic.id) + '&chapter=3&page=1');
  await expect(title.getByRole('link', { name: /^Read Rhodes/ })).toHaveAttribute('href', read(comic.id) + '&chapter=3&page=1');
  await page.evaluate(({ key, id, total }) => {
    localStorage.setItem(key, JSON.stringify({ [id]: Array.from({ length: total }, (_, n) => n + 1) }));
    window.dispatchEvent(new Event('storage'));
  }, { key: STORY_PROGRESS_KEY, id: comic.id, total: comic.chapters });
  await expect(title.getByRole('link', { name: /Read again/ })).toHaveAttribute('href', read(comic.id) + '&chapter=1&page=1');
  await expect(title.getByRole('link', { name: /^Read Rhodes/ })).toHaveAttribute('href', read(comic.id) + '&chapter=1&page=1');
});

test('the latest active series wins over an older bookmark and a failed thumbnail never requests a full page', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://webusstatic.yo-star.com/**', route => {
    requests.push(route.request().url());
    return route.fulfill({ status: 404 });
  });
  await page.addInitScript(([other, current]) => {
    for (const id of [other, current]) localStorage.setItem('arkpedia.manga-place.v1.' + id, JSON.stringify({ chapter: 1, page: 4 }));
    localStorage.setItem('arkpedia.manga-latest.v1', current);
  }, [unplaced.id, comic.id]);
  await page.goto('/manga');
  await page.setViewportSize({ width: 390, height: 844 });
  const featured = page.locator('[data-comic]').first();
  await expect(featured).toHaveAttribute('data-comic', comic.id);
  await expect(page.locator('[data-comic]').nth(2).getByRole('button', { name: /^Chapters of/ })).toBeInViewport();
  await featured.getByRole('button', { name: /^Chapters of/ }).click();
  const row = page.locator('dialog ol li').first();
  await expect(row.locator('a').first()).toHaveAttribute('href', read(comic.id) + '&chapter=1&page=4');
  await expect(row.locator('img')).toHaveAttribute('hidden', '');
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every(url => url.endsWith('?x-oss-process=image/resize,w_240/format,webp'))).toBe(true);
});
