import assert from 'node:assert/strict';
import test from 'node:test';
import type { Props as Discover } from '../../components/music/MusicDiscover';
import { packAccountPage, restoreAccountPage } from '../../lib/account/accountPageData';
import { readAccountImport, type AccountTables } from '../../lib/account/accountPageTables';
import { friendOperators, type FriendSkin } from '../../lib/account/friendCatalogue';
import { packPageProps, restorePageProps } from '../../lib/content/pageRows';
import { checkMaterialCatalogue, depotNames } from '../../lib/farming/materialCatalogue.mjs';
import { discoverShown } from '../../lib/music/discoverFilter';
import { encodeDiscoverProps, restoreDiscoverProps } from '../../lib/music/discoverPageData';
import { DEFAULT_SONG_FILTER } from '../../lib/music/songFilter';
import { checkImportAliases, type ImportAliases } from '../../lib/planner/foreignImport';
import { checkGameAccountMap, readGameAccount, type GameAccountMap } from '../../lib/planner/gameAccount';

const release = { release: 'from-page', baseUrl: 'https://assets.example/', assets: { skins: 'asset-revision' } };

function frozen<T>(input: T): T {
  if (input && typeof input === 'object') {
    for (const value of Object.values(input)) frozen(value);
    Object.freeze(input);
  }
  return input;
}

function roundTrip<P extends object, W extends object>(input: P, encode: (props: P) => object, restore: (props: W) => object) {
  const source = JSON.stringify(input);
  const payload = JSON.stringify(encode(frozen(input)));
  const wire = frozen(JSON.parse(payload));
  const read = () => restorePageProps({ restorePageProps: restore }, wire);
  const result = read();
  assert.equal(JSON.stringify(result), source, 'include all fields and preserve their order');
  assert.equal(JSON.stringify(read()), source, 'reusing cached navigation data is safe');
  assert.equal(JSON.stringify(wire), payload);
  assert.equal(JSON.stringify(input), source);
  assert.deepEqual(wire.__contentRelease, release);
  return { wire, result: result as P };
}

function account(profile = false) {
  const map: GameAccountMap = {
    version: 1,
    chars: {
      char_001_alpha: { name: 'Alpha', rarity: 6, modules: { uniequip_002_alpha: 0 }, global: true, nation: 'Nation' },
      char_002_beta: { name: 'Beta', rarity: 5, modules: { uniequip_002_beta: 1, uniequip_003_beta: 0 }, global: true, formOf: 'char_001_alpha' },
      char_003_other: { name: 'Other | Form', rarity: 2, modules: {} },
    },
    nameCards: { first: 'Card' },
    nameCardStyles: { first: { theme: '1', themeText: '2', panel: '3', panelText: '4', panelIcon: '5' } },
    medals: { medal_activity_test_01: 'A | B', medal_activity_test_02: 'B', medal_tower_test_01: 'C' },
    nations: ['Nation'],
    moduleTypes: { uniequip_002_alpha: 'a-x', uniequip_002_beta: 'b-y', uniequip_002_extra: 'b-d', uniequip_003_beta: 'b-x' },
    skillIcons: { skchr_alpha_1: 'icon', skchr_alpha_2: 'icon[2]' },
    ...(profile ? {} : { pools: { POOL_EN_1_1: 'Pool #001 (EN)', POOL_EN_1_2: 'Pool #2 (EN)', POOL_EN_2: '~1|2' } }),
  };
  const tables: AccountTables = { 'game-account-map': map, 'sponsor-campaigns': { now: 3 } };
  if (!profile) {
    tables['material-catalogue'] = {
      version: 1, order: ['EXP', 'LMD', 'A | B'], groups: [{ tag: 'Depot', names: ['A | B', 'LMD'] }],
      items: { 'A | B': { itemId: 'stone', tier: 2, client: 'CN' }, LMD: { itemId: '4001', tier: 1, client: 'EN' } },
    };
    tables['import-aliases'] = { byItemId: { 4001: 'LMD', stone: 'A | B' }, byArkgraph: { ST: 'A | B', currency: 'LMD' } };
  }
  const skins: FriendSkin[] = Array.from({ length: 18 }, (_, n) => ({
    id: 'char_001_alpha@winter#' + n, name: 'Outfit ' + n, model: 'Alpha', series: 'Snow',
    image: '/six-star-skins/Alpha - Outfit ' + n + '.webp', dynamic: null, alternate: null,
  }));
  skins[0].dynamic = 'https://media.example/models/char_001_alpha_winter_0/hash/model.json';
  skins[0].alternate = 'https://media.example/models/char_001_alpha_winter_0_sp_dyn/other/model.json';
  skins[1].dynamic = '/custom/model.json?a=1';
  skins[1].alternate = '/other';
  skins[2].image = null;
  skins[3].image = '/custom.webp';
  skins[4].model = 'Different name';
  skins[5].id = 'unindexed';
  return { operators: friendOperators(map, []), skins, __contentTables: tables, __contentRelease: release };
}

