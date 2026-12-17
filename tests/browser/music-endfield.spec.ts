import { chooseMusicView, openMusicMenu, openPlayerActions } from './music-navigation-helpers';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { stubYouTube, youtube } from './youtube-stub';
import { CROSSOVER_PAGE_MUSIC } from '../../lib/music/crossoverPageMusic';
import { encodeHandover, HANDOVER_FRAGMENT } from '../../lib/music/musicHandover';
import { FAVORITES_PLAYLIST_ID } from '../../lib/music/musicPlaylists';
import { MUSIC_RESUME_KEY, takeMusicResume, type MusicResumeState } from '../../lib/music/musicResume';

/** A sessionStorage stand-in, to check a record the way the player reads it. */
function memoryStore(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
}

/*
 * One Sound Archive for both games (decided 2026-12-15, docs/features/endfield.md). Arknights:
 * Endfield's songs (data/endfield-albums.json) are in the player's catalogue, each row marked game
 * 'endfield', and the reader's game choice, All · Arknights · Endfield (lib/music/songFilter.ts,
 * both games until picked), rules every list that draws from it: the Library, Discover, Play all
 * and a saved playlist's queue alike. The choice is kept in this browser and drawn in the
 * Library's header, at the top of Discover, under Playlists in the sidebar and in the player's ⋯
 * menu. `?game=` on the music pages sets it and leaves the address. The Endfield site's music pages
 * hand their lists over in `#music-handover=` (components/music/MusicArrival.tsx).
 */

interface Row { videoId?: string; cid?: string; title: string; altTitle?: string; album?: string; game?: string }
async function catalogue(page: Page): Promise<Row[]> {
  const songs: Row[] = (await (await page.request.get('/music-catalogue.json')).json()).songs;
  // The app supplements older published catalogues with reviewed crossover recordings.
  const ids = new Set(songs.map(idOf));
  return [...songs, ...CROSSOVER_PAGE_MUSIC.filter(entry => !ids.has(entry.song.id)).map(entry => entry.song)];
}
const idOf = (row: Row) => row.videoId || `msr:${row.cid}`;
const choice = (scope: Locator | Page) => scope.getByRole('group', { name: 'Games', exact: true });
const pressed = (scope: Locator | Page) => choice(scope).locator('[aria-pressed="true"]');
const libraryChoice = (page: Page) => page.locator('.music-library');
/** Discover's own control: the class is on the group itself. */
const discoverChoice = (page: Page) => page.locator('.music-discover-games');
const popUp = (page: Page) => page.getByRole('dialog', { name: 'Endfield music on phones', exact: true });

