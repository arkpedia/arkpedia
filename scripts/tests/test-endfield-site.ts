import assert from 'node:assert/strict';
import { test } from 'node:test';
import data from '../../data/endfield-tier-list.json';
import { selectedTool } from '../../endfield/lib/skport';
import { operatorsOf } from '../../endfield/lib/catalogue';
import { readRecord, snapshotRecords } from '../../endfield/lib/files';
import { defaults, matchedSkill, operatorPath, roster, stats, statNames, summary } from '../../endfield/lib/operators';
import { operatorPageRecord, voiceCatalogue, type OperatorRecord } from '../../endfield/lib/records';
import { homeVersions } from '../../endfield/lib/preview';
import { versionPulls } from '../../endfield/lib/versionPulls';
import type { OfficialBroadcast } from '../../lib/home/officialBroadcasts';
import { guideRewardRows, guideSections, previewCodeVisible, versionPath, versionSlug, versionUpdate, type Patch, type VersionVideo } from '../../endfield/lib/versions';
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

test('substantive version previews use slides and a date without inventing roster IDs or a release time', async () => {
  const patch = data.patches.at(-1)!;
  const { version } = patch;
  const image = `/endfield/patches/${version}/operator.webp`;
  const source = 'https://www.youtube.com/watch?v=test1234567&t=45s';
  const base = { version, notice: source, trailerId: 'test1234567', launchDate: '2030-01-02',
    operators: [], weapons: [], areas: [], bosses: [], stories: [], highlights: [] };
  const previews: Patch[] = [base];
  const versions: Patch[] = [];
  const records = {
    art: async () => (path: string) => path === image || path === patch.image,
    read: async <T>(file: string) => (file === 'endfield-patches.json' ? { versions, previews }
      : file === 'endfield-news.json' ? { posts: [] } : await snapshotRecords.read(file)) as T | null,
  };
  const read = () => versionData(records, versionSlug(version));
  assert.equal(await read(), null);
  const title = 'Announced operator';
  previews[0] = { ...base, announced: {
    operators: [{ title, description: 'First look', source, image }],
    weapons: [{ title: 'Announced weapon', description: '', source: 'javascript:alert(1)', image: '/endfield/operators/Perlica.webp' }],
  }, stories: [{ title: 'Story', description: '', image: '/endfield/patches/98.2/other.webp' }] };
  const page = await read();
  assert.ok(page);
  assert.equal(page.start, null);
  assert.equal(page.launchDate, '2030-01-02');
  assert.equal(page.trailer?.youtubeId, 'test1234567');
  assert.deepEqual(page.operators, []);
  assert.deepEqual(page.weapons, []);
  assert.deepEqual(page.announced.operators, previews[0].announced?.operators);
  const tile = `/endfield/patches/${version}/operator-tile.webp`;
  const operator = { title, description: 'First look', source, image, rarity: 6 };
  previews[0].announced!.operators = [operator];
  const tiles = { ...records, art: async () => (path: string) => path === tile || path === image };
  assert.deepEqual((await versionData(tiles, versionSlug(version)))?.announced.operators, [{ ...operator, tile }]);
  assert.deepEqual((await read())?.announced.operators, [operator]);
  assert.equal(page.announced.weapons[0].image, undefined);
  assert.equal(page.announced.weapons[0].source, undefined);
  assert.equal(page.stories[0].image, undefined);
  assert.equal((await homeData(records, undefined))?.patches[0].published, true);
  assert.equal((await searchIndex(records)).find(item => item.name === title)?.href, `${versionPath(version)}#operators-0`);
  const registration = {
    url: 'https://endfield.gryphline.com/version_briefing/latest?source_from=official',
    source: 'https://endfield.gryphline.com/en-us/news/123', description: 'Claim on the guide page.',
    endsAt: '2030-01-02T04:00:00+08:00', image,
  };
  const rewards = [{ title: 'Log in', description: 'Choose a reward.', source, image },
    { title: 'Code', code: 'TEST', description: 'Use before maintenance.' }];
  previews[0] = { ...base, registration, rewards, notice: registration.source };
  const claims = await read();
  assert.deepEqual(claims?.registration, registration);
  assert.deepEqual(claims?.rewards, rewards);
  assert.equal(claims?.notice, null);
  assert.equal(claims?.start, null);
  previews[0].registration = { ...registration, endsAt: registration.endsAt.slice(0, 19) };
  assert.equal((await read())?.registration, null);
  previews[0].registration = { ...registration, url: 'https://example.com/version_briefing/latest' };
  assert.equal((await read())?.registration, null);
  versions.push({ ...base, notice: 'https://endfield.gryphline.com/en-us/news/123' });
  assert.deepEqual((await read())?.announced.operators, []);
  assert.equal((await read())?.notice, versions[0].notice);
});

