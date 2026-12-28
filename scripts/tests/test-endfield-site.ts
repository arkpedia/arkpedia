import assert from 'node:assert/strict';
import { test } from 'node:test';
import data from '../../data/endfield-tier-list.json';
import { selectedTool } from '../../endfield/lib/skport';
import { operatorsOf } from '../../endfield/lib/catalogue';
import { readRecord, snapshotRecords } from '../../endfield/lib/files';
import { defaults, matchedSkill, operatorPath, roster, stats, statNames, summary } from '../../endfield/lib/operators';
import { operatorPageRecord, voiceCatalogue, type OperatorRecord } from '../../endfield/lib/records';
import { homeVersions } from '../../endfield/lib/preview';
import type { OfficialBroadcast } from '../../lib/home/officialBroadcasts';
import { versionPath, versionSlug, versionUpdate, type Patch, type VersionVideo } from '../../endfield/lib/versions';
import { homeData, operatorData, operatorSlugs, searchIndex, versionData, versionSlugs } from '../../endfield/lib/pageData';
import type { NewsPost } from '../../endfield/lib/news';
import type { Reference } from '../../endfield/lib/reference';

const operators = operatorsOf(data);
const reference = readRecord<Reference>('endfield-reference.json');
const readOperatorRecord = (id: string) => readRecord<OperatorRecord>(`endfield-operators/${id}.json`);
const cards = operators.map(op => summary(op, reference?.operators[op.id]));

