import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEventAlbums } from '../../lib/events/buildEventAlbums';
import { getAllAlbums } from '../../lib/music/albumsData';
import { eventMusicKey } from '../../lib/music/pageMusic';

test('event albums include the whole OST, credited debut and free EPs, never returning limited operators', () => {
  // The earlier release has these albums but no character credits. Exercise the
  // same associations with either source revision during the data-first rollout.
  const credits: Record<string, string> = {
    '2431': 'Talulah', '1005': 'Тоска', '3870': 'Территория', '0227': 'Clementia', '7754': 'Morpheus',
  };
  const index = buildEventAlbums(getAllAlbums().map(album => !album.characters?.length && credits[album.albumId]
    ? { ...album, albumCategory: ['Operator EP'], characters: [credits[album.albumId]] } : album));
  const albums = index[eventMusicKey("[Side Story – Celebration] Vremya, v Put'!")];
  assert.deepEqual(albums.map(album => [album.id, album.operator]), [
    ['9369', undefined], ['2431', 'Talulah'], ['1005', 'Тоска'], ['3870', 'Территория'],
  ]);
  assert.equal(albums.some(album => 'songs' in album), false);
  assert.deepEqual(albums[0].trackIds?.slice(0, 3), ['msr:461108', 'msr:232216', 'msr:953933']);
  assert.deepEqual(albums[1].trackIds, ['msr:779440', 'msr:514599']);
  assert.deepEqual(albums[2].trackIds, ['msr:953934']);
  assert.deepEqual(index[eventMusicKey('[Rerun] Ideal City Rerun')], index[eventMusicKey('Ideal City: Endless Carnival')]);
  assert.ok(index[eventMusicKey('IL Siracusano')].some(album => album.operator === 'Vigil'));
  assert.ok(index[eventMusicKey('Yet Another Wave')].some(album => album.id === '0227'));
  assert.ok(index[eventMusicKey("Stars Don't Sleep")].some(album => album.id === '7754'));
  assert.equal(index[eventMusicKey('Integrated Lookback: Back to Castle')], undefined, 'shared store and same-day Global banner');
  assert.equal(index[eventMusicKey('Duel Channel: Ivy Vine')], undefined, 'reused music');
  assert.equal(index[eventMusicKey('Contingency Contract Wild Scales')].some(album => album.operator), false, 'returning banner');
  for (const list of Object.values(index)) assert.equal(new Set(list.map(album => album.id)).size, list.length);
});

test('staggered debuts and rerun-only premieres stay with the correct event', () => {
  const index = buildEventAlbums(getAllAlbums());
  const albums = (name: string) => index[name] ?? index[eventMusicKey(name)] ?? [];
  assert.deepEqual(albums('Partial Necrosis').map(a => [a.id, a.operator]), [['5112', 'Blaze']]);
  assert.ok(albums('[Rerun] Heart of Surging Flame Rerun').some(a => a.id === '7789' && a.operator === 'Thorns'));
  assert.ok(albums('[Side Story] Heart of Surging Flame').every(a => !a.operator));
  assert.ok(albums('Duel Channel: Green Grassville').every(a => !a.operator));
});