test('a partial release resolves only published profiles and keeps the announcement, pass and rewards', async t => {
  if (!reference?.weapons.length) return t.skip('No weapon catalogue');
  const { version } = data.patches.at(-1)!;
  const operator = { ...data.operators.find(row => row.details)!, id: 'chr_0041_warfarin', name: 'Warfarin' };
  const names = ['Sanguine Meridian', 'Candle Light', 'Radiant Light'];
  const weapons = names.map((name, i) => ({ ...reference.weapons[0], id: 'wpn_test_' + i, name }));
  const base = { version, notice: '', operators: [], weapons: [], areas: [], stories: [], highlights: [] };
  const preview: Patch = {
    ...base,
    announced: {
      operators: [{ title: operator.name, description: 'First look', targets: [{ id: operator.id, name: operator.name }] }],
      weapons: [
        { title: names[0], description: 'Signature weapon', targets: [{ id: weapons[0].id, name: names[0] }] },
        { title: 'Protocol Pass', description: 'Choose one', targets: names.slice(1).map(name => ({ name })) },
      ],
    },
    rewards: [{ title: 'Gifts', description: 'Claim by mail', items: [{ label: 'Bonus', amount: '1', icon: '/endfield/../../other.webp' }] }],
  };
  const published = [weapons[0], weapons[2]];
  const releases: Patch[] = [];
  const read = () => versionData({
    art: async () => () => true,
    read: async <T>(file: string) => (file === 'endfield-tier-list.json' ? { ...data, operators: [operator] }
      : file === 'endfield-reference.json' ? { operators: {}, weapons: published }
      : file === 'endfield-patches.json' ? { versions: releases, previews: [preview] }
      : file === 'endfield-news.json' ? { posts: [] } : null) as T | null,
  }, versionSlug(version));
  const partial = await read();
  assert.equal(partial?.announced.operators[0].catalogue?.[0].href, '/operators/warfarin');
  assert.equal(partial?.announced.weapons[0].catalogue?.[0].href, '/weapons?item=wpn_test_0');
  assert.deepEqual(partial?.announced.weapons[1].catalogue?.map(item => item.name), [names[2]]);
  published.push(weapons[1]);
  releases.push({ ...base, operators: [operator.id], weapons: published.map(row => row.id) });
  const launched = await read();
  assert.equal(launched?.announced.operators.length, 1);
  assert.equal(launched?.announced.weapons.length, 2);
  assert.equal(launched?.announced.operators[0].description, 'First look');
  assert.deepEqual(launched?.announced.weapons[1].catalogue?.map(item => item.href), ['/weapons?item=wpn_test_1', '/weapons?item=wpn_test_2']);
  assert.deepEqual(launched?.rewards[0].items, [{ label: 'Bonus', amount: '1' }]);
  releases.pop();
  published.push({ ...weapons[1], id: 'wpn_duplicate' });
  preview.announced!.operators![0].targets![0].id = 'chr_other';
  const ambiguous = await read();
  assert.equal(ambiguous?.announced.operators[0].catalogue, undefined);
  assert.deepEqual(ambiguous?.announced.weapons[1].catalogue?.map(item => item.name), [names[2]]);
});

