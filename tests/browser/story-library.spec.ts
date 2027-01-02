import { switchFromTerra } from './story-views';
import { showFullScript } from './storyScriptFixture';
import { expect, test } from '@playwright/test';
import { rowCensus } from './row-census';
import { existsSync, readFileSync } from 'node:fs';
import external from '../../data/story-library.json';
import mapData from '../../data/story-map.json';
import { STORY_CATEGORIES, type StoryCategory } from '../../lib/story/storyLibrary';
import { catalogueReader, LOCAL_STORY, STORY_REVISION } from '../../lib/story/storyRelease';
import { STORY_PROGRESS_KEY } from '../../lib/story/storyProgress';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';

// Local reviews use the merged reader catalogue after generate:public.
const generated = 'public/story-reader/catalogue.json';
const libraryData: typeof external = LOCAL_STORY && existsSync(generated)
  ? JSON.parse(readFileSync(generated, 'utf8')) ?? external : external;

// Counted from story-catalogue/story-{library,map}.json and the verified
// catalogue supplement, which restores Mechanist's missing module.
const catalogue = {
  revision: 'cd758bf6e2f24b61805c019f63c70f64c2940dc2',
  counts: { main: 18, side: 53, mini: 21, manga: 18, rogue: 48, sandbox: 3, extra: 10, record: 379, module: catalogueReader ? 490 : 489 } satisfies Record<StoryCategory, number>,
};
const categoryCount = (id: StoryCategory) => LOCAL_STORY
  ? id === 'manga' ? mapData.manga.length : libraryData.entries.filter(entry => entry.category === id).length
  : catalogue.counts[id];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now() })));
});

test('list content mounts in batches; full search, category counts and portraits stay available', async ({ page }) => {
  // Hold intersections to verify that off-screen content is absent from the DOM.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'IntersectionObserver', { value: class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        if (target.classList.contains('load-on-scroll') && target.closest('.story-library')) Object.defineProperty(window, 'storyNextBatch', { configurable: true, value: () => this.callback([{ target, isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver) });
      }
      disconnect() {} unobserve() {}
    }, configurable: true });
  });
  await page.goto('/story?view=list');
  const cards = page.locator('.story-library .story-list-card');
  await expect(cards).toHaveCount(48);
  if (!LOCAL_STORY) expect(STORY_REVISION).toBe(catalogue.revision);
  const total = LOCAL_STORY ? libraryData.entries.length + mapData.manga.length
    : Object.values(catalogue.counts).reduce((sum, count) => sum + count, 0);
  await expect(page.locator('.story-library-count')).toHaveText(`${total} stories`);
  await page.evaluate(() => (window as unknown as { storyNextBatch: () => void }).storyNextBatch());
  await expect(cards).toHaveCount(96);
  await page.getByRole('combobox', { name: 'Story category' }).click();
  const options = page.getByRole('option');
  await expect(options).toHaveText([`All categories (${total})`, ...STORY_CATEGORIES.map(([id, label]) => `${label} (${categoryCount(id)})`)]);
  await page.getByRole('option', { name: /^Operator Records \(\d+\)$/ }).click();
  await expect(cards).toHaveCount(48);
  await page.getByRole('searchbox', { name: 'Search stories' }).fill('Ling');
  const ling = cards.filter({ hasText: /^Ling \[/ }).first();
  await expect(ling).toBeVisible();
  await expect(ling.locator('img')).toHaveAttribute('src', /star-icons\/Ling/);
  await expect(ling.locator('img')).toHaveAttribute('loading', 'lazy');
  await ling.click();
  await expect(page.locator('.story-chapter-dialog')).toBeVisible();
});

test('the Stories grid, compact list and dialog show the full Thunder cover', async ({ page }) => {
  await page.goto('/story?view=list&category=side&q=act50side');
  const card = page.locator('.story-list-card[href="/story?chapter=act50side"]');
  const art = card.locator('img');
  await expect(art).toHaveAttribute('src', /\/story-map\/.*\.webp$/);
  await expect.poll(() => art.evaluate((image: HTMLImageElement) =>
    image.naturalWidth > 0 && image.naturalHeight > image.naturalWidth)).toBe(true);
  await expect(art).toHaveCSS('object-fit', 'contain');
  const src = await art.getAttribute('src');
  await page.getByRole('button', { name: 'Compact list' }).click();
  await expect(art).toHaveCSS('object-fit', 'contain');
  await expect(art).toHaveAttribute('src', src!);
  await card.press('Enter');
  const cover = page.locator('.story-chapter-art');
  await expect(cover).toHaveAttribute('src', src!);
  await expect(cover).toHaveCSS('object-fit', 'contain');
});

