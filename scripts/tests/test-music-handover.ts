import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  collectEndfieldLists, decodeHandover, endfieldHandover, encodeHandover, HANDOVER_FRAGMENT, HANDOVER_MAX_ENCODED, handoverHash, handoverPath,
  handoverTaken, handoverUrl, hasLists, keepCatalogueSongs, MUSIC_HANDOVER_TAKEN_KEY, readHandoverFragment, recordHandoverTaken,
} from '../../lib/music/musicHandover';
import { FAVORITES_PLAYLIST_ID, formatPlaylistFile, planPlaylistImport, readPlaylists, writePlaylists, type MusicPlaylist } from '../../lib/music/musicPlaylists';
import { collectCloudData, restoreCloudData, validateCloudData } from '../../lib/cloud-account/data';
import { applyBackup, parseBackup, formatBackup } from '../../lib/account/backup';

/*
 * The Endfield site's lists carried to the one Sound Archive on www (lib/music/musicHandover.ts):
 * gathered from both of that site's libraries, carried in the address's fragment, read back as
 * the playlist import reads a file, and merged as it merges one.
 */

function memory(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, String(value)),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
}

const ENDFIELD_STORE = {
  // Its own player's library (2026-12-14 to 2026-12-15).
  'endfield:musicFavorites': JSON.stringify(['efsong00001', 'efsong00002']),
  'endfield:arkpedia.music-playlists.v1': JSON.stringify([
    { id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: ['efsong00001', 'efsong00002'] },
    { id: 'night', name: '夜の作業用', tracks: ['efsong00003', 'efsong00001'] },
  ]),
  // The shared player's, written before Endfield had its own keys.
  musicFavorites: JSON.stringify(['efsong00002', 'efsong00004']),
  'arkpedia.music-playlists.v1': JSON.stringify([
    { id: 'night', name: '夜の作業用', tracks: ['efsong00003', 'efsong00001'] },
    { id: 'road', name: 'Road trip', tracks: ['efsong00004'] },
  ]),
  // Not lists: never carried.
  'endfield:musicVolume': '30', 'endfield:arkpediaMusicResume': '{}', arkpediaMusicNoAutoplay: '["efsong00001"]',
};

test('the Endfield site\'s lists: both libraries, Favourites joined, the same playlist once, in a stable order', () => {
  const lists = collectEndfieldLists(memory(ENDFIELD_STORE));
  assert.deepEqual(lists, [
    { id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: ['efsong00001', 'efsong00002', 'efsong00004'] },
    { id: 'night', name: '夜の作業用', tracks: ['efsong00003', 'efsong00001'] },
    { id: 'road', name: 'Road trip', tracks: ['efsong00004'] },
  ]);
  // The same storage gives the same payload every visit, so www knows it again.
  assert.equal(encodeHandover(collectEndfieldLists(memory(ENDFIELD_STORE))), encodeHandover(lists));
  // Nothing is written or removed there.
  const store = memory(ENDFIELD_STORE);
  collectEndfieldLists(store);
  assert.deepEqual(Object.fromEntries(store.map), ENDFIELD_STORE);
  // Unreadable stores read as nothing; an empty site has nothing to send.
  assert.deepEqual(collectEndfieldLists(memory({ 'endfield:arkpedia.music-playlists.v1': '{nope', musicFavorites: '7' })),
    [{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [] }]);
  assert.equal(hasLists(collectEndfieldLists(memory())), false);
  assert.equal(hasLists([{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: ['efsong00001'] }]), true);
  assert.equal(hasLists([{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [] }, { id: 'empty', name: 'Empty', tracks: [] }]), true,
    'a playlist the reader made is theirs even with no songs');
  const throwing = { getItem: () => { throw new Error('SecurityError'); } };
  assert.deepEqual(collectEndfieldLists(throwing), [{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [] }]);
});

