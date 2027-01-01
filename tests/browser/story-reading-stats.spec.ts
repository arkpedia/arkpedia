import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';
import { STORY_PROGRESS_EVENT, STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { mockStoryReferences } from './storyReferenceFixture';

test.beforeEach(async ({ page, baseURL, isMobile }) => mockStoryReferences(page, baseURL!, isMobile));
const launch = (page: Page) => page.getByRole('button', { name: 'Reading stats', exact: true });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Reading stats' });
const words = (page: Page) => dialog(page).getByRole('button', { name: 'Words & time' });
const total = (page: Page) => dialog(page).getByRole('row', { name: /^Total / }).getByRole('cell');
const speed = (page: Page) => dialog(page).getByRole('spinbutton', { name: 'Words per minute' });
const daily = (page: Page) => dialog(page).getByRole('spinbutton', { name: 'Minutes per day' });

test('narrow reading tables keep labels and amounts intact from one section through a full category', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ main_0: [0] })), STORY_PROGRESS_KEY);
  await page.goto('/story?view=list&q=main_0');
  await launch(page).press('Enter');
  await words(page).press('Enter');
  await expect(dialog(page).getByRole('status')).toContainText('1,172 days left');
  await expect(total(page).nth(1)).toHaveText('796');
  await page.evaluate(() => document.fonts.ready);
  async function checkColumns() {
    const layout = await dialog(page).getByRole('table').evaluate(table => {
      const split: string[] = [];
      let gap = Infinity;
      for (const row of table.querySelectorAll('tr')) {
        let end = -Infinity;
        for (const cell of row.cells) {
          const range = document.createRange();
          range.selectNodeContents(cell);
          const lines = [...range.getClientRects()];
          if (cell.scope !== 'row' && lines.length !== 1) split.push(cell.textContent ?? '');
          gap = Math.min(gap, ...lines.map(rect => rect.left - end));
          end = Math.max(...lines.map(rect => rect.right));
        }
      }
      return { gap, split, overflow: table.parentElement!.scrollWidth - table.parentElement!.clientWidth };
    });
    expect(layout.split).toEqual([]);
    expect(layout.gap).toBeGreaterThanOrEqual(6);
    expect(layout.overflow).toBeLessThanOrEqual(1);
  }
  await checkColumns();
  const { counts }: { counts: Record<string, number[]> } =
    JSON.parse(readFileSync('lib/story/pinnedReadingWords.json', 'utf8'));
  const records = Object.fromEntries(Object.entries(counts).filter(([id]) => id.startsWith('story_'))
    .map(([id, pairs]) => [id, pairs.filter((_, i) => i % 2 === 0)]));
  await page.evaluate(({ key, event, records }) => {
    localStorage.setItem(key, JSON.stringify(records));
    window.dispatchEvent(new Event(event));
  }, { key: STORY_PROGRESS_KEY, event: STORY_PROGRESS_EVENT, records });
  await expect(dialog(page).getByRole('row', { name: /Operator Records/ }).getByRole('cell'))
    .toHaveText(['1,119,951', '1,119,951', '0m']);
  await checkColumns();
  await page.setViewportSize({ width: 568, height: 320 });
  await checkColumns();
});

test('English estimates ignore filters, bookmarks and repeated addresses without fetching scripts', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  const requests: string[] = [];
  page.on('request', request => {
    if (/\/story-reader(?:-supplement)?\/|arknights\.timo\.beer|story-audio|\.mp4\b/.test(request.url())) requests.push(request.url());
  });
  const marks = { main_0: [0], main_14: [39], rogue_1: [0, 5] };
  await page.addInitScript(({ key, marks, bookmark }) => {
    localStorage.setItem(key, JSON.stringify(marks));
    localStorage.setItem(bookmark, JSON.stringify([['main_1', 0, 2]]));
  }, { key: STORY_PROGRESS_KEY, marks, bookmark: READER_BOOKMARKS_KEY });
  await page.goto('/story?view=list&category=main&q=main_0');
  await launch(page).press('Enter');
  await words(page).press('Space');
  await expect(words(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog(page)).toContainText('English scripts include all branches');
  await expect(dialog(page).getByRole('row', { name: /Integrated Strategies/ }).getByRole('cell').nth(1)).toHaveText('95');
  await expect(total(page)).toHaveText(['5,156,059', '891', '390h 33m']);
  await expect(speed(page)).toHaveValue('220');
  await expect(daily(page)).toHaveValue('20');
  await speed(page).fill('300');
  await daily(page).fill('30');
  await expect(dialog(page).getByRole('status')).toContainText('573 days left');
  await expect(total(page)).toHaveText(['5,156,059', '891', '286h 24m']);
  const list = dialog(page).getByRole('list');
  await expect(list).toBeHidden();
  await dialog(page).locator('summary').press('Enter');
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expect(list.getByRole('listitem').first()).toContainText('101,566');
  await expect(list.getByRole('listitem').nth(1)).toContainText('100,682');
  expect(await dialog(page).evaluate(el => [el, ...el.querySelectorAll('.account-dialog-body, table')]
    .every(row => row.scrollWidth <= row.clientWidth + 1))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeFocused();
  await expect(page.getByRole('searchbox', { name: 'Search stories' })).toHaveValue('main_0');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORY_PROGRESS_KEY)).toEqual(marks);
  expect(requests).toEqual([]);
});

test('invalid pace is recoverable, progress refreshes while open, and estimates are temporary', async ({ page }) => {
  await page.goto('/story?view=list');
  await launch(page).click();
  await words(page).click();
  await speed(page).fill('');
  await expect(speed(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page).getByRole('status')).toContainText('positive whole number');
  await expect(total(page).last()).toHaveText('—');
  await speed(page).fill('300');
  await daily(page).fill('1441');
  await expect(daily(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page).getByRole('status')).toContainText('1,440');
  await daily(page).fill('30');
  await expect(total(page).nth(1)).toHaveText('0');
  await page.evaluate(({ key, event }) => {
    localStorage.setItem(key, JSON.stringify({ sandbox_2: [0] }));
    window.dispatchEvent(new Event(event));
  }, { key: STORY_PROGRESS_KEY, event: STORY_PROGRESS_EVENT });
  await expect(total(page).nth(1)).toHaveText('505');
  await dialog(page).getByRole('button', { name: 'Title progress' }).press('Enter');
  await words(page).press('Enter');
  await expect(daily(page)).toHaveValue('30');
  await page.keyboard.press('Escape');
  await launch(page).click();
  await words(page).click();
  await expect(speed(page)).toHaveValue('220');
  await expect(daily(page)).toHaveValue('20');
  await expect(total(page).nth(1)).toHaveText('505');
});
