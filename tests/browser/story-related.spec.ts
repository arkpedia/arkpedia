import { expect, test, type Page } from '@playwright/test';
import { operatorHref } from '../../lib/operators/operatorHref';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { STORY_LANGUAGE_KEY } from '../../lib/story/readerLanguage';
import { mockStoryReferences } from './storyReferenceFixture';

test.beforeEach(async ({ page, baseURL, isMobile }) => mockStoryReferences(page, baseURL!, isMobile));

const more = (page: Page) => page.getByRole('button', { name: 'More reading options', exact: true });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Furniture', exact: true });
const search = (page: Page) => dialog(page).getByRole('searchbox', { name: 'Search furniture names and descriptions' });
const chapter = (page: Page) => page.locator('.story-chapter-dialog');

async function openFurniture(page: Page) {
  await more(page).press('Enter');
  await page.getByRole('button', { name: 'Furniture', exact: true }).press('Enter');
  await expect(search(page)).toBeVisible();
}

async function language(page: Page, name: string) {
  await dialog(page).getByRole('combobox', { name: 'Furniture language' }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test('on-demand furniture search includes set lore, individual pieces, local queries and keyboard controls', async ({ page }) => {
  const requests: URL[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.includes('/furniture/')) requests.push(url);
  });
  await page.goto('/story?view=list&category=main');
  await expect(more(page)).toBeVisible();
  expect(requests).toHaveLength(0);
  await openFurniture(page);
  const shelf = dialog(page);
  await expect(shelf.locator('summary').first()).toContainText('Individual pieces');
  await expect(shelf.locator('details').nth(1).locator('summary')).toContainText('Warehouse');
  const warehouse = shelf.locator('summary', { hasText: 'Warehouse' }).first();
  await warehouse.press('Enter');
  await expect(shelf.getByText('Large Shelf', { exact: true })).toBeVisible();
  await search(page).fill('hold a lot of goods');
  await expect(shelf.locator('details')).toHaveCount(1);
  await expect(shelf.locator('details[open]')).toContainText('Large Shelf');
  await expect(shelf.locator('details[open]')).not.toContainText('Cardboard Box');
  await search(page).fill('Leisure Pod');
  await expect(shelf.locator('details[open]')).toContainText('Individual pieces');
  await expect(shelf.locator('details[open]')).toContainText('No one uses it to work.');
  await search(page).fill('Twilight of Wolumonde');
  await expect(shelf.locator('details[open]')).toContainText('Leithanian Nights');
  await expect(shelf.getByRole('link', { name: '[Side Story] Twilight of Wolumonde', exact: true }))
    .toHaveAttribute('href', '/events/%5BSide%20Story%5D%20Twilight%20of%20Wolumonde#furniture');
  await search(page).fill('unlikely private phrase 3127773');
  await expect(shelf.getByRole('status')).toContainText('No furniture matches');
  await search(page).press('Escape');
  await expect(search(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(shelf).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  expect(requests.map(url => url.pathname.split('/').pop() + url.search)).toEqual(['en.json']);
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_PROGRESS_KEY)).toBeNull();
});

test('localized furniture retries invalid content and identifies English fallback without writing preferences', async ({ page }) => {
  let fail = true;
  await page.route('**/furniture/en.json', route => {
    if (!fail) return route.fallback();
    fail = false;
    return route.fulfill({ json: { groups: [] } });
  });
  await page.goto('/story?view=list');
  await openFurniture(page);
  const shelf = dialog(page);
  await expect(shelf.getByRole('alert')).toContainText('Could not load');
  await shelf.getByRole('button', { name: 'Retry' }).click();
  await expect(shelf.locator('summary').nth(1)).toContainText('Warehouse');
  await language(page, '日本語');
  await search(page).fill('大型棚');
  await expect(shelf.locator('summary [lang=ja]').first()).toContainText('貨物倉庫');
  await expect(shelf.locator('details[open]')).toContainText('スチール棚');
  await language(page, '繁體中文');
  await search(page).fill('Originium Applications Lab');
  await expect(shelf.locator('summary [lang=en]').first()).toContainText('English');
  await language(page, '简体中文');
  await search(page).fill('Mini-Mart Drink Stand');
  await expect(shelf.locator('details[open] [lang=en]').first()).toContainText('English');
  await language(page, '한국어');
  await search(page).clear();
  await expect(shelf.locator('summary [lang=ko]').first()).toBeVisible();
  expect(await shelf.evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [STORY_PROGRESS_KEY, STORY_LANGUAGE_KEY]))
    .toEqual([null, null]);
});

test('a saved language loads just its own file and switching here preserves the reader selection', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, 'jp'), STORY_LANGUAGE_KEY);
  const requests: string[] = [];
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (pathname.includes('/furniture/')) requests.push(pathname.split('/').at(-1)!);
  });
  await page.goto('/story?view=list');
  await openFurniture(page);
  await expect(dialog(page).locator('summary [lang=ja]').first()).toContainText('貨物倉庫');
  expect(requests).toEqual(['jp.json']);
  await language(page, 'English');
  await expect(dialog(page).locator('summary [lang=en]').first()).toContainText('Warehouse');
  expect(await page.evaluate(key => localStorage.getItem(key), STORY_LANGUAGE_KEY)).toBe('jp');
});

for (const [id, name] of [
  ['story_ash_set_1', 'Ash'], ['uniequip_002_amiya2', 'Amiya (Guard)'],
  ['uniequip_002_amiya3', 'Amiya (Medic)'], ['uniequip_003_texas2', 'Texas the Omertosa'],
  ['story_jnight_set_1', 'Justice Knight'],
]) {
  test('record or module opens files for ' + name, async ({ page }) => {
    await page.goto('/story?view=list&chapter=' + id);
    const link = chapter(page).getByRole('link', { name: 'Operator files · ' + name, exact: true });
    await expect(link).toHaveAttribute('href', operatorHref(name, 'files'));
    await link.click();
    await expect(page.locator('#operator-files')).toBeInViewport({ timeout: 25000 });
    await expect(page).toHaveURL(/#files$/);
    expect(decodeURIComponent(new URL(page.url()).pathname)).toBe('/operators/' + name);
  });
}

test('event furniture uses the original matching set and is absent on unrelated chapters', async ({ page }) => {
  await page.goto('/story?view=list&chapter=main_0');
  await expect(chapter(page)).toBeVisible();
  await expect(chapter(page).getByRole('link', { name: 'Event furniture' })).toHaveCount(0);
  await page.goto('/story?view=list&chapter=act11d0');
  const link = chapter(page).getByRole('link', { name: 'Event furniture' });
  await expect(link).toHaveAttribute('href', '/events/%5BSide%20Story%5D%20Twilight%20of%20Wolumonde#furniture');
  await link.click();
  await expect(page.locator('#event-section-panel-furniture')).toContainText('Leithanian Nights', { timeout: 20000 });
  await expect(page.locator('#event-section-panel-furniture')).toBeInViewport();
  await expect(page).toHaveURL(/#furniture$/);
});
