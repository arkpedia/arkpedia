import { expect, test, type Page } from '@playwright/test';
import { readRecord } from '../../endfield/lib/files';
import { stubYouTube } from './youtube-stub';
import { openMusicMenu } from './music-navigation-helpers';

/*
 * The pages Arkpedia Endfield has in this app (lib/edition/routes.ts): the shared music pages and
 * makers at addresses of their own, in that site's colours and header, with one player behind both
 * editions (docs/features/endfield.md, "Pages both editions have").
 */

const PAGES = ['/endfield/music', '/endfield/music/discover', '/endfield/tier-list', '/endfield/chart-maker', '/endfield/gacha-simulator'];
/** The pages only Endfield has here: each a view the Endfield site shows too (endfield/views). */
const OWN = ['/endfield', '/endfield/news', '/endfield/versions/1-0', '/endfield/calendar', '/endfield/archive', '/endfield/operators', '/endfield/operators/ardelia', '/endfield/weapons', '/endfield/weapons/operators'];
const edition = (page: Page) => page.locator('html');
const push = (page: Page, href: string) => page.evaluate(to => (window as unknown as { next: { router: { push(href: string): Promise<boolean> } } }).next.router.push(to), href);

test.beforeEach(async ({ page }) => {
  await stubYouTube(page);
});

test('Story art opens on the operator page and the archive keeps shareable artwork links', async ({ page }) => {
  const links = readRecord<{ operatorStories?: { eventId?: string }[] }>('endfield-patches.json')?.operatorStories;
  await page.goto('/endfield/operators/rossi');
  const story = page.getByRole('button', { name: 'Story art', exact: true });
  if (!links?.some(link => link.eventId === '1-1-the-red-knight')) {
    await expect(story).toHaveCount(0);
    return;
  }
  await story.scrollIntoViewIfNeeded();
  const before = page.url();
  const position = () => story.evaluate(button => button.getBoundingClientRect().top);
  const top = await position();
  await story.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('The Red Knight');
  await expect(dialog.locator('img')).toHaveAttribute('src', /events\/the-red-knight\.webp/);
  await expect(page).toHaveURL(before);
  await page.keyboard.press('Escape');
  await expect(story).toBeFocused();
  await expect(page).toHaveURL(before);
  expect(await position()).toBeCloseTo(top, 0);

  const shared = '/endfield/archive?section=characterStories&item=story-rossi';
  await page.goto(shared);
  await expect(dialog).toHaveAccessibleName('The Red Knight');
  await expect(dialog.getByRole('link', { name: 'View operator' })).toHaveAttribute('href', '/endfield/operators/rossi');
  if (links.length > 1) {
    await page.keyboard.press('ArrowRight');
    await expect(page).not.toHaveURL(shared);
    await dialog.getByRole('button', { name: 'Previous artwork' }).click();
    await expect(page).toHaveURL(shared);
  }
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/endfield/archive?section=characterStories');
});

test('the server draws each page in the Endfield edition, under its own address and header', async ({ page }) => {
  for (const path of [...PAGES, ...OWN]) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).toMatch(/<html[^>]*data-edition="endfield"/);
    expect(html, path).toContain(`<link rel="canonical" href="https://www.arkpedia.net${path}"`);
    expect(html, path).not.toContain('name="robots" content="noindex"');
    expect(html, path).toMatch(/<link rel="icon" href="[^"]+\/essential-icons\/Arkpedia\.webp"/);
    await page.goto(path);
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /\/essential-icons\/Arkpedia\.webp$/);
    await expect(page.getByRole('link', { name: 'Arkpedia Endfield home' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
  expect(await (await page.request.get('/music')).text()).not.toMatch(/<html[^>]*data-edition/);
});

test('no link of the music pages or the makers leaves the Endfield edition', async ({ page }) => {
  const stray = () => page.locator('a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')!).filter(href => /^\/(music|polls)(\/|\?|$)/.test(href)));
  for (const path of [...PAGES, '/endfield/music?view=library', '/endfield/music?view=player', '/endfield/music?view=player&panel=queue']) {
    await page.goto(path);
    await expect(page.locator('.page-header h1').first()).toBeVisible();
    if (path.startsWith('/endfield/music')) await openMusicMenu(page);
    expect(await stray(), path).toEqual([]);
  }
});

