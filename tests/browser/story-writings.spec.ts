import { expect, test, type Page } from '@playwright/test';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { STORY_REPLIES_KEY } from '../../lib/story/storyReplies';
import { mockStoryReferences } from './storyReferenceFixture';

test.beforeEach(async ({ page, baseURL, isMobile }) => mockStoryReferences(page, baseURL!, isMobile));

const chapter = (page: Page) => page.locator('.story-chapter-dialog');
const button = (page: Page) => chapter(page).getByRole('button', { name: 'Extra reading' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Extra reading', exact: true });
const row = (page: Page, id: string) => dialog(page).locator('[data-story-writing="' + id + '"]');
const story = (id: string) => '/story?view=list&chapter=' + id;

async function open(page: Page, id: string) {
  await page.goto(story(id));
  await button(page).press('Enter');
  await expect(dialog(page).getByRole('article').first()).toBeVisible();
}

async function collection(page: Page, value: string, label = 'Writing collection') {
  await dialog(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: value, exact: true }).click();
}

async function reveal(page: Page, id: string) {
  const entry = row(page, id);
  await entry.getByRole('button', { name: /Reveal/ }).press('Enter');
  await expect(entry.getByRole('button', { name: /Hide/ })).toHaveAttribute('aria-expanded', 'true');
  return entry;
}

test('SN logs stay hidden, retain archive order and link Old Well to the actual SN-ST-1 section', async ({ page }) => {
  const requests: URL[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.includes('/writings/')) requests.push(url);
  });
  await page.goto(story('act17side'));
  await expect(button(page)).toBeVisible();
  expect(requests).toHaveLength(0);
  await button(page).press('Enter');
  const book = dialog(page);
  await expect(book.getByRole('article').nth(4)).toHaveAttribute('data-story-writing', 'act17side_log_6');
  await expect(book).not.toContainText('Old Well');
  await expect(book).not.toContainText('Alive Until Sunset');
  const log = row(page, 'act17side_log_2');
  await expect(log.getByRole('link', { name: 'Read SN-ST-1 first' })).toHaveAttribute('href', '/story/read?chapter=act17side&part=1');
  await expect(row(page, 'act17side_log_6').getByRole('link')).toHaveAttribute('href', '/story/read?chapter=act17side&part=2');
  await reveal(page, 'act17side_log_2');
  await expect(log).toContainText('Old Well');
  await expect(log).toContainText('Alive Until Sunset');
  await log.getByRole('button').click();
  await expect(log).not.toContainText('Old Well');
  await book.getByRole('button', { name: 'Show titles' }).click();
  const field = book.getByRole('searchbox', { name: 'Search this collection' });
  await field.fill('Old Well');
  await expect(log).toContainText('Old Well');
  await expect(log).not.toContainText('Alive Until Sunset');
  await field.fill('unknown query 846337');
  await expect(book.getByRole('status')).toContainText('No matching entries');
  await book.getByRole('button', { name: 'Hide titles' }).click();
  await collection(page, 'Landmarks');
  await expect(await reveal(page, 'act17side_data_1_1')).toContainText('Tattered Map');
  expect(requests).toHaveLength(1);
  expect(requests[0].pathname.endsWith('/writings/en/act17side.json')).toBeTruthy();
  expect(requests[0].search).toBe('');
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  await expect(button(page)).toBeFocused();
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [STORY_PROGRESS_KEY, STORY_REPLIES_KEY]))
    .toEqual([null, null]);
});

test('chapter conditions and optional workshop entries remain separate from numbered episodes', async ({ page }) => {
  await page.goto(story('main_0'));
  await expect(chapter(page)).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await open(page, 'act13d5');
  await expect(row(page, 'news_4').getByRole('link')).toHaveAttribute('href', '/story/read?chapter=act13d5&part=1');
  await expect(await reveal(page, 'news_1')).toContainText('The 4 cities of Kawalerielki');
  await open(page, 'act13side');
  await expect(await reveal(page, 'act13side_news_1')).toContainText('General Chamber of Commerce · C');
  await collection(page, 'Diaries');
  await expect(await reveal(page, 'act13side_file_1')).toContainText('1097.10.27');
  await open(page, 'act25side');
  await expect(row(page, 'act25side_file_1').getByRole('link')).toHaveAttribute('href', '/story/read?chapter=act25side&part=6');
  await expect(row(page, 'act25side_file_3').getByRole('link')).toHaveCount(0);
  await expect(await reveal(page, 'act25side_file_3')).toContainText('Clear event stages 5 times');
  await open(page, 'act42side');
  await expect(await reveal(page, 'mission_1_1')).toContainText('Firearm Cleaning Solvent');
  await collection(page, 'Workshop log');
  await expect(await reveal(page, 'act42side_file_1')).toContainText('Broken Lens');
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY)).toBeNull();
});

