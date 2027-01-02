import { expect, test, type Page } from '@playwright/test';
import pin from '../../config/story-supplement.json';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { STORY_REPLIES_KEY } from '../../lib/story/storyReplies';
import { mockStoryReferences } from './storyReferenceFixture';

test.beforeEach(async ({ page, baseURL, isMobile }) => mockStoryReferences(page, baseURL!, isMobile));
const launch = (page: Page) => page.getByRole('button', { name: 'Read next', exact: true });
const guide = (page: Page) => page.getByRole('dialog', { name: 'Read next', exact: true });
const action = (page: Page, name: string) => guide(page).getByRole('button', { name, exact: true });
const part = (page: Page) => guide(page).locator('[data-next-part]');
const primary = (page: Page) => guide(page).locator('[data-next-open]');
const progress = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), STORY_PROGRESS_KEY);

async function start(page: Page, filter = '') {
  await page.goto('/story?view=list' + filter);
  await launch(page).press('Enter');
  await expect(guide(page)).toBeVisible();
}

async function choose(page: Page, picker: string, value: string) {
  await guide(page).getByRole('combobox', { name: picker, exact: true }).press('Enter');
  await page.getByRole('option', { name: value, exact: true }).click();
}

test('keyboard preview, skip and undo are distinct from marking a section read', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  const requests: string[] = [];
  page.on('request', request => {
    if (/\/story-reader\/\w+\/\d+\.json|arknights\.timo\.beer|story-audio|\.mp4\b/.test(request.url())) requests.push(request.url());
  });
  await start(page, '&category=main');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/0');
  await expect(part(page)).toContainText('Section 1');
  await expect(guide(page)).not.toContainText('Prologue, Part 1');
  await action(page, 'Skip').press('Space');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/1');
  expect(await progress(page)).toEqual({});
  await action(page, 'Mark as read').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/2');
  await expect(part(page)).toContainText('0-1 · Before operation');
  await expect(guide(page)).not.toContainText('Collapse');
  expect(await progress(page)).toEqual({ main_0: [1] });
  await action(page, 'Undo mark').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/1');
  await action(page, 'Undo skip').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/0');
  expect(await progress(page)).toEqual({});
  expect(await guide(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(requests).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeFocused();
  expect(await page.locator('.story-library-tools').evaluate(toolbar => toolbar.scrollWidth <= toolbar.clientWidth + 1)).toBe(true);
});

test('release order, verified storylines and category changes preserve the library filters', async ({ page }) => {
  await start(page, '&category=main&sort=newest');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_17/0');
  await choose(page, 'Reading order', 'Global release · Oldest first');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/0');
  await choose(page, 'Reading selection', 'Individual storyline');
  await choose(page, 'Storyline', 'Under the Neon');
  await expect(part(page)).toHaveAttribute('data-next-part', 'act13d5/0');
  await choose(page, 'Storyline', 'Glimpse of the Depths');
  await expect(part(page)).toHaveAttribute('data-next-part', '1stact/0');
  await choose(page, 'Reading selection', 'Vignettes');
  await expect(part(page)).toContainText('Vignettes');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: 'Sort stories' })).toContainText('Newest');
  await expect(page.getByRole('combobox', { name: 'Story category' })).toContainText('Main');
  await expect(page).toHaveURL(/sort=newest/);
});

test('the next eligible section resumes its saved route and restores the same guide on return', async ({ page }) => {
  const revision = pin.reader.revision;
  await page.addInitScript(({ keys, revision }) => {
    localStorage.setItem(keys.progress, JSON.stringify({ main_0: [0] }));
    localStorage.setItem(keys.place, JSON.stringify([['main_0', 2, 5]]));
    localStorage.setItem(keys.replies, JSON.stringify([{ id: 'main_0', part: 2, revision, answers: { 1: 1 } }]));
  }, { keys: { progress: STORY_PROGRESS_KEY, place: READER_BOOKMARKS_KEY, replies: STORY_REPLIES_KEY }, revision });
  const rows = parseNativeStory([
    '[name="Guide"]Welcome.', '[Decision(options="East;West",values="1;2")]', '[Predicate(references="1")]',
    '[name="Guide"]East gate.', '[Predicate(references="2")]', '[name="Guide"]West gate.', '[Predicate]', 'A new day.',
  ].join('\n'));
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await page.route('**/story-reader/main_0.json', route => route.fulfill({ headers, json: {
    title: 'Chapter 00', url: '', revision, minutes: 1, cast: [], pairs: [], sections: [
      { index: 2, title: 'Test', code: '0-1', tag: 'before', minutes: 1, cast: [], pairs: [], path: 'obt/next_test' },
    ],
  } }));
  await page.route('**/story-reader/main_0/2.json', route => route.fulfill({ headers, json: rows }));
  await start(page, '&category=main&q=main_0');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/1');
  await action(page, 'Skip').press('Enter');
  await expect(primary(page)).toHaveAttribute('href', '/story/read?chapter=main_0&part=2');
  await expect(part(page)).toContainText('Line 6');
  await primary(page).press('Enter');
  await expect(page.locator('[data-line="5"]')).toContainText('West gate.');
  await page.locator('[data-story-back="stories"]').click();
  await expect(guide(page)).toBeVisible();
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/2');
  await action(page, 'Undo skip').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_0/1');
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeFocused();
  await expect(page.getByRole('searchbox', { name: 'Search stories' })).toHaveValue('main_0');
  expect(await progress(page)).toEqual({ main_0: [0] });
});