test('an Endfield song started under "Arknights" plays, and goes on as the reader steps between the editions', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({ version: 1, analytics: false, externalMedia: true, externalMediaChosen: true, savedAt: Date.now() }));
    localStorage.setItem('musicEndfieldNoticeDismissed', 'true');
    if (localStorage.getItem('musicGames') === null) localStorage.setItem('musicGames', 'arknights');
  });
  await page.goto('/endfield/music?view=library');
  // Endfield's songs are listed, and the reader's choice is left as it was.
  const rows = page.locator('.music-all-songs-list [data-song-id]');
  await expect(rows.first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('arknights');
  const id = (await rows.first().getAttribute('data-song-id'))!;
  await rows.first().getByRole('button', { name: /^Play / }).first().click();
  const playing = () => page.evaluate(() => { const yt = (window as unknown as { __yt?: { videoId: string; state: number; players: number } }).__yt; return yt && { id: yt.videoId, state: yt.state, players: yt.players }; });
  await expect.poll(playing).toEqual({ id, state: 1, players: 1 });
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('all');

  await push(page, '/endfield/tier-list');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tier list maker');
  await expect(edition(page)).toHaveAttribute('data-edition', 'endfield');
  expect(await playing()).toEqual({ id, state: 1, players: 1 });
  // The header's own switch, both ways: one document, so one player.
  for (const here of ['arknights', 'endfield']) {
    if (test.info().project.name === 'mobile') await page.locator('.mobile-nav-menu-btn:visible').first().click();
    const header = test.info().project.name === 'mobile' ? page.getByRole('dialog') : page.locator('.site-nav');
    await header.getByRole('button', { name: here === 'endfield' ? 'Arknights' : 'Endfield', exact: true }).click();
    await page.locator('[data-edition-peek]').click();
    await expect(page).toHaveURL(here === 'endfield' ? /\/endfield$/ : /\/$/);
    if (here === 'endfield') await expect(edition(page)).toHaveAttribute('data-edition', 'endfield');
    else await expect(edition(page)).not.toHaveAttribute('data-edition');
    await expect(page.locator('[data-game-sweep]')).toHaveCount(0);
    await expect(edition(page)).not.toHaveAttribute('data-edition-arrival');
    expect(await playing()).toEqual({ id, state: 1, players: 1 });
  }

  await push(page, '/music?view=library');
  await expect(edition(page)).not.toHaveAttribute('data-edition');
  expect(await playing()).toEqual({ id, state: 1, players: 1 });
  await page.goBack();
  await expect(edition(page)).toHaveAttribute('data-edition', 'endfield');
  expect(await playing()).toEqual({ id, state: 1, players: 1 });
});

test('the Endfield makers keep a board of their own, and open with an Endfield one made on Arkpedia', async ({ page }) => {
  for (const [own, shared, key, name] of [
    ['/endfield/tier-list', '/polls/tier-list', 'arkpedia:tier-list:v1', 'Name your tier list'],
    ['/endfield/chart-maker', '/polls/chart-maker', 'arkpedia:chart-maker:v1', 'Name your chart'],
  ]) {
    const title = page.getByPlaceholder(name);
    await page.goto(shared);
    await page.getByRole('group', { name: 'Game', exact: true }).getByRole('button', { name: 'Endfield', exact: true }).click();
    await title.fill('Made on Arkpedia');
    await expect.poll(() => page.evaluate(k => localStorage.getItem(k) ?? '', key)).toContain('Made on Arkpedia');
    await page.goto(own);
    await expect(title).toHaveValue('Made on Arkpedia');
    await expect(page.getByRole('group', { name: 'Game', exact: true })).toHaveCount(0);
    await title.fill('Made on Endfield');
    await expect.poll(() => page.evaluate(k => localStorage.getItem(k) ?? '', `${key}:endfield`)).toContain('Made on Endfield');
    await page.goto(shared);
    await expect(title).toHaveValue('Made on Arkpedia');
  }
});

test('the database pages link only inside Endfield, the way back to Arkpedia aside', async ({ page }) => {
  for (const path of [...OWN, '/endfield/archive?section=maps&view=art']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
    const stray = await page.locator('a[href^="/"]').evaluateAll(links => links.filter(link => !link.closest('[class*="privacy"], [class*="consent"]'))
      .map(link => link.getAttribute('href')!).filter(href => !/^\/endfield(\/|\?|#|$)/.test(href) && !['/', '/cookies'].includes(href)));
    expect(stray, path).toEqual([]);
  }
});

test('search, a filtered roster and Back keep an Endfield reader in Endfield', async ({ page }) => {
  await page.goto('/endfield/operators');
  await page.getByRole('button', { name: 'Search Endfield' }).filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Search Endfield' });
  await dialog.locator('input').fill('Dolly Rush');
  await expect(dialog.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/endfield\/operators\/ardelia\?skill=battle$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ardelia');

  await page.locator('main a.label-tag').first().click();
  await expect(page).toHaveURL(/\/endfield\/operators\?role=/);
  const roster = page.url();
  await page.locator('.roster-grid a:not([href*="/ardelia"])').first().click();
  await expect(page).toHaveURL(/\/endfield\/operators\/[a-z-]+$/);
  await page.locator('a.back-btn').click();
  await expect(page).toHaveURL(roster);
});

test('a voice pack brings its transcript, and an unknown operator is a plain 404', async ({ page }) => {
  const answer = page.waitForResponse(response => response.url().includes('/api/endfield/captions'));
  await page.goto('/endfield/operators/ardelia?voice=jp#voiceLines');
  const captions = await (await answer).json();
  expect(captions.code).toBe('JP');
  await expect(page.locator('[lang="ja"]').first()).toBeVisible();
  expect((await page.request.get('/endfield/operators/nobody')).status()).toBe(404);
  expect((await page.request.get('/api/endfield/captions?id=chr_9999_nobody&locale=jp')).status()).toBe(404);
});