test('Hidden Front outcomes require a separate reveal and cannot change reader replies', async ({ page }) => {
  await open(page, 'main_14');
  await expect(await reveal(page, 'main_node_1')).toContainText('Clear H14-1');
  await collection(page, 'Field events');
  const entry = await reveal(page, 'event_0_1');
  await entry.locator('summary', { hasText: '[Steady] Roundabout' }).click();
  const success = entry.locator('details', { hasText: 'We spent more time here' }).last();
  await expect(success.locator('p')).toBeHidden();
  await success.locator('summary').click();
  await expect(success.locator('p')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_REPLIES_KEY)).toBeNull();
});

test('a corrupted region retries and the selected translation stays inside the dialog', async ({ page }) => {
  let fail = true;
  await page.route('**/writings/en/main_17.json', route => {
    if (!fail) return route.fallback();
    fail = false;
    return route.fulfill({ json: { groups: [] } });
  });
  await page.goto(story('main_17'));
  await button(page).click();
  const book = dialog(page);
  await expect(book.getByRole('alert')).toContainText('Could not load these entries');
  await book.getByRole('button', { name: 'Retry' }).click();
  await expect(row(page, 'clue_1_1').getByRole('link')).toHaveAttribute('href', '/story/read?chapter=main_17&part=4');
  await expect(await reveal(page, 'clue_1_1')).toContainText('Oka Analysis');
  await collection(page, '日本語', 'Writing language');
  const translated = await reveal(page, 'clue_1_1');
  await expect(translated.locator('strong[lang=ja]')).toBeVisible();
  await collection(page, 'Joint Terminal transcripts');
  await expect(await reveal(page, 'LETTER')).toContainText('Letter');
  expect(await book.evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_LANGUAGE_KEY)).toBeNull();
});

test('solo action captions follow the character order, opening the existing address with choices intact', async ({ page }) => {
  const answers = JSON.stringify([{ id: 'act21side', part: 122, revision: 'a'.repeat(40), answers: { 2: 1 } }]);
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: STORY_REPLIES_KEY, value: answers });
  await open(page, 'act21side');
  await collection(page, 'Solo actions');
  const options = await reveal(page, 'taskRing_Texas_4');
  await expect(options.getByRole('link', { name: 'A rich girl who runs off with her brother' }))
    .toHaveAttribute('href', '/story/read?chapter=act21side&part=124');
  await expect(options.getByRole('link', { name: 'A rich girl who runs off with Salvadore' }))
    .toHaveAttribute('href', '/story/read?chapter=act21side&part=123');
  const first = await reveal(page, 'taskRing_Texas_1');
  const link = first.getByRole('link', { name: 'Pizzeria Martino' });
  await expect(link).toHaveAttribute('href', '/story/read?chapter=act21side&part=117');
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_REPLIES_KEY)).toBe(answers);
  await link.click();
  await expect(page.locator('[data-line="0"]')).toContainText("Hurry up! The fighting's started!");
});

test('archive text still opens without offering unavailable solo script links', async ({ page }) => {
  await page.route('**/story-reader-supplement/*/act21side.json', route => {
    if (new URL(route.request().url()).pathname.includes('/writings/')) return route.fallback();
    return route.fulfill({ status: 404 });
  });
  await open(page, 'act21side');
  await collection(page, 'Solo actions');
  const first = await reveal(page, 'taskRing_Texas_1');
  await expect(first).toContainText('Cellinia Texas');
  await expect(first.getByRole('link', { name: 'Pizzeria Martino' })).toHaveCount(0);
});