test('guide rewards keep claim IDs and list one row per activity while sharing the source dialog', async () => {
  const { version } = data.patches.at(-1)!;
  const items = [{ label: 'Currency', amount: '300', icon: '/endfield/../../other.webp' }];
  const preview: Patch = {
    version, notice: '', operators: [], weapons: [], areas: [],
    rewards: [
      { title: 'Login', description: '' }, { title: 'Code', code: 'EVENT', description: '' },
      { title: 'Daily', description: '' }, { title: 'Pick', compactTitle: 'Short', selector: true, description: '' },
      { title: 'Overview', notesOnly: true, description: '' },
    ],
    stories: [{ title: 'Mission', compactTitle: 'Story', items, description: '' }],
    highlights: [
      { title: 'Equipment', items, description: '' },
      { title: 'Challenges', description: 'Shared details', rewardRows: [
        { title: 'Stage', when: 'Permanent', items }, { title: 'Challenge', items },
      ] },
    ],
    program: [{ title: 'Program', description: '', compactTitle: 'Web event', items }],
  };
  const page = await versionData({
    ...snapshotRecords, art: async () => () => true,
    read: async <T>(file: string) => file === 'endfield-patches.json'
      ? { versions: [], previews: [preview] } as T : snapshotRecords.read<T>(file),
  }, versionSlug(version));
  assert.ok(page);
  const rows = guideRewardRows(page.rewards, [...page.stories, ...page.highlights, ...page.program]);
  assert.deepEqual(rows.map(row => row.title), ['Login', 'Pick', 'Daily', 'Story', 'Stage', 'Challenge', 'Web event']);
  assert.deepEqual(rows.slice(0, 3).map(row => row.id), ['anniversary', 'reward-2', 'reward-1']);
  assert.equal(rows[4].when, 'Permanent');
  assert.equal(rows[4].detail, rows[5].detail);
  for (const row of rows.slice(3)) assert.deepEqual(row.items, [{ label: 'Currency', amount: '300' }]);
});

test('pull totals pool listed Oroberyl before rounding and distinguish permits, estimates and unknowns', () => {
  const currency = (amount: string) => ({ label: 'Oroberyl', amount });
  const rows = [
    { title: 'Gift', amount: '16,500+ Oroberyl', items: [currency('5,300+'),
      { label: 'Basic Headhunting Permit', amount: '5' }, { label: 'Sanity Usage Permit', amount: '120' },
      { label: 'Designation Selection Permit', amount: '1' }, { label: 'Vetted Weapon Supply', amount: '1' }] },
    { title: 'Sign in', items: [{ label: 'Blood Unbound Headhunting Permit', amount: '5' },
      { label: 'Sprout the Goldtassels Headhunting Permit', amount: '5' }] },
    { title: 'Daily', items: [currency('Up to 120')] },
    { title: 'Challenge', items: [currency('≈1,200')] },
    { title: 'Story', items: [currency('Unknown')] },
  ];
  assert.equal(versionPulls([]), null);
  assert.equal(versionPulls(rows)?.value, '25+');
  assert.equal(versionPulls(rows)?.note, '≈28 with Challenge · Excludes Story');
  const active = versionPulls([...rows, { title: 'Redeem', items: [currency('80')] }]);
  assert.equal(active?.value, '26+');
  assert.deepEqual(active?.breakdown, ['11 from 5,500+ Oroberyl', '+ 5 Warfarin', '+ 5 Namtch', '+ 5 basic permits']);
  const partial = versionPulls([{ title: 'Sign in', items: [
    { label: 'Sprout the Goldtassels Headhunting Permit', amount: '2' },
    { label: 'Blood Unbound Headhunting Permit', amount: '3' },
  ] }]);
  assert.deepEqual(partial?.breakdown, ['2 Namtch', '+ 3 Warfarin']);
});

