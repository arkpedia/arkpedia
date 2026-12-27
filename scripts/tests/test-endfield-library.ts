import assert from 'node:assert/strict';
import { test } from 'node:test';
import source from '../../data/endfield-albums.json';
import records from '../../data/endfield-tier-list.json';
import { filterArt, interactiveMap, sectionKeys } from '../../endfield/lib/archive';
import { archiveData, operatorData, searchIndex, type PageRecords } from '../../endfield/lib/pageData';
import { snapshotRecords } from '../../endfield/lib/files';
import { endfieldAlbums } from '../../endfield/lib/music';
import { songsFromAlbums } from '../../lib/music/albumsData';
import { projectMusicCatalogue } from '../../lib/music/musicCatalogue';
import { discoverPageData } from '../../lib/music/albumsDataServer';
import { createSongIndex } from '../../lib/music/songSearch';

test('Archive links resolve in their own sections and preserve in-game aliases', () => {
  for (const section of sectionKeys) {
    const entries = records[section];
    assert.equal(new Set(entries.map(x => x.id)).size, entries.length);
    for (const item of entries) {
      assert.ok(filterArt(entries, item.name).some(x => x.id === item.id));
      if ('inGameName' in item && item.inGameName) {
        assert.ok(filterArt(entries, item.inGameName).some(x => x.id === item.id));
      }
    }
  }
  for (const item of records.characterStories) assert.ok(records.operators.some(op => op.id === item.operatorId));
  for (const item of records.stories) assert.ok(records.patches.some(patch => patch.id === item.version));
  assert.equal(filterArt(records.maps, 'Aburrey Quarry')[0]?.id, 'map01_lv003');
  assert.equal(filterArt(records.bosses, 'unmatched boss name').length, 0);
});

test('Operator stories use only mapped Narrative Event covers across operator, archive and search', async () => {
  const operatorId = 'chr_0028_wulfa';
  const eventId = '1-1-the-red-knight';
  const cover = '/endfield/events/the-red-knight.webp';
  const name = 'The Red Knight';
  const start = '2026-03-29T04:00:00Z';
  const event = { id: eventId, name, cover, kind: 'Narrative Event', group: 'event', start: { asia: start, americas: start }, end: null };
  const mirrored = '/content-art/endfield-' + 'a'.repeat(64) + '.webp';
  const source = (image = cover, kind = event.kind, linked = true, coverPath?: string): PageRecords => ({
    art: async () => path => path === cover || path === mirrored,
    read: async <T,>(file: string) => (file === 'endfield-patches.json'
      ? { versions: [], operatorStories: linked ? [{ operatorId, eventId }] : [] }
      : file === 'endfield-events.json'
        ? { versions: [{ version: '1.1', start, end: '2026-04-16T22:00:00Z', entries: [{ ...event, cover: image, coverPath, kind }] }] }
        : await snapshotRecords.read(file)) as T | null,
  });
  const art = { id: 'story-rossi', name, image: cover };
  assert.deepEqual((await operatorData(source(), 'rossi'))?.story, art);
  assert.equal((await operatorData(source(), 'laevatain'))?.story, null);
  const archive = (await archiveData(source(), undefined))!.sections.characterStories;
  assert.deepEqual(archive, [{ ...art, operatorId, operator: 'Rossi' }]);
  assert.deepEqual(filterArt(archive, 'Rossi'), archive);
  assert.deepEqual((await searchIndex(source())).filter(row => row.href.includes('section=characterStories')),
    [{ name, image: cover, owner: 'Rossi', type: 'Operator story art', href: '/archive?section=characterStories&item=story-rossi' }]);
  const official = 'https://web-static.hg-cdn.com/upload/image/example.png';
  const mapped = source(official, event.kind, true, mirrored);
  assert.equal((await operatorData(mapped, 'rossi'))?.story?.image, mirrored);
  assert.equal((await archiveData(mapped, undefined))?.sections.characterStories[0].image, mirrored);
  for (const missing of [source(official), source(official, event.kind, true, mirrored.replace('aaaa', 'bbbb')), source(cover, event.kind, false), source(cover, 'Challenge Event'),
    source('/endfield/events/missing.webp'), source('/endfield/character-stories/Rossi.webp'), source('https://example.org/art')]) {
    assert.equal((await operatorData(missing, 'rossi'))?.story, null);
    assert.deepEqual((await archiveData(missing, undefined))?.sections.characterStories, []);
    assert.ok(!(await searchIndex(missing)).some(row => row.href.includes('section=characterStories')));
  }
});

test('Only the interactive Maps view loads SKPORT, including when opening old location bookmarks', () => {
  assert.ok(interactiveMap({ section: 'maps' }));
  assert.ok(!interactiveMap({ section: 'maps', view: 'art' }));
  assert.ok(!interactiveMap({ section: 'maps', q: 'quarry' }));
  for (const item of records.maps) assert.ok(!interactiveMap({ section: 'maps', item: item.id }));
  for (const section of sectionKeys.filter(key => key !== 'maps')) assert.ok(!interactiveMap({ section }));
  assert.ok(!interactiveMap({}));
});

// The Endfield site keeps its album list (the home page's Music panel, the search) and hands its
// readers' lists over to www's Sound Archive (lib/music/musicHandover.ts): the songs there are
// the same videos, so a favourite saved on this site is a song www knows.
test('Music preserves the official video and playlist identifiers and album track order', () => {
  const musicCatalogue = projectMusicCatalogue(songsFromAlbums(endfieldAlbums));
  const albums = source;
  const tracks = albums.flatMap(album => album.songs);
  assert.equal(new Set(albums.map(a => a.albumId)).size, albums.length);
  assert.equal(new Set(tracks.map(song => song.videoId)).size, tracks.length);
  for (const album of albums) {
    assert.match(album.youtubePlaylistId, /^[\w-]+$/);
    for (const song of album.songs) {
      assert.match(song.videoId, /^[\w-]{11}$/);
      assert.equal(song.albumId, album.albumId);
    }
  }
  const discover = discoverPageData(endfieldAlbums);
  const ids = tracks.map(song => song.videoId);
  assert.deepEqual(musicCatalogue.songs.map(song => song.videoId), ids);
  assert.deepEqual(discover.songs.map(song => song.videoId), ids);
  assert.equal(discover.albums.length, albums.length);
  assert.ok(musicCatalogue.songs.every(song => song.game === 'endfield' && !song.cid && song.cover?.startsWith('/album-covers/')));
  assert.ok(discover.albums.every(album => album.game === 'endfield'));
  assert.equal(discover.pendingSongs.length, 0);
  assert.equal(discover.characters.length, 0);
  const index = createSongIndex(musicCatalogue.songs, song => song);
  assert.equal(index.search('nightmare without veil')[0]?.videoId, 'xSECHMvp-ec');
  assert.ok(index.search('marti noguer').some(song => song.artist?.includes('MARTÍ NOGUER')));
  assert.equal(index.search('unmatched soundtrack title').length, 0);
});
