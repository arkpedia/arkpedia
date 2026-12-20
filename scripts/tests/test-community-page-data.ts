import assert from 'node:assert/strict';
import test from 'node:test';
import type { StatisticsOperator } from '@/components/community/statisticsModel';
import type { Props as DiscoverProps } from '@/components/music/MusicDiscover';
import { encodeStatisticsProps, restoreStatisticsProps } from '@/lib/community/statisticsPageData';
import { restorePageProps } from '@/lib/content/pageRows';
import { encodeDiscoverProps, restoreDiscoverProps } from '@/lib/music/discoverPageData';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { encodeStoryProps, restoreStoryProps, type StoryPageProps } from '@/lib/story/storyPageData';
import { artPath, catalogueItems, type TierCatalogue } from '@/lib/tier-list/catalogue';
import { defaultChart, placeInCell } from '@/lib/tier-list/chart';
import { decodeChart, encodeChart } from '@/lib/tier-list/chartShare';
import { encodeMakerProps, restoreMakerProps } from '@/lib/tier-list/makerPageData';
import { chartQuizPool, quizPool } from '@/lib/tier-list/quiz';
import { decodeTierList, encodeTierList } from '@/lib/tier-list/share';
import { defaultTierList, placeItems } from '@/lib/tier-list/state';

function roundTrip<P extends object, W extends object>(
  props: P, encode: (props: P) => object, restore: (props: W) => P,
) {
  const source = JSON.stringify(props);
  const payload = JSON.stringify(encode(props));
  const wire = JSON.parse(payload);
  const read = () => restorePageProps({ restorePageProps: restore }, wire);
  const page = read();
  assert.equal(JSON.stringify(page), source);
  assert.equal(JSON.stringify(read()), source);
  assert.equal(JSON.stringify(wire), payload, 'restoring a cached response must leave it intact');
  assert.equal(JSON.stringify(props), source, 'encoding must not alter the source');
  assert.equal(restorePageProps({ restorePageProps: restore }, props), props);
  return { page, wire };
}

test('illustrations keep raw names while roster icons use escaped filenames and pending placeholders', () => {
  const op = { name: 'Étoile #2 & 10% (雪)', rarity: 5 };
  assert.equal(artPath(op.name, op.rarity, 'Test + 2%'), '/five-star-skins/Étoile #2 & 10% (雪) - Test + 2%.webp');
  assert.equal(getOperatorIconPath(op), '/five-star-icons/%C3%89toile%20%232%20%26%2010%25%20(%E9%9B%AA)%20-%20Base.webp');
  assert.equal(getOperatorIconPath({ name: ' A:/B? ', rarity: 1 }), '/one-star-icons/AB%20-%20Base.webp');
  assert.equal(getOperatorIconPath({ ...op, portraitPending: true }), '/essential-icons/Arkpedia.webp');
});

test('both makers resolve mixed quiz links with exact custom icons, slugs and Endfield items', async () => {
  const catalogue: TierCatalogue = {
    operators: Array.from({ length: 20 }, (_, i) => ({
      id: 'char_' + i, name: 'A ' + i, rarity: 6, art: [], skins: [], skills: [], baseSkills: [],
      icon: !i ? null : i === 1 ? '/custom.webp' : '/six-star-icons/A%20' + i + '%20-%20Base.webp',
    })),
    enemies: [['red_01', ' Red / 01!'], ['red_01_2', 'Red 01'], ['snow', '雪', '/ice.webp'], ['slug', 'Slug', '/odd.webp']],
    efOperators: [['alpha', 'Alpha', 6]], efPreviews: true,
  };
  const { page, wire } = roundTrip({ catalogue }, encodeMakerProps, restoreMakerProps);
  assert.deepEqual(wire.catalogue.enemies, [' Red / 01!', ...catalogue.enemies!.slice(1)]);
  const items = catalogueItems(page.catalogue);
  assert.deepEqual(items, catalogueItems(catalogue));
  const mixed = items.filter(item => ['icons', 'enemies', 'efOperators'].includes(item.kind) && item.name !== 'A 10');
  const ids = mixed.map(item => item.id);
  const tier = defaultTierList();
  const list = await decodeTierList(await encodeTierList(placeItems(tier, ids, tier.rows[0].id), 'quiz'));
  const chart = await decodeChart(await encodeChart(placeInCell(defaultChart(), ids, 2), 'quiz'));
  assert.deepEqual(quizPool(items, list!.state, list!.solution!), mixed);
  assert.deepEqual(chartQuizPool(items, chart!.state, chart!.solution!), mixed);
  roundTrip({ catalogue: { operators: catalogue.operators } }, encodeMakerProps, restoreMakerProps);
  catalogue.operators[0].icon = '';
  const legacy = { catalogue };
  assert.equal(encodeMakerProps(legacy), legacy);
});