test('Read next skips teasers but retains collaboration and 14-22 film destinations', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    main_14: Array.from({ length: 39 }, (_, n) => n),
  })), STORY_PROGRESS_KEY);
  await start(page, '&q=main_10');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_10/1');
  await expect(primary(page)).toHaveAttribute('href', '/story/read?chapter=main_10&part=1');
  await start(page, '&q=limbus_pilgrimage');
  await expect(primary(page)).toHaveAttribute('href', 'https://arknights.timo.beer/side/pilgrimage-of-compassion/8-5-1-before');
  await expect(primary(page)).toHaveAccessibleName(/opens Timo/);
  await expect(primary(page)).toHaveAttribute('target', '_blank');
  await expect(primary(page)).toHaveAttribute('rel', 'noopener noreferrer');
  await action(page, 'Skip').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'limbus_pilgrimage/1');
  // The two verified source addresses are enough to exercise the player
  // entrance and the post-skip handoff. No film or dialogue is downloaded.
  await page.route('**/story-reader/main_14.json', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: {
      title: 'Chapter 14', revision: pin.reader.revision, url: '', minutes: 1, cast: [], pairs: [],
      sections: [38, 41].map((index, i) => ({ index, code: '14-' + (21 + i), tag: 'after', title: 'Stage',
        path: 'obt/main/level_main_14-' + (19 + i) + '_end', minutes: 1, cast: [], pairs: [] })),
    },
  }));
  await page.route(/\/videos\/02\.mp4/, route => route.abort());
  await start(page, '&q=main_14');
  await action(page, 'Mark as read').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_14/41');
  expect((await progress(page)).main_14).toContain(39);
  await action(page, 'Undo mark').press('Enter');
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_14/39');
  await expect(primary(page)).toHaveText('Watch cutscene');
  await expect(primary(page)).toHaveAttribute('href', '/story/read?chapter=main_14&part=39');
  await expect(guide(page).locator('video, iframe')).toHaveCount(0);
  await primary(page).click();
  await expect(page.locator('[data-story-film-active]')).toBeVisible();
  await page.getByRole('button', { name: 'Skip cutscene' }).click();
  await expect(page.locator('a[href*="main_14&part=41#line-0"]')).toBeFocused();
  await page.locator('[data-story-back="stories"]').click();
  await expect(part(page)).toHaveAttribute('data-next-part', 'main_14/39');
  await action(page, 'Skip').click();
  await expect(primary(page)).toHaveAttribute('href', '/story/read?chapter=main_14&part=41');
  expect(await progress(page)).toEqual({ main_14: Array.from({ length: 39 }, (_, n) => n) });
});

test('manga omit completed chapters and an exhausted guide allows undo without losing focus', async ({ page }) => {
  const id = 'manga-elite-operator-departure';
  await page.addInitScript(({ key, id }) => localStorage.setItem(key, JSON.stringify({ [id]: [1] })),
    { key: STORY_PROGRESS_KEY, id });
  await start(page, '&q=' + id);
  await expect(primary(page)).toHaveAttribute('href', '/story/read?manga=' + id + '&chapter=2&page=1');
  await action(page, 'Skip').press('Enter');
  await expect(guide(page)).toContainText('No more unread sections');
  await expect(action(page, 'Undo skip')).toBeFocused();
  await action(page, 'Undo skip').press('Enter');
  await expect(primary(page)).toBeFocused();
  expect(await progress(page)).toEqual({ [id]: [1] });
});

test('returning to a compact library restores earlier batches and the original scroll position', async ({ page }) => {
  await page.route('**/story-reader/main_0/0.json', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: [{ kind: 'narration', text: 'The first step.' }, { kind: 'narration', text: 'Continue.' }],
  }));
  await page.goto('/story?view=list');
  const compact = page.getByRole('button', { name: 'Compact list', exact: true });
  await compact.click();
  const cards = page.locator('.story-list-card');
  await cards.nth(47).scrollIntoViewIfNeeded();
  await cards.nth(56).scrollIntoViewIfNeeded();
  await launch(page).click();
  await expect(primary(page)).toHaveAttribute('href', '/story/read?chapter=main_0&part=0');
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(100);
  await primary(page).click();
  await expect(page.locator('[data-line="0"]')).toContainText('The first step.');
  await page.locator('[data-story-back="stories"]').click();
  await expect(guide(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.nth(56)).toBeAttached();
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scroll)).toBeLessThan(3);
});

test('an IS2 alternate ending address counts once and a failed mark never replaces old progress', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({ rogue_1: [5] }));
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) {
      if (name === key) throw new DOMException('Storage is full', 'QuotaExceededError');
      original.call(this, name, value);
    };
  }, STORY_PROGRESS_KEY);
  await start(page, '&q=rogue_1');
  await choose(page, 'Reading order', 'Library order');
  await expect(part(page)).toHaveAttribute('data-next-part', 'rogue_1/1');
  await action(page, 'Mark as read').click();
  await expect(guide(page)).toContainText('Story progress could not be saved.');
  await expect(part(page)).toHaveAttribute('data-next-part', 'rogue_1/1');
  await action(page, 'Skip').click();
  await expect(part(page)).toHaveAttribute('data-next-part', 'rogue_1/2');
  expect(await progress(page)).toEqual({ rogue_1: [5] });
});