test('?game= sets the game choice and leaves the address; the Library lists that game\'s songs, and the choice is kept', async ({ page }) => {
  await stubYouTube(page);
  const rows = await catalogue(page);
  const endfield = rows.filter((row) => row.game === 'endfield');
  expect(endfield.length).toBeGreaterThan(0);
  const all = new Set(rows.map(idOf));
  const arknights = new Set(rows.filter((row) => row.game !== 'endfield').map(idOf));

  await page.goto('/music?view=library&game=endfield');
  await expect(page).toHaveURL(url => url.searchParams.get('view') === 'library' && !url.searchParams.has('game'));
  const heading = page.locator('#music-library-heading');
  await expect(heading).toContainText(`${new Set(endfield.map(idOf)).size} songs`);
  await expect(pressed(libraryChoice(page))).toHaveText('Endfield');
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('endfield');
  const anArknightsSong = rows.find((row) => row.game !== 'endfield' && row.videoId)!;
  await page.getByRole('searchbox', { name: 'Search all songs' }).fill(anArknightsSong.title);
  await expect(page.locator(`.music-all-songs-list [data-song-id="${idOf(anArknightsSong)}"]`)).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search all songs' }).fill('');

  await page.reload();
  await expect(pressed(libraryChoice(page))).toHaveText('Endfield');
  await expect(heading).toContainText(`${new Set(endfield.map(idOf)).size} songs`);

  // The Library header's own control: Arknights, then All. One choice: the sidebar's follows.
  await choice(libraryChoice(page)).getByRole('button', { name: 'Arknights', exact: true }).click();
  await expect(heading).toContainText(`${arknights.size} songs`);
  await choice(libraryChoice(page)).getByRole('button', { name: 'All', exact: true }).click();
  await expect(heading).toContainText(`${all.size} songs`);
  await openMusicMenu(page);
  await expect(pressed(page.locator('.music-nav-settings'))).toHaveText('All');
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('all');
  expect(await page.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a new reader hears both games: the choice starts at All', async ({ page }) => {
  await stubYouTube(page);
  const rows = await catalogue(page);
  await page.goto('/music?view=library');
  await expect(pressed(libraryChoice(page))).toHaveText('All');
  await expect(page.locator('#music-library-heading')).toContainText(`${new Set(rows.map(idOf)).size} songs`);
});

test('Discover: the choice at its top; under Endfield it leaves out the Characters and Stories rows', async ({ page }) => {
  await stubYouTube(page);
  const headings = () => page.locator('.music-discover-section h2').allTextContents();
  await page.goto('/music/discover?game=endfield');
  await expect(page).toHaveURL(url => url.pathname === '/music/discover' && !url.searchParams.has('game'));
  const top = discoverChoice(page);
  await expect(top).toHaveAccessibleName('Games');
  await expect(top.locator('[aria-pressed="true"]')).toHaveText('Endfield');
  await expect.poll(headings).toContain('Browse by album');
  expect(await headings()).not.toContain('Browse by character');
  expect(await headings()).not.toContain('Browse by story');

  await top.getByRole('button', { name: 'Arknights', exact: true }).click();
  await expect.poll(headings).toContain('Browse by character');
  await top.getByRole('button', { name: 'All', exact: true }).click();
  await expect.poll(headings).toContain('Browse by character');
  // At its content width, not stretched across the page (ui-primitives rule 13).
  const box = (await top.boundingBox())!;
  const content = (await page.locator('.music-workspace-content').boundingBox())!;
  expect(box.width).toBeLessThan(content.width * 0.8);
});

test('Discover\'s search lists only the chosen game\'s songs', async ({ page }) => {
  await stubYouTube(page);
  const song = (await catalogue(page)).find((row) => row.game === 'endfield')!;
  const row = page.locator(`.music-discover-song-list [data-song-id="${idOf(song)}"]`);
  await page.goto(`/music/discover?q=${encodeURIComponent(song.title)}`);
  await expect(row.first()).toBeVisible();
  await discoverChoice(page).getByRole('button', { name: 'Arknights', exact: true }).click();
  await expect(row).toHaveCount(0);
  await discoverChoice(page).getByRole('button', { name: 'Endfield', exact: true }).click();
  await expect(row.first()).toBeVisible();
});

// The site search's Endfield rows lead to Discover with no game in the address. Under Arknights
// only, the list says the choice is why it is empty, and offers both games, rather than a bare
// "No songs match". The Library does the same for a search or a saved playlist.
test('a list the game choice empties says so and offers both games', async ({ page }) => {
  await stubYouTube(page);
  await page.addInitScript(() => { if (localStorage.getItem('musicGames') === null) localStorage.setItem('musicGames', 'arknights'); });
  const rows = await catalogue(page);
  const song = rows.find((row) => row.game === 'endfield' && row.videoId && row.album)!;
  const note = page.locator('[data-music-game-hidden]');
  await page.goto('/music/discover?q=endfield');
  await expect(note).toContainText(/Endfield songs? match(es)?, but your game choice shows Arknights only\./);
  await expect(page.getByText('No songs match.', { exact: false })).toHaveCount(0);
  await note.getByRole('button', { name: 'Show both games', exact: true }).click();
  await expect(discoverChoice(page).locator('[aria-pressed="true"]')).toHaveText('All');
  await expect(page.locator('.music-discover-song-list [data-song-id]').first()).toBeVisible();
  await expect(note).toHaveCount(0);

  // An Endfield album's facet, back on Arknights only.
  await discoverChoice(page).getByRole('button', { name: 'Arknights', exact: true }).click();
  // The album's id, as the site search links it, from its cover's file name.
  const albumId = (song as Row & { cover?: string }).cover?.match(/\/(endfield-[^/]+)_cover\./)?.[1];
  expect(albumId).toBeTruthy();
  await page.goto(`/music/discover?facet=${encodeURIComponent(`album:${albumId}`)}`);
  await expect(note).toContainText('but your game choice shows Arknights only.');

  // The Library: a search, and a saved playlist of the other game's songs.
  await page.goto(`/music?view=library&q=${encodeURIComponent(song.altTitle || song.title)}`);
  await expect(note).toContainText('but your game choice shows Arknights only.');
  await page.evaluate((id) => localStorage.setItem('arkpedia.music-playlists.v1', JSON.stringify([{ id: 'ef', name: 'Endfield only', tracks: [id] }])), idOf(song));
  await page.goto('/music?view=library&playlist=ef');
  await expect(note).toContainText('1 Endfield song matches, but your game choice shows Arknights only.');
  await note.getByRole('button', { name: 'Show both games', exact: true }).click();
  await expect(page.locator(`.music-all-songs-list [data-song-id="${idOf(song)}"]`)).toBeVisible();
});

test('a saved playlist plays only the chosen game\'s songs, and the ⋯ menu\'s choice brings the rest in', async ({ page }) => {
  await stubYouTube(page);
  await page.addInitScript(() => { if (localStorage.getItem('musicGames') === null) localStorage.setItem('musicGames', 'arknights'); });
  const rows = await catalogue(page);
  const endfield = rows.find((row) => row.game === 'endfield')!;
  const arknights = rows.find((row) => row.game !== 'endfield' && row.videoId)!;
  await page.goto('/music?view=queue');
  await openMusicMenu(page);
  await page.getByRole('button', { name: 'Playlists', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Music playlists' });
  const file = { kind: 'arkpedia-music-playlists', version: 1, playlists: [{ id: 'mixed', name: 'Both games', tracks: [arknights.videoId, endfield.videoId] }] };
  await dialog.locator('input[type=file]').setInputFiles({ name: 'mixed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await dialog.getByRole('combobox', { name: 'Saved playlist' }).click();
  await page.getByRole('option', { name: 'Both games', exact: true }).click();
  await dialog.getByRole('button', { name: 'Play playlist', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('hidden by Stream-safe or the game choice');
  await dialog.getByRole('button', { name: 'Close Music playlists', exact: true }).click();
  await chooseMusicView(page, /^Queue/);
  const queueRow = (id: string) => page.locator(`.music-queue-row[data-song-id="${id}"]`);
  await expect(queueRow(arknights.videoId!)).toBeVisible();
  await expect(queueRow(endfield.videoId!)).toHaveCount(0);

  // The bar's ⋯ menu holds the same choice, so the corner player on any page reaches it.
  await openPlayerActions(page);
  const menu = page.getByRole('dialog', { name: 'Player actions', exact: true });
  await expect(pressed(menu)).toHaveText('Arknights');
  await choice(menu).getByRole('button', { name: 'All', exact: true }).click();
  await expect(pressed(menu)).toHaveText('All');
  await page.keyboard.press('Escape');
  await chooseMusicView(page, /^Queue/);
  // Only the playlist's own Endfield song comes in, after what was there.
  await expect(queueRow(endfield.videoId!)).toBeVisible();
  await expect(page.locator('.music-queue-row')).toHaveCount(2);
});

// "endfield" finds the game's music: the site search's first row is Endfield music, which opens
// Discover's search for it, listing its songs under the default choice (both games).
test('the site search: "endfield" leads with Endfield music and its albums, and the row lists its songs in Discover', async ({ page }) => {
  await stubYouTube(page);
  const endfield = (await catalogue(page)).filter((row) => row.game === 'endfield');
  await page.goto('/music/discover');
  await page.getByRole('button', { name: 'Search Arkpedia' }).click();
  await page.getByRole('combobox', { name: 'Search Arkpedia' }).fill('endfield');
  const options = page.getByRole('option');
  await expect(options.first()).toContainText('Endfield music');
  await expect(options.nth(1)).toContainText('Album');
  await expect(options.nth(1)).toContainText('Endfield');
  await options.first().click();
  await expect(page).toHaveURL(/\/music\/discover\?q=endfield$/);
  await expect(page.locator(`.music-discover-song-list [data-song-id="${idOf(endfield[0])}"]`).first()).toBeVisible();
});

// Endfield's songs play only from YouTube, whose player a phone may not keep going reliably in the
// background. On a touch screen (the site's `(pointer: coarse)` check) the first Endfield song that
// starts in a page load says so in a pop-up, with "Don't show again" kept in this browser
// (lib/music/endfieldNotice.ts). A desktop's background tabs play on: none there.
async function playFromLibrary(page: Page, song: Row) {
  await page.getByRole('searchbox', { name: 'Search all songs' }).fill(song.altTitle || song.title);
  await page.locator(`.music-all-songs-list [data-song-id="${idOf(song)}"] .music-song-row-main`).first().click();
  await expect.poll(async () => (await youtube(page))?.videoId).toBe(song.videoId);
}

test('on a touch screen, the first Endfield song that starts says so in a pop-up, until Don\'t show again', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'only a touch screen shows it');
  await stubYouTube(page);
  const rows = (await catalogue(page)).filter((row) => row.game === 'endfield' && row.videoId);
  await page.goto('/music?view=library');
  expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches), 'the mobile project is a touch screen').toBe(true);
  await expect(popUp(page)).toHaveCount(0);
  await playFromLibrary(page, rows[0]);
  await expect(popUp(page)).toBeVisible();
  await expect(popUp(page)).toContainText('background play on phones may not work properly with them');
  // All of it on screen.
  const box = (await popUp(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await popUp(page).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(popUp(page)).toHaveCount(0);
  // Once a page load: the next Endfield song plays on without it.
  await playFromLibrary(page, rows[1]);
  await page.waitForTimeout(300);
  await expect(popUp(page)).toHaveCount(0);

  // A new page load asks again, until Don't show again. (Paused first, so the reload resumes no
  // song by itself and the one that starts is the one pressed.)
  const reload = async () => {
    await page.getByRole('region', { name: 'Player', exact: true }).getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(async () => (await youtube(page))?.state).toBe(2);
    await page.reload();
  };
  await reload();
  await playFromLibrary(page, rows[2]);
  await expect(popUp(page)).toBeVisible();
  await popUp(page).getByRole('checkbox', { name: 'Don’t show again', exact: true }).check();
  await popUp(page).getByRole('button', { name: 'Close Endfield music on phones', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('musicEndfieldNoticeDismissed'))).toBe('true');
  await reload();
  await playFromLibrary(page, rows[0]);
  await page.waitForTimeout(300);
  await expect(popUp(page)).toHaveCount(0);
});

test('on a desktop, an Endfield song starts without a pop-up', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a desktop\'s background tabs play on');
  await stubYouTube(page);
  const song = (await catalogue(page)).find((row) => row.game === 'endfield' && row.videoId)!;
  await page.goto('/music?view=library');
  await playFromLibrary(page, song);
  await page.waitForTimeout(300);
  await expect(popUp(page)).toHaveCount(0);
});

// A shuffled queue that the choice empties while autoplay plays: the queue's shuffle order empties
// with it. It once kept the longer queue's order, and the next song's lookup threw while
// rendering, which blanked the whole site (lib/music/queueOps.ts nextQueueStep).
test('a game pick that empties a shuffled queue while autoplay plays keeps the page', async ({ page }, info) => {
  const phone = info.project.name === 'mobile';
  // The phone's pop-up for the first Endfield song is not what this is about.
  await page.addInitScript(() => localStorage.setItem('musicEndfieldNoticeDismissed', 'true'));
  await stubYouTube(page);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const songs = await catalogue(page);
  // Autoplay picks at random, and a song with no YouTube upload plays from Monster Siren, which
  // the YouTube stand-in never hears of: keep those out of it.
  await page.addInitScript((ids) => localStorage.setItem('arkpediaMusicNoAutoplay', JSON.stringify(ids)), songs.filter((row) => !row.videoId).map(idOf));
  const song = songs.find((row) => row.game === 'endfield' && row.videoId)!;
  await page.goto('/music?view=library');
  // A search: its one song is the queue.
  await page.getByRole('searchbox', { name: 'Search all songs' }).fill(song.altTitle || song.title);
  await page.locator(`.music-all-songs-list [data-song-id="${idOf(song)}"] .music-song-row-main`).first().click();
  await expect.poll(async () => (await youtube(page))?.videoId).toBe(song.videoId);
  // A phone keeps Shuffle in Now playing's full controls; a desktop's bar has it.
  if (phone) await chooseMusicView(page, 'Now playing');
  const shuffle = (phone ? page.locator('.music-player-bottombar') : page.getByRole('region', { name: 'Player', exact: true }))
    .getByRole('button', { name: 'Shuffle', exact: true });
  await shuffle.click();
  await expect(shuffle).toHaveAttribute('aria-pressed', 'true');
  // The queue ends; autoplay carries on with a song outside it.
  await page.evaluate(() => (window as unknown as { __yt: { finish(): void } }).__yt.finish());
  await expect.poll(async () => (await youtube(page))?.videoId, { timeout: 20000 }).not.toBe(song.videoId);
  if (phone) await chooseMusicView(page, 'Library');
  await choice(libraryChoice(page)).getByRole('button', { name: 'Arknights', exact: true }).click();
  await expect(pressed(libraryChoice(page))).toHaveText('Arknights');
  await page.waitForTimeout(1000);
  // Still drawn: a throw while rendering unmounts everything.
  await expect(pressed(libraryChoice(page))).toHaveText('Arknights');
  expect(await page.evaluate(() => document.body.innerText.trim().length)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

// External media: one consent covers YouTube and Monster Siren. Without it the player never starts
// its engine, so no Endfield song (YouTube only) plays by itself; a press asks first.
test('without external media consent, an Endfield song neither autoplays nor plays before the reader allows it', async ({ page }) => {
  await stubYouTube(page, 'allow', { mediaConsent: false });
  const song = (await catalogue(page)).find((row) => row.game === 'endfield' && row.videoId)!;
  // A resume point on an Endfield song, as a page left playing one would have saved: a whole
  // record (lib/music/musicResume.ts), or the player would read none and prove nothing.
  const resume = {
    version: 1, savedAt: Date.now(), left: true, videoId: song.videoId!, title: song.title, seconds: 12, duration: 180, playing: true,
    queue: [song.videoId!], queueIndex: 0, shuffle: false, shuffleOrder: null, shufflePosition: 0, repeat: 'off', volume: 50,
  } satisfies MusicResumeState;
  expect(takeMusicResume(memoryStore({ [MUSIC_RESUME_KEY]: JSON.stringify(resume) }), Date.now())?.videoId).toBe(song.videoId);
  await page.addInitScript((record) => {
    if (sessionStorage.getItem('arkpediaMusicResume') === null) sessionStorage.setItem('arkpediaMusicResume', JSON.stringify({ ...record, savedAt: Date.now() }));
  }, resume);
  await page.goto('/music?view=library&game=endfield');
  await page.waitForTimeout(1000);
  expect(await youtube(page), 'no YouTube player without consent').toBeNull();
  await page.getByRole('searchbox', { name: 'Search all songs' }).fill(song.altTitle || song.title);
  await page.locator(`.music-all-songs-list [data-song-id="${idOf(song)}"] .music-song-row-main`).first().click();
  const consent = page.getByRole('dialog', { name: 'Allow external media?', exact: true });
  await expect(consent).toBeVisible();
  expect(await youtube(page)).toBeNull();
  await consent.getByRole('button', { name: 'Allow external media', exact: true }).click();
  await expect.poll(async () => (await youtube(page))?.videoId).toBe(song.videoId);
});

// The Endfield site's music pages send their lists here as the playlist dialog's "Export all"
// file, base64url, in #music-handover= (lib/music/musicHandover.ts).
const handover = (playlists: { id: string; name: string; tracks: string[] }[]) => `#${HANDOVER_FRAGMENT}=${encodeHandover(playlists)}`;
const handoverDialog = (page: Page) => page.getByRole('dialog', { name: 'Your Endfield music', exact: true });
/** A new document, as a link from the Endfield site is: a goto that changes only the fragment
 *  would stay in the same document. */
async function arrive(page: Page, address: string) {
  await page.goto('about:blank');
  await page.goto(address);
}

test('the Endfield site\'s hand-over: asked once, Not now keeps nothing, Add merges, and the same lists are not asked again', async ({ page }) => {
  await stubYouTube(page);
  const endfield = (await catalogue(page)).filter((row) => row.game === 'endfield' && row.videoId).map(idOf);
  const fragment = handover([
    { id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [endfield[0], endfield[1]] },
    { id: 'endfield-1', name: 'Night shift', tracks: [endfield[2], 'zzzzzzzzzz0'] },
    { id: 'endfield-2', name: 'Unknown only', tracks: ['zzzzzzzzzz1'] },
  ]);
  await page.goto(`/music/discover?game=endfield${fragment}`);
  const dialog = handoverDialog(page);
  await expect(dialog).toBeVisible();
  // Songs the archive does not have are left out, and a list left empty by that with them.
  await expect(dialog).toContainText('Add 1 playlist and 2 favourites from Arkpedia Endfield?');
  await expect(page).toHaveURL(url => url.pathname === '/music/discover' && url.hash === '' && !url.searchParams.has('game'));

  await dialog.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => ({
    taken: localStorage.getItem('musicHandoverTaken'),
    favourites: JSON.parse(localStorage.getItem('musicFavorites') ?? '[]'),
    names: JSON.parse(localStorage.getItem('arkpedia.music-playlists.v1') ?? '[]').map((list: { name: string }) => list.name),
  }))).toEqual({ taken: null, favourites: [], names: expect.not.arrayContaining(['Night shift']) });
  // A reload does not read the fragment again: it left the address.
  await page.reload();
  await page.waitForTimeout(1000);
  await expect(dialog).toHaveCount(0);

  // The next visit from the Endfield site asks again.
  await arrive(page, `/music${fragment}`);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await page.evaluate(() => ({
    favourites: JSON.parse(localStorage.getItem('musicFavorites') ?? '[]'),
    lists: JSON.parse(localStorage.getItem('arkpedia.music-playlists.v1') ?? '[]').map((list: { name: string; tracks: string[] }) => [list.name, list.tracks]),
  }));
  expect(saved.favourites).toEqual([endfield[0], endfield[1]]);
  expect(saved.lists).toEqual([['Favourites', [endfield[0], endfield[1]]], ['Night shift', [endfield[2]]]]);

  // The same lists again: nothing to ask. New ones on top: asked for those only.
  await arrive(page, `/music${fragment}`);
  await page.waitForTimeout(1500);
  await expect(dialog).toHaveCount(0);
  await arrive(page, `/music${handover([{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [endfield[0], endfield[1], endfield[3]] }])}`);
  await expect(dialog).toContainText('Add 1 favourite from Arkpedia Endfield?');
});

test('a hand-over that would add nothing, or is not one, says nothing and leaves the address', async ({ page }) => {
  await stubYouTube(page);
  const song = (await catalogue(page)).find((row) => row.game === 'endfield' && row.videoId)!;
  await page.addInitScript((id) => { if (localStorage.getItem('musicFavorites') === null) localStorage.setItem('musicFavorites', JSON.stringify([id])); }, idOf(song));
  await page.goto(`/music${handover([{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [idOf(song)] }])}`);
  await expect(page).toHaveURL(url => url.hash === '');
  await page.waitForTimeout(1500);
  await expect(handoverDialog(page)).toHaveCount(0);
  await arrive(page, `/music#${HANDOVER_FRAGMENT}=not*base64`);
  await expect(page).toHaveURL(url => url.hash === '');
  await page.waitForTimeout(1000);
  await expect(handoverDialog(page)).toHaveCount(0);
});

// The arrival rewrites the address once (MusicArrival): ?game= and the hand-over fragment out, any
// other fragment kept, the old view=queue mapped to the queue panel. MusicPage's own view=queue
// rewrite once raced it and, from the address before, put ?game= and the fragment back, so every
// reload reset the choice and read the lists again.
test('an arrival\'s address: ?game= and the hand-over leave it, view=queue opens the queue panel, other fragments stay', async ({ page }) => {
  await stubYouTube(page);
  const endfield = (await catalogue(page)).filter((row) => row.game === 'endfield' && row.videoId).map(idOf);
  const settled = async (check: (url: URL) => boolean) => {
    await expect(page).toHaveURL(check);
    // Still so once any later rewrite has run.
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(check);
  };
  const queuePanel = (url: URL) => url.pathname === '/music' && url.searchParams.get('view') === 'player' && url.searchParams.get('panel') === 'queue'
    && !url.searchParams.has('game') && url.hash === '';

  await page.goto('/music?view=queue&game=endfield');
  await settled(queuePanel);
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('endfield');
  // The reader picks again; a reload keeps that pick.
  await page.evaluate(() => localStorage.setItem('musicGames', 'all'));
  await page.reload();
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('all');

  for (const address of [`/music?view=queue&game=endfield${handover([{ id: 'night', name: 'Night shift', tracks: [endfield[0]] }])}`,
    `/music?view=queue${handover([{ id: 'day', name: 'Day shift', tracks: [endfield[1]] }])}`]) {
    await arrive(page, address);
    await expect(handoverDialog(page)).toBeVisible();
    await settled(queuePanel);
    await handoverDialog(page).getByRole('button', { name: 'Not now', exact: true }).click();
    await page.reload();
    await page.waitForTimeout(1500);
    await expect(handoverDialog(page)).toHaveCount(0);
  }

  await arrive(page, '/music?game=arknights#music-lyrics');
  await settled(url => url.pathname === '/music' && !url.searchParams.has('game') && url.hash === '#music-lyrics');
  expect(await page.evaluate(() => localStorage.getItem('musicGames'))).toBe('arknights');
});

// A hand-over that does not fit, or a save the browser refuses, is said, never dropped unsaid:
// over the limits with the reader's own lists it is offered as a file; a refused save keeps the
// question open with the reason, and nothing is remembered.
test('a hand-over over the playlist limits is offered as a file; a refused save says so and keeps the question', async ({ page }) => {
  await stubYouTube(page);
  const endfield = (await catalogue(page)).filter((row) => row.game === 'endfield' && row.videoId).map(idOf);
  await page.addInitScript(() => {
    if (localStorage.getItem('arkpedia.music-playlists.v1') !== null) return;
    localStorage.setItem('arkpedia.music-playlists.v1', JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: `mine${i}`, name: `Mine ${i}`, tracks: [] }))));
  });
  await page.goto(`/music${handover([{ id: 'night', name: 'Night shift', tracks: [endfield[0]] }])}`);
  const dialog = handoverDialog(page);
  await expect(dialog).toContainText('Your Endfield playlists don’t fit beside the ones here');
  const file = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download playlists', exact: true }).click();
  const saved = JSON.parse(await (await (await file).createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString('utf8')));
  expect(saved.playlists.map((list: { name: string }) => list.name)).toEqual(['Night shift']);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('musicHandoverTaken'))).toBeNull();

  // Room made; the browser now refuses the save.
  await page.evaluate(() => localStorage.setItem('arkpedia.music-playlists.v1', '[]'));
  await arrive(page, `/music${handover([{ id: 'night', name: 'Night shift', tracks: [endfield[0]] }])}`);
  await expect(dialog).toContainText('Add 1 playlist from Arkpedia Endfield?');
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'arkpedia.music-playlists.v1') throw new DOMException('Full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('This browser could not save the playlists.');
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('musicHandoverTaken'))).toBeNull();
});
