import { expect, test, type Page } from '@playwright/test';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { STORY_REPLIES_KEY } from '../../lib/story/storyReplies';
import { mockStoryReferences } from './storyReferenceFixture';

test.beforeEach(async ({ page, baseURL, isMobile }) => mockStoryReferences(page, baseURL!, isMobile));

const chapter = (page: Page) => page.locator('.story-chapter-dialog');
const links = (page: Page) => chapter(page).locator('[data-story-references]');
const progress = (page: Page) => page.evaluate(keys => keys.map(key => localStorage.getItem(key)),
  [STORY_PROGRESS_KEY, STORY_REPLIES_KEY]);

async function show(page: Page, id: string) {
  await expect(page.locator('[data-story-chapter="' + id + '"]')).toHaveAttribute('aria-busy', 'false');
  await links(page).locator('summary').press('Enter');
  await expect(links(page)).toHaveAttribute('open', '');
  expect(await chapter(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
}

for (const [panel, label] of [['pvs', 'Event PVs'], ['medals', 'Event medals']]) {
  test('chapter opens the event ' + panel + ' panel and restores its expanded links on Back', async ({ page }) => {
    await page.goto('/story?view=list&category=side&q=Wolumonde&chapter=act11d0');
    await show(page, 'act11d0');
    const before = await progress(page);
    const link = links(page).getByRole('link', { name: label, exact: true });
    await expect(link).toHaveAttribute('href', '/events/%5BSide%20Story%5D%20Twilight%20of%20Wolumonde#' + panel);
    await link.press('Enter');
    await expect(page).toHaveURL(new RegExp('#' + panel + '$'), { timeout: 20000 });
    await expect(page.locator('#event-section-panel-' + panel)).toBeInViewport();
    await expect(page.locator('#event-section-tab-' + panel)).toHaveAttribute('aria-current', 'true');
    await page.goBack();
    await expect(link).toBeVisible();
    await expect(links(page)).toHaveAttribute('open', '');
    const query = new URL(page.url()).searchParams;
    expect(query.get('chapter')).toBe('act11d0');
    expect(query.get('q')).toBe('Wolumonde');
    expect(await progress(page)).toEqual(before);
  });
}

test('the chapter 17 terminal and gallery leave progress untouched and never prefetch Timo', async ({ page, context }) => {
  const requests: string[] = [];
  // A new tab does not inherit page routes. Serve only a local placeholder.
  await context.route('https://arknights.timo.beer/**', route => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<title>Local reference fixture</title>' });
  });
  await page.goto('/story?view=list&chapter=main_17');
  await show(page, 'main_17');
  const before = await progress(page);
  const menu = links(page).getByRole('link', { name: 'Watch before reading · Terra Historicus · Timo' });
  await expect(menu).toHaveAttribute('href', 'https://arknights.timo.beer/main/chapter-17');
  const terminal = links(page).getByRole('link', { name: 'AMa-10 interactive terminal · Timo' });
  const url = 'https://arknights.timo.beer/main/chapter-17/terminal';
  await expect(terminal).toHaveAttribute('href', url);
  await expect(terminal).toHaveAttribute('target', '_blank');
  await expect(terminal).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(links(page).locator('video, audio, iframe, img')).toHaveCount(0);
  await expect(links(page).getByRole('link', { name: 'Event medals' })).toHaveCount(0);
  expect(requests).toEqual([]);
  const [tab] = await Promise.all([page.waitForEvent('popup'), terminal.click()]);
  await expect(tab).toHaveTitle('Local reference fixture');
  await tab.close();
  expect(requests).toEqual([url]);
  await expect(terminal).toBeVisible();
  expect(await progress(page)).toEqual(before);
});

test('each menu covers all its viewing groups once without unrelated links or embedded content', async ({ page }) => {
  await page.goto('/story?view=list&chapter=act21side');
  await show(page, 'act21side');
  await expect(links(page).getByRole('link', { name: 'Watch before and after · Terra Historicus · Timo' }))
    .toHaveAttribute('href', 'https://arknights.timo.beer/side/il-siracusano');
  await expect(links(page).locator('a[href^="https:"]')).toHaveCount(1);
  await page.goto('/story?view=list&chapter=rogue_3');
  await expect(chapter(page).getByRole('link', { name: 'Trailers · Terra Historicus · Timo' }))
    .toHaveAttribute('href', 'https://arknights.timo.beer/integrated-strategies/expeditioners-joklumarkar/guide#stories');
  await page.goto('/story?view=list&chapter=main_0');
  await expect(chapter(page)).toBeVisible();
  await expect(links(page)).toHaveCount(0);
  await expect(chapter(page).getByRole('link', { name: /Watch before|terminal|Event PVs|Event medals/ })).toHaveCount(0);
});

test('library links lead to distinct external video and gallery menus', async ({ page }) => {
  await page.goto('/story?view=list');
  await page.getByRole('button', { name: 'More reading options', exact: true }).press('Enter');
  const menu = page.getByRole('region', { name: 'More reading options', exact: true });
  for (const [label, path] of [['Lore videos on Timo', 'lore-videos'], ['Terra: A Journey on Timo', 'side-content/terra-a-journey']]) {
    const link = menu.getByRole('link', { name: label, exact: true });
    await expect(link).toHaveAttribute('href', 'https://arknights.timo.beer/' + path);
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toHaveAttribute('target', '_blank');
    await link.focus();
    await expect(link).toBeInViewport();
  }
  expect(await menu.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