test('a replaced briefing falls back to the recorded showcase while official bulletins stay linked', async () => {
  const [older, newer] = data.patches.slice(-2);
  const source = 'https://endfield.gryphline.com/version_briefing/latest?source_from=official';
  const showcase = 'https://www.youtube.com/watch?v=test1234567&t=45s';
  const reward = { title: 'Gift', description: 'Claim on sign-in.', amount: '2,000', summary: 'Log in.', source, showcase };
  const news = { ...reward, source: 'https://endfield.gryphline.com/en-us/news/123' };
  const panel = { version: older.version, stories: [], highlights: [], rewards: [
    reward, news, { ...news, showcase: 'https://example.com/watch?v=test1234567' },
  ] };
  const previews = [panel];
  const records = {
    ...snapshotRecords,
    read: async <T>(file: string) => (file === 'endfield-patches.json' ? { versions: [], previews }
      : file === 'endfield-news.json' ? { posts: [] } : await snapshotRecords.read(file)) as T | null,
  };
  const read = () => versionData(records, versionSlug(older.version));
  const latest = (await read())!.rewards;
  assert.deepEqual(latest[0], reward);
  assert.deepEqual(latest[1], news);
  assert.equal(latest[2].showcase, undefined);
  previews.push({ ...panel, version: newer.version });
  const archived = (await read())!.rewards;
  assert.equal(archived[0].source, showcase);
  assert.equal(archived[0].showcase, undefined);
  assert.deepEqual(archived[1], news);
});

test('a matching update links from an existing preview while preserving key art, guide content and registration', async () => {
  const patch = data.patches.at(-1)!;
  const source = 'https://endfield.gryphline.com/en-us/news/123';
  const registration = { source, url: 'https://endfield.gryphline.com/version_briefing/latest',
    endsAt: '2030-01-02T04:00:00+08:00', description: 'Claim on the guide page.' };
  const previews: Patch[] = [{ version: patch.version, notice: source, registration,
    operators: [], weapons: [], areas: [], stories: [], highlights: [{ title: 'Preview event', description: 'Event details.' }] }];
  const notes = { id: '456', category: 'notices', date: '2030-01-01', title: `[${patch.title}] Version Update Notes`,
    url: 'https://endfield.gryphline.com/en-us/news/456' };
  const versions: Patch[] = [];
  const records = {
    art: async () => (path: string) => path === patch.image,
    read: async <T>(file: string) => (file === 'endfield-patches.json' ? { versions, previews }
      : file === 'endfield-news.json' ? { posts: [notes] } : await snapshotRecords.read(file)) as T | null,
  };
  const read = () => versionData(records, versionSlug(patch.version));
  const page = await read();
  assert.equal(page?.notice, notes.url);
  assert.equal(page?.update, null);
  assert.equal(page?.hasArtwork, true);
  assert.equal(page?.patch.image, patch.image);
  assert.deepEqual(page?.registration, registration);
  assert.deepEqual(page?.highlights, previews[0].highlights);
  const pinned = 'https://endfield.gryphline.com/en-us/news/789';
  versions.push({ ...previews[0], notice: pinned });
  assert.equal((await read())?.notice, pinned);
});

test('pre-maintenance codes use their own cutoff, then the update time, then the end of launch day', () => {
  const launch = '2027-01-07';
  const afterRegistration = Date.parse('2027-01-07T04:01:00+08:00');
  const maintenance = '2027-01-07T05:30:00+08:00';
  const start = '2027-01-07T11:00:00+08:00';
  assert.equal(previewCodeVisible(afterRegistration, undefined, null, launch), true);
  assert.equal(previewCodeVisible(Date.parse(maintenance), maintenance, start, launch), false);
  assert.equal(previewCodeVisible(Date.parse(maintenance), undefined, start, launch), true);
  assert.equal(previewCodeVisible(Date.parse(start), undefined, start, launch), false);
  assert.equal(previewCodeVisible(Date.parse('2027-01-07T23:59:59+08:00'), undefined, null, launch), true);
  assert.equal(previewCodeVisible(Date.parse('2027-01-08T00:00:00+08:00'), undefined, null, launch), false);
});

test('the guide groups events, game systems and program extras without dropping old highlights', () => {
  const old = { title: 'Untitled category', description: 'An earlier format.' };
  const first = { title: 'Summer', description: 'First activity.', group: 'events' as const };
  const second = { title: 'Winter', description: 'Second activity.', group: 'events' as const };
  const feature = { title: 'Planning', description: 'New system.', group: 'gameplay' as const };
  const news = { title: 'Broadcast news', description: 'Programs.' };
  assert.deepEqual(guideSections([old, first, feature, second], [news]), [
    { group: 'events', items: [first, second] }, { group: 'gameplay', items: [feature] },
    { group: 'highlights', items: [old] }, { group: 'program', items: [news] },
  ]);
});