test('portrait and landscape Side Content art stay whole without changing row height', async ({ page }) => {
  await page.goto('/story?view=list&category=extra');
  const images = page.locator('.story-list[data-category="extra"] .story-list-cover img');
  await expect.poll(() => images.evaluateAll(elements => {
    const loaded = elements as HTMLImageElement[];
    return loaded.some(image => image.naturalWidth > image.naturalHeight)
      && loaded.some(image => image.naturalHeight > image.naturalWidth);
  })).toBe(true);
  const frames = await images.evaluateAll(elements => elements.map(element => ({
    height: element.getBoundingClientRect().height, fit: getComputedStyle(element).objectFit,
  })));
  expect(frames.every(frame => frame.fit === 'contain' && Math.abs(frame.height - frames[0].height) < 1)).toBe(true);
});

test('approaching the end loads another batch without changing the full category count', async ({ page }) => {
  await page.goto('/story?view=list&category=record');
  const cards = page.locator('.story-library .story-list-card');
  await expect(cards.first()).toBeVisible();
  const before = await cards.count();
  const records = categoryCount('record');
  expect(before).toBeLessThan(records);
  await cards.last().focus();
  await cards.last().scrollIntoViewIfNeeded();
  await expect.poll(() => cards.count()).toBeGreaterThan(before);
  await expect(page.locator('.story-library-count')).toHaveText(`${records} stories`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the complete library navigates categories and opens an off-canvas module', async ({ page }) => {
  await page.goto('/story?view=list&category=module&q=Ling');
  await expect(page.locator('[data-story-nav] [data-section=list][aria-current]')).toBeVisible();
  await expect(page.locator('[data-story-tools]')).toBeVisible();
  const title = await page.locator('[data-story-nav] [data-section=list][aria-current]').boundingBox();
  const actions = await page.locator('[data-story-tools]').boundingBox();
  expect(title && actions).toBeTruthy();
  expect(title!.x + title!.width <= actions!.x + 1 || title!.y + title!.height <= actions!.y + 1, 'the compact header actions do not overlap the title').toBe(true);
  const library = page.locator('.story-library');
  await expect(library.getByRole('heading', { name: /Modules/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(rowCensus, { centre: 2, height: 1 })).toEqual([]);
  const card = library.getByRole('link', { name: /Ling, SUM Y/ });
  await expect(card).toBeVisible();
  await card.click();
  const dialog = page.locator('.story-chapter-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('h2')).toContainText('Ling, SUM Y');
  const link = dialog.getByRole('link', { name: /Start reading/ });
  const timo = 'https://arknights.timo.beer/story.html#module&uniequip_002_ling&0';
  await expect(link).toHaveAttribute('href', catalogueReader ? '/story/read?chapter=uniequip_002_ling&part=0' : timo);
  if (catalogueReader) await expect(dialog.locator('.story-chapter-part .story-episode-external')).toHaveAttribute('href', timo);
  await dialog.getByRole('button', { name: 'Mark all as read', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Read');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  // Closing the dialog and settling its shallow URL update are separate effects.
  await expect(page).not.toHaveURL(/[?&]chapter=/);
  await expect(card).toContainText('Read');
  await expect(page.getByRole('searchbox', { name: 'Search stories' })).toHaveValue('Ling');
  await expect(page).toHaveURL(/q=Ling/);
  // A saved mark survives leaving and returning, without opening the external reader.
  await page.reload();
  await expect(library.getByRole('link', { name: /Ling, SUM Y/ })).toContainText('Read');
  await page.getByRole('searchbox', { name: 'Search stories' }).fill('');
  await page.getByRole('combobox', { name: 'Story category' }).click();
  await page.getByRole('option', { name: /^Vignettes/ }).click();
  await expect(library.getByRole('heading', { name: /Vignettes/ })).toBeVisible();
  await expect(library.getByRole('heading', { name: /Modules/ })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('search, keyboard navigation, missing chapters and map/list transitions stay usable', async ({ page }) => {
  await page.goto('/story?view=list&category=main');
  const library = page.locator('.story-library');
  const category = page.getByRole('combobox', { name: 'Story category' });
  await category.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(library.getByRole('heading', { name: /Side Stories/ })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search stories' }).fill('no-such-story-zzzz');
  await expect(library.getByText('No stories match these filters.')).toBeVisible();
  await library.getByRole('button', { name: 'Clear filters' }).click();
  await expect(library.getByRole('heading', { name: /^Main Story \d+$/ })).toBeVisible();
  /* The view switch names the view it opens, and retains its width on return. */
  const toggle = page.locator('[data-story-nav] [data-section=map]');
  const listWidth = await toggle.evaluate(el => el.getBoundingClientRect().width);
  await expect(page.getByRole('button', { name: 'Story Map', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Story Map', exact: true }).click();
  await expect(page.locator('[data-terra]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Story map', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveCount(0);
  await switchFromTerra(page, 'Full List');
  await expect(library).toBeVisible();
  expect(await toggle.evaluate(el => el.getBoundingClientRect().width)).toBeCloseTo(listWidth, 0);
  await expect(page.getByRole('heading', { name: 'Story list', exact: true })).toBeVisible();
  await page.goto('/story?view=list&chapter=missing-chapter');
  await expect(page.getByText('This chapter is not available in the current catalogue.')).toBeVisible();
  await expect(page.getByText('This chapter is not available in the current catalogue.')).toBeInViewport();
  await expect(page.locator('.story-chapter-dialog')).toHaveCount(0);
});

test('Integrated Strategies search opens IS7 endings and monthly texts in both native reading modes', async ({ page }) => {
  for (const [chapter, part, total, title, first] of [
    ['rogue_6', 2, 13, 'Reboot - A Glowing Sapling', 'Operator Aphrissa brought a gift'],
    ['rogue_6_month_team_1', 0, 3, 'Floor 1', 'One winter night, a woman runs'],
  ] as const) {
    await page.goto('/story?view=list&category=rogue');
    await page.getByRole('searchbox', { name: 'Search stories' }).fill(part ? 'IS7' : 'IS 7');
    const card = page.locator(`.story-list-card[href="/story?chapter=${chapter}"]`);
    await expect(card).toContainText('The Black Flow of the Drowning Seekers');
    await expect(card.locator('.story-chapter-prefix')).toHaveText('IS7');
    await expect(card.locator('img')).toHaveAttribute('src', /rogue_6/);
    await card.click();
    const dialog = page.locator('.story-chapter-dialog');
    await expect(dialog.locator('[data-story-chapter]')).toHaveAttribute('aria-busy', 'false');
    const parts = dialog.locator('.story-chapter-name');
    await expect(parts).toHaveCount(total);
    await expect(dialog.locator('a[href*="timo.beer"], a[href*="undefined"]')).toHaveCount(0);
    for (let i = 0; i < total; i++) await expect(parts.nth(i)).toHaveAttribute('href', `/story/read?chapter=${chapter}&part=${i}`);
    await expect(parts.nth(part)).toHaveText(title);
    await parts.nth(part).click();
    const scene = page.getByRole('article', { name:'Scene' });
    await expect(scene.locator('[data-reader-dialogue]')).toContainText(first);
    await expect(page.locator('a[href*="timo.beer"], a[href*="undefined"]')).toHaveCount(0);
    await page.getByRole('button', { name:'Script', exact:true }).click();
    await showFullScript(page);
    await expect(page.locator('#line-0')).toContainText(first);
    await page.locator('#line-1 button').click();
    await expect(page.locator('#line-1')).toHaveAttribute('data-current', 'true');
    await page.getByRole('button', { name:'Scene', exact:true }).click();
    await expect(scene.locator('[data-line="1"]')).toBeVisible();
    await page.reload();
    await expect(scene.locator('[data-line="1"]')).toBeVisible();
  }
});

test('reading status combines saved chapters, reader positions, category and search without changing progress', async ({ page }) => {
  const manga = mapData.manga.find(item => item.section === 'Rhine Lab')!;
  await page.addInitScript(({ id, progress, bookmarks }) => {
    if (localStorage.getItem(progress)) return;
    localStorage.setItem(progress, JSON.stringify({ main_1: [0] }));
    localStorage.setItem(bookmarks, JSON.stringify([['main_0', 2, 12], [id, 1, 3]]));
  }, { id: manga.id, progress: STORY_PROGRESS_KEY, bookmarks: READER_BOOKMARKS_KEY });
  await page.goto('/story?view=list&status=partial');
  const status = page.getByRole('combobox', { name: 'Reading status' });
  const cards = page.locator('.story-list-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: manga.title })).toContainText('Ch. 1 · p. 3');
  const saved = page.locator('.story-list-card[href="/story?chapter=main_0"]');
  const partial = page.locator('.story-list-card[href="/story?chapter=main_1"]');
  await expect(saved).toContainText('In progress');
  await expect(partial).toContainText('% read');
  await page.getByRole('combobox', { name: 'Story category' }).click();
  await page.getByRole('option', { name: /^Main Story/ }).click();
  await expect(cards).toHaveCount(2);
  await status.click();
  await page.getByRole('option', { name: 'Hide read' }).click();
  await page.getByRole('searchbox', { name: 'Search stories' }).fill('main_0');
  await expect(cards).toHaveCount(1);
  await saved.click();
  await page.getByRole('button', { name: 'Mark all as read', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(cards).toHaveCount(0);
  await status.click();
  await page.getByRole('option', { name: 'Read', exact: true }).click();
  await expect(saved).toHaveAttribute('data-read-state', 'read');
  await expect(page).toHaveURL(/status=read/);
  await page.reload();
  await expect(saved).toHaveAttribute('data-read-state', 'read');
  await expect(page.getByRole('searchbox', { name: 'Search stories' })).toHaveValue('main_0');
  await status.click();
  await page.getByRole('option', { name: 'Unread', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/story\?view=list$/);
  await expect(page.getByRole('searchbox', { name: 'Search stories' })).toBeFocused();
  await expect(saved).toHaveAttribute('data-read-state', 'read');
  await expect(partial).toHaveAttribute('data-read-state', 'partial');
});

test('release order applies across categories and survives compact view and reload', async ({ page, isMobile }) => {
  await page.addInitScript(mobile => localStorage.setItem('theme', mobile ? 'light' : 'dark'), isMobile);
  await page.goto('/story?view=list');
  const sort = page.getByRole('combobox', { name: 'Sort stories' });
  await sort.press('Enter');
  await sort.press('ArrowDown');
  await sort.press('Enter');
  const dates = page.locator('.story-list-card time');
  await expect(dates.first()).toBeVisible();
  const values = () => dates.evaluateAll(elements => elements.map(el => el.getAttribute('datetime')!));
  const newest = await values();
  expect(new Set(newest).size).toBeGreaterThan(1);
  expect(newest).toEqual([...newest].sort().reverse());
  await page.getByRole('button', { name: 'Compact list' }).click();
  await sort.click();
  await page.getByRole('option', { name: /oldest first/ }).click();
  await expect(page).toHaveURL(/sort=oldest/);
  const oldest = await values();
  expect(oldest).toEqual([...oldest].sort());
  expect(oldest[0] < newest[0]).toBe(true);
  await page.reload();
  await expect(sort).toHaveText('Oldest');
  await expect(dates.first()).toHaveAttribute('datetime', oldest[0]);
  await page.getByRole('combobox', { name: 'Story category' }).click();
  await page.getByRole('option', { name: /^Manga/ }).click();
  await expect(page.locator('.story-list-card').first().locator('time')).toBeVisible();
  await expect(page.locator('.story-list-card').last()).toContainText('Date unknown');
  await expect(page.locator('.story-list-card')).toHaveCount(categoryCount('manga'));
  await sort.click();
  await page.getByRole('option', { name: 'By category' }).click();
  await expect(page.getByRole('heading', { name: /^Manga / })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