test('the payload round-trips in the address, names in any script included, and anything else reads as nothing', () => {
  const lists = collectEndfieldLists(memory(ENDFIELD_STORE));
  const encoded = encodeHandover(lists);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/, 'base64url: safe in a fragment as it is');
  assert.deepEqual(decodeHandover(encoded), lists);
  assert.deepEqual(decodeHandover(encodeHandover([{ id: 'k', name: '플레이리스트 🎧', tracks: ['efsong00001'] }]))?.[0].name, '플레이리스트 🎧');
  for (const junk of ['', '!!!!', 'e30', Buffer.from('{"kind":"other","version":1,"playlists":[]}').toString('base64url'),
    Buffer.from(JSON.stringify({ kind: 'arkpedia-music-playlists', version: 1, playlists: [{ id: 'x', name: 'X', tracks: ['<script>'] }] })).toString('base64url'),
    Buffer.from([0xff, 0xfe, 0x00]).toString('base64url'), 'A'.repeat(HANDOVER_MAX_ENCODED + 1)]) {
    assert.equal(decodeHandover(junk), null, junk.slice(0, 40));
  }
  assert.equal(readHandoverFragment(`#${HANDOVER_FRAGMENT}=${encoded}`), encoded);
  assert.equal(readHandoverFragment('#from-endfield'), null);
  assert.equal(readHandoverFragment('#music-lyrics'), null);
  assert.equal(readHandoverFragment(''), null);
});

test('every Endfield music address continues at the same place on www, with the Endfield choice', () => {
  assert.equal(handoverPath('/music', ''), '/music?game=endfield');
  assert.equal(handoverPath('/music/', '?view=tracks&q=yi'), '/music?view=library&q=yi&game=endfield');
  assert.equal(handoverPath('/music', '?view=player'), '/music?view=player&game=endfield');
  assert.equal(handoverPath('/music', '?album=endfield-yi'), '/music/discover?facet=album%3Aendfield-yi&game=endfield');
  assert.equal(handoverPath('/music', '?view=albums&q=zeroth'), '/music/discover?q=zeroth&game=endfield');
  assert.equal(handoverPath('/music/discover', '?facet=album%3Aendfield-yi&q=x&from=player'), '/music/discover?q=x&facet=album%3Aendfield-yi&game=endfield');
  assert.equal(handoverPath('/music/discover/', '?facet=artist%3AHybrid'), '/music/discover?facet=artist%3AHybrid&game=endfield');
});

