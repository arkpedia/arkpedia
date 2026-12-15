import { test, expect } from '@playwright/test';
import { stubYouTube } from './youtube-stub';

test('Endfield is searchable within albums and artists as well as songs', async ({page}) => {
  await stubYouTube(page);
  await page.goto('/music/discover?browse=albums');
  await page.getByRole('searchbox',{name:'Filter albums'}).fill('endfield');
  const albums=page.locator('#discover-albums .music-discover-album-tile');
  await expect(albums.first()).toBeVisible();
  const expected=await page.evaluate(() => JSON.parse(document.getElementById('__NEXT_DATA__')!.textContent!).props.pageProps.albums.filter((a:any)=>a.game==='endfield').map((a:any)=>a.albumAltName));
  await expect.poll(()=>albums.locator('.music-discover-album-tile-name').allTextContents()).toEqual(expected);
  await page.goto('/music/discover?browse=artists');
  await page.getByRole('searchbox',{name:'Filter artists'}).fill('endfield');
  await expect(page.locator('#discover-artists .music-discover-artist-card').first()).toBeVisible();
  await page.getByRole('searchbox',{name:'Filter artists'}).fill('endfield zzzzz');
  await expect(page.locator('#discover-artists .music-discover-artist-card')).toHaveCount(0);
});

test('under the Arknights choice, album and artist filters find no Endfield matches until the choice lets them in', async ({page}) => {
  await stubYouTube(page);
  await page.goto('/music/discover?browse=albums&game=arknights');
  await page.getByRole('searchbox',{name:'Filter albums'}).fill('endfield');
  const albums=page.locator('#discover-albums .music-discover-album-tile');
  await expect(albums).toHaveCount(0);
  const games=page.locator('.music-discover-games');
  await games.getByRole('button',{name:'Endfield',exact:true}).click();
  await expect(albums.first()).toBeVisible();
  await page.goto('/music/discover?browse=artists&game=arknights');
  await page.getByRole('searchbox',{name:'Filter artists'}).fill('endfield');
  const artists=page.locator('#discover-artists .music-discover-artist-card');
  await expect(artists).toHaveCount(0);
  await games.getByRole('button',{name:'All',exact:true}).click();
  await expect(artists.first()).toBeVisible();
});