test('Endfield routes are unique, including both Endministrators, and retain the source identity', () => {
  const paths = operators.map(op => operatorPath(op.name));
  const listed = data.operators.filter(record => record.details != null);
  assert.equal(new Set(paths).size, listed.length);
  for (const [i, record] of listed.entries()) {
    assert.match(paths[i], /^\/operators\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(operators[i].id, record.id);
    assert.equal(decodeURIComponent(operators[i].image), record.image);
    assert.deepEqual(operators[i].details, record.details);
    assert.ok(cards[i].skills.every(skill => !('description' in skill)));
  }
  assert.equal(operatorPath('Endministrator (Female)'), '/operators/endministrator-female');
  assert.equal(operatorPath('Endministrator (Male)'), '/operators/endministrator-male');
});

test('A new operator without combat facts yet is left out, and takes no page down', async () => {
  const listed = data.operators[0];
  const fresh = { ...listed, id: 'chr_9999_new', name: 'New Operator', details: undefined };
  const records = { ...snapshotRecords, read: async <T,>(file: string) => (file === 'endfield-tier-list.json'
    ? { ...data, operators: [...data.operators, fresh] } : await snapshotRecords.read(file)) as T | null };
  assert.deepEqual(await operatorSlugs(records), await operatorSlugs(snapshotRecords));
  assert.equal(await operatorData(records, 'new-operator'), null);
  assert.ok(await homeData(records, undefined));
  assert.throws(() => operatorsOf({ operators: [listed, listed] }), /duplicate/);
  assert.throws(() => operatorsOf({ operators: [{ ...listed, details: { ...listed.details, skills: [] } }] }), /Invalid/);
});

test('An Endfield album whose square cover is not published yet shows its thumbnail', async () => {
  const thumbnail = 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg';
  const records = { ...snapshotRecords, read: async <T,>(file: string) => (file === 'endfield-albums.json'
    ? [...(await snapshotRecords.read<object[]>(file))!, { albumId: 'new', albumName: 'New', coverFilename: '', coverUrl: thumbnail, songs: [] }] : await snapshotRecords.read(file)) as T | null };
  assert.equal((await homeData(records, undefined))!.music[0].image, thumbnail);
});

test('Endfield search combines name or skill with filters, and resolves the skill deep link', () => {
  const find = (q: string) => roster(cards, { ...defaults, q });
  assert.equal(find('Ch’en Qianyu')[0].name, 'Chen Qianyu');
  assert.equal(find('ENDMINISTRATOR').length, 2);
  assert.deepEqual(find('no such operator or skill'), []);
  const query = 'instant protocol chain';
  const [perlica] = roster(cards, { ...defaults, rarity: '5,6', class: 'Caster', element: 'Electric', q: query });
  assert.equal(perlica.name, 'Perlica');
  assert.equal(matchedSkill(perlica, query)?.kind, 'combo');
  assert.equal(matchedSkill(perlica, 'Perlica'), undefined);
  assert.deepEqual(roster(cards, { ...defaults, rarity: '4', q: query }), []);
  for (const stat of stats) {
    const sorted = roster(cards, { ...defaults, sort: stat });
    assert.ok(sorted.every((card, i) => !i || sorted[i - 1].stats[stat] >= card.stats[stat]));
  }
});

test('Profiles and equipment join by operator ID and type when the extended reference is present',
  { skip: !reference && 'Earlier content snapshot' }, () => {
    assert.ok(reference);
    const types = new Set(reference.weapons.map(weapon => weapon.type));
    for (const operator of operators) {
      const profile: Reference['operators'][string] | undefined = reference.operators[operator.id];
      assert.ok(profile && types.has(profile.weaponType), operator.id);
      assert.ok(Object.values(statNames).includes(profile.primary));
      assert.ok(Object.values(statNames).includes(profile.secondary));
      const matches = roster(cards, { ...defaults, type: profile.weaponType, role: profile.tags[0] || 'all' });
      assert.ok(matches.some(match => match.id === operator.id));
    }
    const ids = new Set<string>();
    for (const weapon of reference.weapons) {
      assert.ok(!ids.has(weapon.id));
      ids.add(weapon.id);
      assert.equal(weapon.image, `/endfield/weapons/${weapon.id}.webp`);
      assert.ok(weapon.maxLevel > 1 && weapon.maxAtk >= weapon.baseAtk);
      assert.ok(weapon.skills.length && weapon.skills.every(skill => skill.name && skill.description));
    }
  });

test('Endfield archives keep the exact operator, files, abilities, actors, and only verified recordings', t => {
  if (!readOperatorRecord(operators[0].id)) return t.skip('Earlier release without Endfield archives');
  // A new operator is in the list before the wiki has their dialogue, so before their archive: the
  // importer holds it and the page goes without. That must not stop a data release, unless it spreads.
  const held = operators.filter(operator => !readOperatorRecord(operator.id)).map(operator => operator.name);
  assert.ok(held.length <= 3, `Operators without an archive: ${held.join(', ')}`);
  for (const operator of operators) {
    const record = readOperatorRecord(operator.id);
    if (!record) continue;
    assert.equal(record.id, operator.id);
    if (record.lines.some(line => line.audio)) {
      assert.match(record.audioCredit?.source ?? '', /^https:\/\/endfield\.wiki\.gg\/wiki\/.+\/Dialogue$/);
    }
    assert.ok(record.files.length && record.talents.length && record.potentials.length && record.lines.length);
    assert.equal(new Set(record.files.map(file => file.title)).size, record.files.length);
    const payload = operatorPageRecord(record);
    for (const skill of operator.details.skills) {
      const ranks = payload.skillRanks[skill.id];
      assert.ok(ranks.length > 1);
      for (const [i, rank] of ranks.entries()) {
        assert.equal(rank.level, i + 1);
        assert.deepEqual({ ...rank, description: rank.description || ranks[0].description }, record.skillRanks[skill.id][i]);
      }
    }
    assert.ok(payload.lines.every(line => !line.translations));
    const actors = reference?.operators[record.id].voices ?? {};
    const { data, lineGroup, recordingUrl } = voiceCatalogue(payload.lines, actors);
    for (const [index, original] of record.lines.entries()) {
      const line = data.lines[index];
      assert.equal(lineGroup(line), original.category);
      assert.equal(line.text, original.text);
      for (const pack of data.packs) {
        const clip = original.audio?.[pack.id.toUpperCase() as 'EN' | 'CN' | 'JP' | 'KR'];
        assert.equal(recordingUrl(line, pack), clip ? `https://endfield.wiki.gg/images/${clip}` : null);
        assert.equal(line.availablePacks?.includes(pack.id), !!clip);
        if (actors[pack.label]) assert.deepEqual(pack.actors, [actors[pack.label]]);
      }
    }
  }
});

test('Endfield search retains the combat type, selected actor pack and album destination', async () => {
  const index = await searchIndex(snapshotRecords);
  const href = (label: string) => index.find(row => row.name === label)?.href;
  assert.equal(href('Dolly Rush'), '/operators/ardelia?skill=battle');
  if (reference) assert.equal(href('Kanemoto Hisako'), '/operators/ardelia?voice=jp#voiceLines');
  assert.ok(index.some(row => row.type === 'Music' && row.href.startsWith('/music/discover?facet=album%3A')));
  assert.equal(href('Interactive map'), '/archive?section=maps');
  assert.equal(href('SKPORT operator guides'), '/skport');
  assert.equal(href('SKPORT tools · Builds & teams'), '/skport?tool=builds');
  assert.equal(href('SKPORT version calendar'), '/skport?tool=calendar');
  assert.equal(href('SKPORT Wiki'), '/skport?tool=wiki');
});

test('SKPORT selects a fixed official page, never an arbitrary frame URL', () => {
  for (const value of [undefined, 'https://example.org/', '__proto__', ['wiki', 'calendar']]) {
    assert.equal(selectedTool(value).url, 'https://wiki.skport.com/endfield/catalog?mainTypeId=2&subTypeId=10&header=0');
  }
  assert.equal(selectedTool('builds').url, 'https://game.skport.com/tools/endfield/smart-build-guide?header=0&routeId=1');
  assert.equal(selectedTool('calendar').url, 'https://www.skport.com/game/endfield/calendar?header=0');
  assert.equal(selectedTool('wiki').url, 'https://wiki.skport.com/endfield?header=0');
});

test('published versions share one route set, ordered neighbors and the exact additions from each guide', async () => {
  const guides = readRecord<{ versions: Patch[]; videos?: VersionVideo[] }>('endfield-patches.json');
  const slugs = await versionSlugs(snapshotRecords);
  const search = await searchIndex(snapshotRecords);
  assert.equal(slugs.length, new Set(slugs).size);
  const published = data.patches.filter(p => slugs.includes(versionSlug(p.version)));
  assert.ok(published.length);
  for (const patch of data.patches.filter(p => !published.includes(p))) {
    assert.equal(await versionData(snapshotRecords, versionSlug(patch.version)), null);
    assert.ok(!search.some(x => x.href === versionPath(patch.version)));
  }
  for (const [i, patch] of published.entries()) {
    const page = await versionData(snapshotRecords, slugs[i]);
    assert.equal(page?.patch.version, patch.version);
    assert.deepEqual(page?.video, guides?.videos?.find(v => v.version === patch.version) ?? null);
    assert.equal(page?.previous, published[i - 1]?.version ?? null);
    assert.equal(page?.next, published[i + 1]?.version ?? null);
    assert.match(slugs[i], /^[0-9]+(?:-[0-9]+)+$/);
    assert.equal(search.find(x => x.name === patch.name)?.href, versionPath(patch.version));
    assert.equal(page?.calendar?.versions[0].version ?? patch.version, patch.version);
    const guide = guides?.versions.find(x => x.version === patch.version);
    if (!guide) continue;
    assert.deepEqual(page?.operators.map(x => x.id), guide.operators);
    if (reference) assert.deepEqual(page?.weapons.map(x => x.id), guide.weapons);
    assert.deepEqual(page?.areas.map(x => x.id), guide.areas);
    assert.deepEqual(page?.bosses.map(x => x.id), guide.bosses ?? []);
    assert.deepEqual(page?.stories.map(x => x.art?.id), guide.stories.map(x => x.imageId));
  }
  assert.equal(await versionData(snapshotRecords, 'nobody'), null);
});

test('art alone never publishes a version, and exact notes enable it before a guide arrives', async () => {
  const patch = data.patches.at(-1)!;
  const slug = versionSlug(patch.version);
  const posts: NewsPost[] = [];
  const records = { ...snapshotRecords, read: async <T>(file: string) =>
    file === 'endfield-tier-list.json' ? data as T : file === 'endfield-news.json' ? { posts } as T : null };
  assert.equal(await versionData(records, slug), null);
  posts.push({ id: '123', title: `[${patch.title}] Version Update Notes`, date: '2026-12-29', category: 'notices',
    url: 'https://endfield.gryphline.com/en-us/news/123', cover: '', sticky: false });
  assert.deepEqual(await versionSlugs(records), [slug]);
  assert.equal((await versionData(records, slug))?.update?.url, posts[0].url);
});

test('the home preview uses only unambiguous official broadcasts and keeps saved replays', async () => {
  const saved = { version: '98.1', kind: 'livestream', youtubeId: 'test1234567', startsAt: '2030-01-01T00:00:00Z' };
  const records = { ...snapshotRecords, read: async <T>(file: string) =>
    file === 'endfield-patches.json' ? { versions: [], videos: [saved] } as T : snapshotRecords.read<T>(file) };
  const { patches } = (await homeData(records, undefined))!;
  assert.equal(homeVersions(patches, [], [])[0].video?.youtubeId, saved.youtubeId);
  const row: OfficialBroadcast = { id: 'youtube:test1234567', source: 'endfield-global', region: 'global', game: 'endfield',
    title: 'Version 98.1 Preview Special Program', url: 'https://www.youtube.com/watch?v=test1234567',
    status: 'ended', thumbnail: null, startsAt: '2030-01-02T00:00:00Z', verifiedAt: '2030-01-03T00:00:00Z', groupKey: 'preview' };
  assert.equal(homeVersions(patches, [row], [])[0].video?.startsAt, row.startsAt);
  for (const title of ['New Version & 99.1 Reveal Special Program', 'Version 99.2 and Version 99.3 Preview', 'Version 99.1 Trailer']) {
    assert.equal(homeVersions(patches, [{ ...row, title }], [])[0].version, saved.version);
  }
  const named = [{ version: '98.2', title: "The Pallid's End", published: false, image: '', video: null }];
  assert.equal(homeVersions(named, [{ ...row, title: '[The Pallid’s End] Preview Program' }], [])[0].version, '98.2');
  assert.deepEqual(homeVersions(named, [{ ...row, title: 'Version 98.2 Preview', source: 'other' }], []), []);
});

test('only official update posts for the same title replace a preview, preferring the patch notes', () => {
  const post = (title: string): NewsPost => ({ title, id: '123', date: '2026-12-28', category: 'news', cover: '', url: 'https://endfield.gryphline.com/en-us/news/123', sticky: false });
  const title = "The Pallid's End";
  const guide = post('[The Pallid’s End] New Version Guide Page Release Details');
  const notice = post('[The Pallid’s End] Version Update & Maintenance Preview');
  const notes = post('[The Pallid’s End] Version Update Notes');
  assert.equal(versionUpdate(title, [post('[Other] Version Update Notes'), post('[The Pallid’s End] Livestream')]), null);
  assert.equal(versionUpdate(title, [guide]), guide);
  assert.equal(versionUpdate(title, [guide, notice]), notice);
  assert.equal(versionUpdate(title, [guide, notice, notes]), notes);
});

test('an archived broadcast poster does not unlock patch art or publish a version', async () => {
  const patch = data.patches.at(-1)!;
  const video = { version: patch.version, youtubeId: 'test1234567', kind: 'preview' };
  const image = '/endfield/previews/test1234567.webp';
  const records = { ...snapshotRecords, art: async () => (path: string) => path === image,
    read: async <T>(file: string) => (file === 'endfield-patches.json' ? { versions: [], videos: [video] }
      : file === 'endfield-news.json' ? { posts: [] } : await snapshotRecords.read(file)) as T | null };
  const row = (await homeData(records, undefined))!.patches.find(p => p.version === patch.version)!;
  assert.equal(row.image, image);
  assert.equal(row.published, false);
  assert.equal(await versionData(records, versionSlug(patch.version)), null);
});