test('Statistics restores skill order, keeping missing art, mixed paths and literal separators', () => {
  const operators: StatisticsOperator[] = Array.from({ length: 20 }, (_, i) => ({
    name: 'A', rarity: 5, className: 'Guard', charIds: [String(i)], skills: 3,
    icon: '/five-star-icons/A%20-%20Base.webp', art: '/five-star-skins/A - Elite 2.webp',
    skillIcons: ['/skill-icons/A%20-%20Skill.webp', '/skill-icons/A%20-%20%E9%9B%AA.webp', '/skill-icons/A%20-%20Skill%7C3.webp'],
  }));
  operators[0].icon = '/custom.webp';
  operators[1].art = null;
  delete operators[2].art;
  delete operators[3].skillIcons;
  operators[4].skillIcons = ['*literal', null, '/skill-icons/custom.webp?v=2'];
  operators[5].skillIcons = ['/skill-icons/A%20-%20left|right.webp'];
  operators[6].skillIcons = [];
  const props = { operators };
  const { wire } = roundTrip(props, encodeStatisticsProps, restoreStatisticsProps);
  assert.ok(JSON.stringify(wire).includes('Skill|%E9%9B%AA|Skill%7C3'));
  operators[1].icon = '';
  assert.equal(encodeStatisticsProps(props), props);
});

test('Story preserves orphan chapters, order, section gaps and historical reader links', () => {
  const bounds = { x: 0, y: 0, width: 100, height: 100 };
  const props: StoryPageProps = {
    map: { source: '', title: 'Map', reader: '', bounds, elements: Array.from({ length: 15 }, (_, i) =>
      ({ ...bounds, type: 'picture', id: String(i), image: null })) },
    library: Array.from({ length: 15 }, (_, i) => ({ id: 'id' + i, category: 'side', title: 'Title', url: 'https://example.org/' + i })),
    chapters: {
      id3: [[0, '', '', '']], orphan: [[0, '', 'Orphan', '']], ['__proto__']: [],
      id1: [[0, '1', 'Start', 'before'], [1, '1', 'Start', 'after'], [2, '2', 'Gap', 'before'], [4, '2', 'Gap', 'after']],
    },
    chaptersComplete: false,
  };
  const { wire } = roundTrip(props, encodeStoryProps, restoreStoryProps);
  assert.deepEqual(wire.__chapterIds, [3, 'orphan', '__proto__', 1]);
  assert.equal(wire.chapters[3][1], 0);
  assert.ok(Array.isArray(wire.chapters[3][3]));
  roundTrip({ map: props.map, library: props.library }, encodeStoryProps, restoreStoryProps);
});

test('Discover keeps custom album labels and covers, original titles, songs from both games and pending tracks', () => {
  const song = { title: '雪', altTitle: '雪', albumId: 'id', albumName: 'Snow', coverPath: '/cover.webp', characters: [], origin: [], artist: null };
  const props: DiscoverProps = {
    albums: [{ albumId: 'id', albumName: '雪', albumAltName: 'Snow', coverPath: '/cover.webp', releaseDate: '', songCount: 1 }],
    songs: Array.from({ length: 20 }, (_, i) => ({ ...song, videoId: String(i) })),
    characters: [], origins: [], artists: [], recentAlbums: [], lyricIds: ['2'], pendingSongs: [{ ...song, songId: 'pending' }],
  };
  props.songs[0].game = 'endfield';
  props.songs[1].albumName = 'Alternate';
  props.songs[2].coverPath = null;
  props.songs[3].albumId = 'absent';
  props.songs[4].altTitle = null;
  const { wire } = roundTrip(props, encodeDiscoverProps, restoreDiscoverProps);
  assert.ok(wire.__discoverAlbums);
  props.songs[0].altTitle = '';
  assert.ok(!roundTrip(props, encodeDiscoverProps, restoreDiscoverProps).wire.__discoverAlbums);
});