test('Account, profiles and the raw Import reader preserve models, modules, aliases and release identity', () => {
  for (const profile of [true, false]) {
    const source = account(profile);
    const { wire } = roundTrip(source, packAccountPage, restoreAccountPage<FriendSkin>);
    assert.equal(wire.__accountCatalogue, 1);
    assert.equal(wire.__contentTables.__accountTables, 1);
    const imported = readAccountImport(wire);
    if (profile) {
      assert.equal(imported, null, 'a public profile does not supply local import data');
      continue;
    }
    assert.ok(imported);
    assert.equal(imported.release, wire.__contentRelease);
    assert.deepEqual(imported.tables, source.__contentTables);
    assert.equal(readAccountImport(source)?.tables, source.__contentTables, 'legacy tables remain readable');
    const user = { status: { gold: 77 }, inventory: { stone: 3 }, troop: { chars: {
      1: { charId: 'char_002_beta', currentEquip: 'uniequip_002_beta', equip: { uniequip_002_beta: { level: 2 } } },
      2: { charId: 'char_unmapped' },
    } } };
    const catalogue = checkMaterialCatalogue(imported.tables['material-catalogue']);
    const aliases = checkImportAliases(imported.tables['import-aliases'] as ImportAliases, catalogue);
    const game = readGameAccount(user, checkGameAccountMap(imported.tables['game-account-map']), aliases, depotNames(catalogue));
    assert.deepEqual(game.depot, { LMD: 77, 'A | B': 3 });
    assert.deepEqual(game.unknown, ['char_unmapped']);
    assert.equal(game.roster.Beta.equippedModule, 1);
    assert.equal(readAccountImport({ __contentTables: { ...wire.__contentTables, __accountTables: 999 } }), null);
    assert.equal(readAccountImport({ __contentTables: { ...wire.__contentTables, 'import-aliases': null } }), null);
  }
});

test('unrepresentable game IDs, future character fields and unexpected row shapes keep the old account transport', () => {
  for (const change of [
    ({ __contentTables: t }: ReturnType<typeof account>) => { t['game-account-map'].medals!['medal_test_a|b'] = 'label'; },
    ({ __contentTables: t }: ReturnType<typeof account>) => { Object.assign(t['game-account-map'].chars.char_001_alpha, { future: true }); },
    ({ skins }: ReturnType<typeof account>) => { Object.assign(skins[0], { future: 'new' }); },
  ]) {
    const source = account();
    change(source);
    const { wire } = roundTrip(source, packAccountPage, restoreAccountPage<FriendSkin>);
    assert.deepEqual(wire.__rowFields, ['skins']);
    assert.ok(!wire.__accountCatalogue);
    assert.deepEqual(readAccountImport(wire)?.tables, source.__contentTables);
  }
});

function discover(): Discover & { __contentRelease: typeof release } {
  const original = { albumId: 'a', albumName: '雪', albumAltName: 'Snow', coverPath: '/album-covers/雪_cover.webp', releaseDate: '' };
  const other = { albumId: 'ef', albumName: 'Sun', albumAltName: 'Sun', game: 'endfield' as const, coverPath: '/album-covers/ef_cover.webp', releaseDate: '' };
  const track = { title: 'Title', altTitle: 'Title', albumId: 'a', albumName: 'Snow', coverPath: original.coverPath,
    characters: ['Alpha', 'Unknown'], origin: ['Story'], artist: 'Known', linkedArtists: ['Guest', 'Known'] };
  const songs: Discover['songs'] = Array.from({ length: 24 }, (_, i) => i % 2
    ? { videoId: String(i), ...track }
    : { videoId: String(i), ...track, game: 'endfield', albumId: 'ef', albumName: 'Sun', coverPath: other.coverPath, altTitle: null, characters: [], origin: [] });
  songs[0].videoId = songs[1].videoId;
  songs[2].albumName = 'Alternate';
  songs[3].coverPath = null;
  songs[4].albumId = 'unknown';
  songs[5].artist = 'Custom';
  delete songs[6].linkedArtists;
  Object.assign(songs[7], { future: 1 });
  return {
    albums: [{ ...original, songCount: 13 }, { ...other, songCount: 12 }],
    songs, pendingSongs: [{ songId: '123', ...track }, { songId: '456', ...track, coverPath: '/custom.webp', artist: null }],
    recentAlbums: [{ ...original, playable: true }, { ...other, playable: false }, { ...original, coverPath: null, playable: false }],
    characters: [
      { name: 'Alpha', count: 4, artPath: '/six-star-icons/Alpha%20-%20Base.webp', mostRecentDate: '' },
      { name: 'Beta', count: 1, artPath: '/other-star-icons/Beta.webp', mostRecentDate: '' },
    ],
    origins: [], artists: [{ name: 'Known', count: 3 }], lyricIds: ['1', '3', 'msr:123', 'not-indexed'],
    __contentRelease: release,
  };
}

test('Discover preserves interleaved editions, duplicate videos, pending songs, artwork exceptions and unindexed lyrics', () => {
  const input = discover();
  const { wire, result } = roundTrip(input, encodeDiscoverProps, restoreDiscoverProps);
  assert.equal(wire.__discoverAlbums, 2);
  assert.deepEqual(wire.lyricIds, [1, 3, 'msr:123', 'not-indexed']);
  for (const games of ['all', 'arknights', 'endfield'] as const) {
    const filter = { ...DEFAULT_SONG_FILTER, games };
    assert.deepEqual(discoverShown(result, filter), discoverShown(input, filter));
  }
});

test('Discover accepts earlier album references and keeps ambiguous empty alt titles literal', () => {
  const input = discover();
  const song = input.songs[1];
  const legacy = { ...input, songs: [{ ...song, albumName: '', coverPath: null, altTitle: '' }], __discoverAlbums: true as const };
  const earlier = restorePageProps({ restorePageProps: restoreDiscoverProps }, frozen(packPageProps(legacy, ['songs'])));
  assert.deepEqual(earlier.songs, [song]);
  const ambiguous = discover();
  ambiguous.pendingSongs[0].altTitle = '';
  const { wire } = roundTrip(ambiguous, encodeDiscoverProps, restoreDiscoverProps);
  assert.ok(!wire.__discoverAlbums);
});