test('the Endfield page sends the lists in the fragment, nothing when there are none, and a file when they are too large', () => {
  const base = 'https://www.arkpedia.net/';
  const lists = collectEndfieldLists(memory(ENDFIELD_STORE));
  const sent = handoverUrl(base, '/music', '?album=endfield-yi', lists);
  assert.equal(sent.kind, 'redirect');
  const url = new URL(sent.url);
  assert.equal(url.origin + url.pathname + url.search, 'https://www.arkpedia.net/music/discover?facet=album%3Aendfield-yi&game=endfield');
  assert.deepEqual(decodeHandover(readHandoverFragment(url.hash)!), lists);
  assert.deepEqual(handoverUrl(base, '/music', '', collectEndfieldLists(memory())), { kind: 'redirect', url: 'https://www.arkpedia.net/music?game=endfield' });
  // A local www (NEXT_PUBLIC_EDITION_URL_ARKNIGHTS) is followed as it is.
  assert.match(handoverUrl('http://127.0.0.1:3241/', '/music', '', lists).url, /^http:\/\/127\.0\.0\.1:3241\/music\?game=endfield#music-handover=/);
  const huge: MusicPlaylist[] = [{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: [] },
    ...Array.from({ length: 10 }, (_, i) => ({ id: `big${i}`, name: `Big ${i}`, tracks: Array.from({ length: 2500 }, (_, j) => `msr:${i * 10000 + j}`) }))];
  const large = handoverUrl(base, '/music', '', huge);
  assert.equal(large.kind, 'tooLarge');
  assert.equal(large.url, 'https://www.arkpedia.net/music?game=endfield');
  assert.ok(large.kind === 'tooLarge' && large.files.length === 1 && large.files[0] === huge);
});

// Two libraries that fit apart but not together (over 200 playlists) once threw out of the
// collection, and the page sent the reader on with no lists and no word.
test('libraries over the playlist limits together are offered as one file each, not dropped', () => {
  const base = 'https://www.arkpedia.net';
  const many = (tag: string) => JSON.stringify(Array.from({ length: 120 }, (_, i) => ({ id: `${tag}${i}`, name: `${tag} ${i}`, tracks: [`msr:${tag === 'own' ? 1000 + i : 2000 + i}`] })));
  const store = memory({ 'endfield:arkpedia.music-playlists.v1': many('own'), 'arkpedia.music-playlists.v1': many('shared') });
  assert.throws(() => collectEndfieldLists(store));
  const sent = endfieldHandover(base, '/music/discover', '?q=veil', store);
  assert.equal(sent.kind, 'tooLarge');
  assert.ok(sent.kind === 'tooLarge');
  assert.equal(sent.url, 'https://www.arkpedia.net/music/discover?q=veil&game=endfield');
  assert.deepEqual(sent.files.map(file => file.length), [121, 121], 'each library with its Favourites');
  for (const file of sent.files) assert.doesNotThrow(() => formatPlaylistFile(file));
  // Lists that fit are sent in the address as before; refused storage carries nothing.
  assert.equal(endfieldHandover(base, '/music', '', memory(ENDFIELD_STORE)).kind, 'redirect');
  assert.deepEqual(endfieldHandover(base, '/music', '', null), { kind: 'redirect', url: 'https://www.arkpedia.net/music?game=endfield' });
});

test('www remembers a payload it took, by its hash, and keeps the last twenty', () => {
  const encoded = encodeHandover(collectEndfieldLists(memory(ENDFIELD_STORE)));
  assert.equal(handoverHash(encoded), handoverHash(encoded));
  assert.notEqual(handoverHash(encoded), handoverHash(encoded.slice(0, -1)));
  assert.match(handoverHash(encoded), /^[0-9a-f]{16}$/);
  const www = memory();
  assert.equal(handoverTaken(www, handoverHash(encoded)), false);
  recordHandoverTaken(www, handoverHash(encoded));
  assert.equal(handoverTaken(www, handoverHash(encoded)), true);
  for (let i = 0; i < 25; i++) recordHandoverTaken(www, `h${i}`);
  assert.equal(JSON.parse(www.getItem(MUSIC_HANDOVER_TAKEN_KEY)!).length, 20);
  assert.equal(handoverTaken(memory({ [MUSIC_HANDOVER_TAKEN_KEY]: '{bad' }), 'x'), false);
});

test('merging into www: only catalogue songs, nothing doubled, and a second time adds nothing', () => {
  const catalogue = new Set(['efsong00001', 'efsong00002', 'efsong00003', 'arksong0001']);
  const incoming = keepCatalogueSongs(collectEndfieldLists(memory(ENDFIELD_STORE)), catalogue);
  assert.deepEqual(incoming, [
    { id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: ['efsong00001', 'efsong00002'] },
    { id: 'night', name: '夜の作業用', tracks: ['efsong00003', 'efsong00001'] },
  ], 'efsong00004 is not in the catalogue, and Road trip had nothing else');
  assert.deepEqual(keepCatalogueSongs([{ id: 'empty', name: 'Empty', tracks: [] }], catalogue), [{ id: 'empty', name: 'Empty', tracks: [] }]);

  const www = memory({ musicFavorites: JSON.stringify(['arksong0001', 'efsong00002']),
    'arkpedia.music-playlists.v1': JSON.stringify([{ id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: ['arksong0001', 'efsong00002'] },
      { id: 'night', name: 'Mine', tracks: ['arksong0001'] }]) });
  let ids = 0;
  const plan = planPlaylistImport(readPlaylists(www), incoming, undefined, () => `new-${++ids}`);
  assert.equal(plan.newPlaylists, 1);
  assert.equal(plan.newFavourites, 1, 'efsong00002 was already a favourite');
  writePlaylists(www, plan.playlists);
  assert.deepEqual(JSON.parse(www.getItem('musicFavorites')!), ['arksong0001', 'efsong00002', 'efsong00001']);
  assert.deepEqual(readPlaylists(www).map(list => [list.id, list.name, list.tracks]), [
    [FAVORITES_PLAYLIST_ID, 'Favourites', ['arksong0001', 'efsong00002', 'efsong00001']],
    ['night', 'Mine', ['arksong0001']],
    ['new-1', '夜の作業用', ['efsong00003', 'efsong00001']],
  ], 'the reader\'s own list keeps its id; the carried one takes a new one');
  const again = planPlaylistImport(readPlaylists(www), incoming, undefined, () => `new-${++ids}`);
  assert.equal(again.newPlaylists, 0);
  assert.equal(again.newFavourites, 0);
});

test('the playlist dialog\'s import counts the same way, a backup\'s separate hearts included', () => {
  const latest = readPlaylists(memory({ musicFavorites: '["aaaaaaaaaaa"]' }));
  const plan = planPlaylistImport(latest, [{ id: 'p', name: 'P', tracks: ['bbbbbbbbbbb'] }], ['ccccccccccc', 'aaaaaaaaaaa'], () => 'x');
  assert.equal(plan.newPlaylists, 1);
  assert.equal(plan.newFavourites, 1);
  assert.equal(plan.added, 1);
  assert.deepEqual(plan.playlists[0].tracks, ['aaaaaaaaaaa', 'ccccccccccc']);
});

test('the game choice rides the cloud save as the bare string the player stores', () => {
  for (const value of ['all', 'arknights', 'endfield']) {
    const local = memory({ musicGames: value, musicIncludeEndfield: 'false' });
    const data = collectCloudData(local, false);
    assert.equal(data.musicGames, value);
    const restored = memory({ musicGames: 'arknights' });
    restoreCloudData(data, false, restored as unknown as Storage);
    assert.equal(restored.getItem('musicGames'), value, 'written back unquoted');
  }
  assert.throws(() => validateCloudData({ musicGames: 'both' }, false));
  assert.throws(() => validateCloudData({ musicGames: true }, false));
  // A snapshot from before the choice still validates.
  assert.doesNotThrow(() => validateCloudData({ musicIncludeEndfield: true }, false));
});

// A taken payload stands for the lists it added only while they are there. A reader who pressed
// Add and then restored an older cloud copy (or a backup) lost those lists; the hand-over once
// still took the payload as taken, and never offered them again.
test('a cloud restore or a backup that replaces the music lists forgets the taken hand-overs, so the offer comes back', () => {
  const lists: MusicPlaylist[] = [
    { id: FAVORITES_PLAYLIST_ID, name: 'Favourites', tracks: ['efsong00001'] },
    { id: 'night', name: 'Night', tracks: ['efsong00003'] },
  ];
  const encoded = encodeHandover(lists);
  const hash = handoverHash(encoded);
  const add = (store: ReturnType<typeof memory>) => {
    writePlaylists(store, planPlaylistImport(readPlaylists(store), decodeHandover(encoded)!, undefined, () => 'new').playlists);
    recordHandoverTaken(store, hash);
  };
  const offer = (store: ReturnType<typeof memory>) => handoverTaken(store, hash) ? null : planPlaylistImport(readPlaylists(store), decodeHandover(encoded)!, undefined, () => 'x');

  // The cloud copy from before Add: no lists. Restoring it removes them, and the offer is back.
  const www = memory({ musicVolume: '40' });
  const before = collectCloudData(www, false);
  add(www);
  assert.equal(offer(www), null, 'taken: nothing asked');
  restoreCloudData(before, false, www as unknown as Storage);
  assert.equal(www.getItem(MUSIC_HANDOVER_TAKEN_KEY), null);
  const again = offer(www)!;
  assert.deepEqual([again.newPlaylists, again.newFavourites], [1, 1]);

  // A backup that carries music lists replaces them too.
  const other = memory();
  add(other);
  const backup = parseBackup(formatBackup(memory({ musicFavorites: '["arksong0001"]' })));
  assert.ok(backup && backup !== 'invalid');
  applyBackup(backup, other, null);
  assert.equal(other.getItem(MUSIC_HANDOVER_TAKEN_KEY), null);
  assert.equal(offer(other)!.newFavourites, 1);

  // One that carries no music store leaves the lists, and the taken payload, as they are.
  const kept = memory();
  add(kept);
  const noMusic = parseBackup(formatBackup(memory({ 'arkpedia-skin-plan': '[]' })));
  assert.ok(noMusic && noMusic !== 'invalid');
  applyBackup({ ...noMusic, stores: noMusic.stores.filter(store => !['musicFavorites', 'arkpedia.music-playlists.v1'].includes(store.key)) }, kept, null);
  assert.notEqual(kept.getItem(MUSIC_HANDOVER_TAKEN_KEY), null);
  assert.equal(offer(kept), null);
});
