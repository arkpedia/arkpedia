import { expect, test, type Page } from '@playwright/test';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { STORY_MARKS_KEY } from '../../lib/story/storyMarks';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';

// A tiny local script is enough to exercise the real list → chapter →
// reader → chapter return path. No live assets or media are required.
test.beforeEach(async ({ page, isMobile, baseURL }) => {
  await page.addInitScript(theme => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now(),
    }));
  }, isMobile ? 'light' : 'dark');
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'media' || /story-audio|\.(mp4|mp3|m4a|ogg|wav)$/i.test(url.pathname)) return route.abort();
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname.endsWith('/story-reader/main_0.json')) return route.fulfill({ headers, json: {
      title: 'Chapter 00', url: '', revision: 'a'.repeat(40), minutes: 1, cast: [], pairs: [],
      sections: [{ index: 0, title: 'Opening', code: '', tag: '', minutes: 1, cast: [], pairs: [], path: 'obt/sample' }],
    } });
    if (url.pathname.endsWith('/story-reader/main_0/0.json')) return route.fulfill({ headers, json: [
      { kind: 'narration', text: 'An opening line.' }, { kind: 'narration', text: 'The last line.' },
    ] });
    return url.origin === new URL(baseURL!).origin ? route.continue() : route.abort();
  });
});

const list = '/story?view=list&category=main';
const card = (page: Page) => page.locator('.story-list-card[href="/story?chapter=main_0"]');
const chapter = (page: Page) => page.locator('.story-chapter-dialog');
const later = (page: Page) => chapter(page).getByRole('button', { name: 'Read later', exact: true });
const stars = (page: Page, count: number) => chapter(page).getByRole('radio', {
  name: count === 1 ? '1 star' : count + ' stars', exact: true,
});
async function filter(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Reading status' }).press('Enter');
  await page.getByRole('option', { name, exact: true }).click();
}

test('read later and stars persist independently through search, reload, a reader visit and keyboard removal', async ({ page }) => {
  await page.goto(list + '&q=main_0');
  await card(page).press('Enter');
  await later(page).press('Space');
  await expect(later(page)).toHaveAttribute('aria-pressed', 'true');
  await stars(page, 3).press('Space');
  await stars(page, 3).press('ArrowRight');
  await expect(stars(page, 4)).toBeChecked();
  await expect(chapter(page).getByRole('status')).toHaveText('Unread');
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)),
    [STORY_PROGRESS_KEY, STORY_FAVORITES_KEY, READER_BOOKMARKS_KEY])).toEqual([null, null, null]);
  await page.keyboard.press('Escape');
  await expect(card(page)).toContainText('4 stars');
  await filter(page, 'Read later');
  await expect(page).toHaveURL(/status=later/);
  await page.reload();
  await expect(card(page)).toContainText('Read later');
  await card(page).press('Enter');
  await chapter(page).getByRole('link', { name: 'Start reading' }).press('Enter');
  await expect(page.locator('[data-line="0"]')).toContainText('An opening line.');
  await page.locator('[data-story-back="chapter"]').click();
  await expect(later(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(stars(page, 4)).toBeChecked();
  await later(page).press('Space');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/status=later/);
  await expect(page).toHaveURL(/category=main/);
  await expect(page.getByRole('searchbox', { name: 'Search stories' })).toHaveValue('main_0');
  await expect(card(page)).toHaveCount(0);
  await filter(page, 'Rated');
  await expect(card(page)).toContainText('4 stars');
  await card(page).click();
  await chapter(page).getByRole('button', { name: 'Clear rating' }).press('Enter');
  await expect(stars(page, 1)).toBeFocused();
  await expect(chapter(page).getByRole('radio', { checked: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).not.toContainText(/stars|Read later/);
});

test('hide unread keeps started and finished titles while stats include the full library', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify([['main_1', 0, 2]])), READER_BOOKMARKS_KEY);
  await page.goto(list);
  await card(page).click();
  await chapter(page).getByRole('button', { name: 'Mark all as read', exact: true }).click();
  await page.keyboard.press('Escape');
  await filter(page, 'Hide unread');
  await expect(page.locator('.story-list-card')).toHaveCount(2);
  await expect(card(page)).toHaveAttribute('data-read-state', 'read');
  await expect(page.locator('[data-read-state=partial]')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search stories' }).fill('main_0');
  await expect(page.locator('.story-list-card')).toHaveCount(1);
  const stats = page.getByRole('button', { name: 'Reading stats' });
  await stats.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Reading stats' });
  const main = dialog.getByRole('row', { name: /Main Story/ });
  await expect(main.getByRole('cell')).toHaveText(['1', '1', /^[1-9]\d*$/]);
  await expect(dialog.getByRole('row', { name: /Modules/ })).toBeVisible();
  await expect(dialog.getByRole('row', { name: /Total/ }).getByRole('cell')).toHaveText(['1', '1', /^[1-9]\d+$/]);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(stats).toBeFocused();
  await card(page).click();
  await chapter(page).getByRole('button', { name: 'Mark all as unread', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(page).toHaveURL(/status=hide-unread/);
});

test('storage denial leaves genuine marks intact and reports the failure', async ({ page }) => {
  await page.goto('/story?view=list&status=later');
  await expect(page.getByText('Choose Read later in a chapter to save it here.')).toBeVisible();
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ main_0: { later: true, stars: 0 } }));
    window.dispatchEvent(new StorageEvent('storage', { key }));
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Unavailable', 'QuotaExceededError');
      write.call(this, name, value);
    };
  }, STORY_MARKS_KEY);
  await card(page).click();
  await later(page).click();
  await expect(chapter(page).getByRole('alert')).toContainText('could not save');
  await expect(later(page)).toHaveAttribute('aria-pressed', 'true');
  await stars(page, 5).click();
  await expect(stars(page, 5)).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(card(page)).toContainText('Read later');
});
