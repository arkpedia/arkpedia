import { expect, test, type Page } from '@playwright/test';
import { stubYouTube } from './youtube-stub';
import { openMusicMenu } from './music-navigation-helpers';

/*
 * The pages Arkpedia Endfield has in this app (lib/edition/routes.ts): the shared music pages and
 * makers at addresses of their own, in that site's colours and header, with one player behind both
 * editions (docs/features/endfield.md, "Pages both editions have").
 */

const PAGES = ['/endfield/music', '/endfield/music/discover', '/endfield/tier-list', '/endfield/chart-maker', '/endfield/gacha-simulator'];
const edition = (page: Page) => page.locator('html');
const push = (page: Page, href: string) => page.evaluate(to => (window as unknown as { next: { router: { push(href: string): Promise<boolean> } } }).next.router.push(to), href);

test.beforeEach(async ({ page }) => {
  await stubYouTube(page);
  // The header's search reads the Endfield site's index through this app; no test needs the network.
  await page.route('**/api/endfield/search', route => route.fulfill({ json: [] }));
});

test('the server draws each page in the Endfield edition, under its own address and header', async ({ page }) => {
  for (const path of PAGES) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).toMatch(/<html[^>]*data-edition="endfield"/);
    expect(html, path).toContain(`<link rel="canonical" href="https://www.arkpedia.net${path}"`);
    await page.goto(path);
    await expect(page.getByRole('link', { name: 'Arkpedia Endfield home' }).first()).toBeVisible();
    await expect(page.locator('.page-header h1').first()).toBeVisible();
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
