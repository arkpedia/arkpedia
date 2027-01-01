import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { StoryLine, StoryPeople, StorySpeaker, StoryStats } from '../../lib/story/nativeStory';
import { isNamedSpeaker } from '../../lib/story/namedSpeakers';
import { tally } from '../../lib/story/nativeStoryStats';
import named from '../../lib/story/namedSpeakerIds.json';
import { storyChapterSnapshot, storyLinesSnapshot, storyPeopleSnapshot } from '../../lib/story/storySnapshot';
import { isChapterSpeaker, journeyCategoryKey, matchesName, profileId } from '../../lib/story/storyConnections';
import { appearanceLookup, matchingAppearances, sharedAppearances } from '../../lib/story/sharedAppearances';
import { appearanceStamp } from '../../lib/story/sharedAppearanceIndex';
import { STORY_REVISION, storyReaderUrl, supplementedReader } from '../../lib/story/storyRelease';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { linkedNpcArchive } from '../../lib/story/storySpeakerLinks';
import { recurringSpeakers } from '../build/story-npc-aliases';
import { mergeStorySpeakers } from '../build/build-story-people';
import { operatorNameInChapter, storyOperatorAliases } from '../build/story-operator-aliases';
import { withRelaunchAnchor } from './story-sandbox-people';

const amiya = 'char_002_amiya';
const person = (id: string, lines = 1): StorySpeaker =>
  ({ id, name: id.split('_').at(-1)!, icon: '/' + id + '.webp', lines, firstLine: 0 });
function people(cast: StorySpeaker[]): StoryPeople {
  const chapters = Object.fromEntries(cast.map(s => [s.id, ['main_0']]));
  const journeys = Object.fromEntries(cast.map(s => [s.id,
    [{ chapter: 'main_0', title: 'Prologue', category: 'main', lines: s.lines, firstPart: 0, firstLine: 0 }]]));
  return { cast, chapters, journeys, pairs: [] };
}

test('People journeys distinguish Reclamation Algorithm and Integrated Strategies from side stories', () => {
  assert.deepEqual(['main', 'side', 'mini', 'sandbox', 'rogue'].map(journeyCategoryKey),
    ['people.main', 'people.side', 'people.mini', 'category.sandbox', 'category.rogue']);
});

test('speaker identities require a reviewed ID or verified alias, regardless of available artwork', () => {
  assert.deepEqual(named, [...new Set(named)].sort());
  for (const id of ['npc_Guard', 'npc_Butler', 'main_0_Medic', 'act5d0_Passerby A',
    'main_0_Reunion Member', 'newchapter_Mysterious Visitor', 'npc_New Role', 'act99mini_Yana',
    'act32side_Ad', 'main_7_Greytail', 'act46side_Charlie', 'act18mini_Sudaram', 'act45side_Corettons',
    'act39side_Saltfin', 'story_rosesa_set_1_Lord Ameer', 'act34side_Milliarium', 'main_7_Confessarius']) {
    assert.equal(isNamedSpeaker(id), false);
  }
  assert.equal(isNamedSpeaker('act21mini_Yana'), true);
  assert.equal(isNamedSpeaker('main_17_Solemn Soldier', { 'main_17_Solemn Soldier': 'char_188_helage' }), true);
  assert.equal(isNamedSpeaker('main_17_Solemn Soldier'), false);
});

test('a courier, doctor or citizen in a new chapter cannot automatically inherit an operator file', () => {
  for (const name of ['Courier', 'Durin', 'Doc', 'Frost', 'Lin', 'Midnight', 'Passenger', 'Steward', 'Tragodia']) {
    assert.equal(operatorNameInChapter('new_chapter', name), false);
  }
  assert.equal(operatorNameInChapter('act33side', 'Courier'), false);
  assert.equal(operatorNameInChapter('act20side', 'Durin'), false);
  assert.equal(operatorNameInChapter('act10d5', 'Courier'), true);
  assert.equal(operatorNameInChapter('story_durin_set_1', 'Durin'), true);
  assert.equal(operatorNameInChapter('new_chapter', 'Amiya'), true);
});

test('Relaunch Anchor operator claims do not extend to other sandbox chapters or anonymous roles', () => {
  assert.equal(operatorNameInChapter('sandbox_2', 'Mechanist'), true);
  assert.equal(operatorNameInChapter('sandbox_1', 'Mechanist'), false);
  assert.equal(storyOperatorAliases.sandbox_2_Vina, 'char_1019_siege2');
  assert.equal(storyOperatorAliases.sandbox_1_Vina, undefined);
  for (const label of ["'Beepy'", 'Medic Operator', 'Engineering Operator', 'Guard', '???']) {
    assert.equal(isNamedSpeaker('sandbox_2_' + label, storyOperatorAliases), false);
  }
});

test('only reviewed aliases within a chapter join, even with a matching portrait or name elsewhere', () => {
  const chef = person('main_9_Chef MacMartin', 3), messenger = person('main_9_Messenger MacMartin', 2);
  chef.name = 'Chef MacMartin';
  chef.firstLine = 10;
  messenger.name = 'Messenger MacMartin';
  messenger.firstLine = 3;
  const unrelated = { ...chef, id: 'another_Chef MacMartin' };
  const cast = [chef, messenger, unrelated, person(amiya)];
  const source = people(cast);
  source.pairs = [{ a: chef.id, b: messenger.id, count: 1 }, { a: chef.id, b: amiya, count: 3 },
    { a: messenger.id, b: amiya, count: 1 }];
  const stats = { cast, pairs: source.pairs, sections: [{ index: 8, cast, pairs: source.pairs }] } as StoryStats;
  mergeStorySpeakers(undefined, source, new Map([['main_0', stats]]), recurringSpeakers(cast));
  assert.deepEqual(source.redirects, { [messenger.id]: chef.id });
  assert.deepEqual(stats.redirects, source.redirects);
  assert.equal(chef.lines, 5);
  assert.equal(chef.firstLine, 3);
  assert.equal(source.journeys[chef.id].length, 1);
  assert.ok(matchesName(chef, 'messenger macmartin', true));
  assert.deepEqual(source.pairs.map(row => [row.a, row.b, row.count]), [[amiya, chef.id, 4]]);
  assert.equal(isNamedSpeaker(unrelated.id, source.redirects), false);
  const conflicts = recurringSpeakers(cast);
  assert.throws(() => mergeStorySpeakers(undefined, source, new Map(), [...conflicts, ...conflicts]), /Conflicting story identity/);
});

test('the legacy Guard line keeps the masked actor and dialogue, with no person or false exchange', () => {
  const cast = [person(amiya), person('npc_Guard'), person('main_0_Medic'), person('npc_Ace')];
  const pairs = [{ a: amiya, b: 'npc_Guard', count: 1 }, { a: 'npc_Guard', b: 'npc_Ace', count: 1 }];
  const raw = { cast, pairs, sections: [{ cast, pairs }] } as StoryStats;
  const stats = storyChapterSnapshot(raw, 'main_0');
  assert.deepEqual(stats.cast.map(s => s.id), [amiya, 'npc_Ace']);
  assert.deepEqual(stats.pairs, []);
  assert.deepEqual(stats.sections[0].pairs, []);
  const line: StoryLine = { kind: 'dialogue', speaker: 'Guard', text: 'Roger!',
    frame: { m: 'char_013_riop.png' }, person: 'npc_Guard' };
  const [clean] = storyLinesSnapshot([line], 'main_0', stats.sections[0].cast);
  assert.deepEqual(clean, { ...line, person: undefined });
  assert.equal(line.person, 'npc_Guard');
  assert.equal(raw.cast.length, 4);
});

test('shared sprite offsets resolve against the unfiltered snapshot, then exclude bystanders', () => {
  const source = people([person('npc_Guard'), person('act21mini_Yana'), person('act21mini_Barrero')]);
  const index = { revision: STORY_REVISION, artRevision: 'a'.repeat(40), stamp: appearanceStamp(source),
    groups: { sprite: [[0, 0, 0, 12], [1, 0, 1, 15], [2, 0, 2, 19]], private: [[0, 0, 0, 12], [1, 0, 1, 15]] } };
  const visible = storyPeopleSnapshot(source);
  const links = appearanceLookup(visible, index);
  assert.deepEqual([...links.keys()], ['act21mini_Yana', 'act21mini_Barrero']);
  const groups = links.get('act21mini_Yana')!;
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].others.map(row => [row.speaker.id, row.line]), [['act21mini_Barrero', 19]]);
  assert.equal(visible.journeys.npc_Guard, undefined);
});

test('the legacy Doctor keeps protagonist appearances and only the verified portion of a shared edge', () => {
  const source = people([person('npc_Doctor', 32), person('char_230_savage')]);
  const start = source.journeys.npc_Doctor[0];
  source.journeys.npc_Doctor = [{ ...start, chapter: 'act16mini', lines: 2 },
    { ...start, chapter: 'act33side', lines: 30, firstLine: 40 }];
  source.chapters.npc_Doctor = ['act16mini', 'act33side'];
  source.pairs = [{ a: 'char_230_savage', b: 'npc_Doctor', count: 30 }];
  const visible = storyPeopleSnapshot(source);
  assert.deepEqual(visible.chapters.npc_Doctor, ['act33side']);
  assert.equal(visible.cast[0].firstLine, 40);
  assert.equal(visible.cast[0].lines, 30);
  assert.equal(visible.pairs[0].count, 28);
  assert.deepEqual(storyPeopleSnapshot(visible), visible);
});

const dir = process.env.STORY_READER_DIR;
test('named People links preserve chapter homonyms, reviewed aliases and evidence for shared sprites', { skip: !dir }, () => {
  assert.ok(dir);
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'));
  const visible = storyPeopleSnapshot(read('people'));
  const find = (name: string) => visible.cast.filter(person => matchesName(person, name, true));
  assert.deepEqual(storyPeopleSnapshot(visible), visible);
  for (const role of ['passerby a', 'guard', 'medic', 'lord ameer', 'sudaram', 'greytail', 'corettons']) {
    assert.deepEqual(find(role), []);
  }
  assert.deepEqual(find('courier').map(row => row.id), ['char_198_blackd']);
  assert.ok(!visible.chapters.char_198_blackd.includes('act33side'));
  assert.ok(!visible.chapters.char_501_durin.includes('act20side'));
  for (const name of ['dario', 'theo', 'lydia', 'marcin', 'yi', 'mio']) assert.equal(find(name).length, 2, name);
  const [witte] = find('witte');
  assert.deepEqual(find('witte').map(p => p.name), ['Islam Witte']);
  assert.equal(witte.lines, 333);
  assert.equal(visible.journeys[witte.id].length, 5);
  assert.equal(visible.redirects?.main_17_Witte, witte.id);
  assert.deepEqual(witte.names?.find(label => label.name === 'Witte')?.uses[1], [2, 160, 3, 118]);
  assert.deepEqual(find('matriarch').map(row => row.name).sort(), ['Keph', 'The First Saint']);
  assert.deepEqual(find('president').map(row => row.name), ['Mark Max']);
  assert.deepEqual(find('regent').map(row => row.name), ['Theresis']);
  const [oakley] = find('oakley');
  assert.deepEqual([oakley.lines, visible.journeys[oakley.id][0].firstPart, oakley.firstLine], [69, 3, 1]);
  for (const [chapter, part, label] of [['act47side', 0, 'Oakley'], ['main_3', 13, 'Skullshatterer'],
    ['main_3', 14, 'Skullshatterer']] as const) {
    const episode = storyChapterSnapshot(read(chapter), chapter).sections.find(row => row.index === part)!;
    const lines: StoryLine[] = read(chapter + '/' + part);
    const mask = storyLinesSnapshot(lines, chapter, episode.cast).filter(row => row.speaker === label);
    assert.ok(mask.length > 0 && mask.every(row => !row.person));
    assert.deepEqual(mask.map(row => row.frame), lines.filter(row => row.speaker === label).map(row => row.frame));
  }
  assert.deepEqual(find('bitter root').map(p => p.id), ['act10mini_Bitter Root']);
  const [group] = sharedAppearances(visible, 'act10d5_Operator Saren');
  assert.equal(matchingAppearances(group.others, 'bitter root').length, 1);
  const [scene] = matchingAppearances(group.others, 'the sprouts of life');
  assert.deepEqual([scene.speaker.id, scene.chapter, scene.part, scene.line], ['act10mini_Bitter Root', 'story_quercu_set_2', 0, 18]);
  for (const { id } of visible.cast) {
    for (const { others } of sharedAppearances(visible, id)) {
      assert.equal(new Set([id, ...others.map(row => row.speaker.id)]).size, others.length + 1);
    }
  }
});

test('every projected named line and exchange agrees with the pinned chapter evidence', { skip: !dir }, () => {
  assert.ok(dir);
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const visible = storyPeopleSnapshot(read('people.json'));
  const key = (a: string, b: string) => JSON.stringify([a, b].sort());
  const pairs = new Map(visible.pairs.map(({ a, b, count }) => [key(a, b), count]));
  const lines = new Map(visible.cast.map(speaker => [speaker.id, speaker.lines]));
  const files = readdirSync(dir).filter(name => name.endsWith('.json'));
  if (supplementedReader && !files.includes('sandbox_2.json')) files.push('sandbox_2.json');
  for (const file of files) {
    const source = supplementedReader && file === 'sandbox_2.json'
      ? JSON.parse(readFileSync(join('public', storyReaderUrl('sandbox_2')), 'utf8')) : read(file);
    if (!Array.isArray(source.sections)) continue;
    const chapter = storyChapterSnapshot(source, file.slice(0, -5));
    for (const part of chapter.sections) {
      for (const speaker of part.cast) {
        const id = profileId(speaker.id, chapter.redirects);
        lines.set(id, lines.get(id)! - speaker.lines);
      }
      for (const pair of part.pairs) {
        const a = profileId(pair.a, chapter.redirects), b = profileId(pair.b, chapter.redirects);
        if (a !== b) pairs.set(key(a, b), pairs.get(key(a, b))! - pair.count);
      }
    }
  }
  for (const [id, delta] of [...lines, ...pairs]) assert.equal(delta, 0, id);
});

const fresh = process.env.STORY_READER_FRESH_DIR;
test('Relaunch Anchor links only the reviewed English cast and preserves unassigned turns between exchanges',
  { skip: !fresh || !existsSync(join(fresh, 'sandbox_2.json')) }, t => {
    assert.ok(fresh);
    const read = (file: string) => JSON.parse(readFileSync(join(fresh, file + '.json'), 'utf8'));
    const chapter: StoryStats = read('sandbox_2');
    const people: StoryPeople = read('people');
    // EN 40b8daff. Check the original spoken labels, including Vina in
    // Ending 3 and the two Rhodes Island elite operators in Part 1.
    const ids = new Map(Object.entries({
      Closure: 'char_4228_closur', Amiya: 'char_002_amiya', "Kal'tsit": 'char_003_kalts', Mon3tr: 'char_4179_monstr',
      Popukar: 'char_281_popka', Orchid: 'char_278_orchid', Warmy: 'char_4081_warmy', Raidian: 'char_4195_radian',
      Logos: 'char_4133_logos', Mechanist: 'char_4230_mcnist', Purestream: 'char_385_finlpp', Kroos: 'char_124_kroos',
      Lava: 'char_121_lava', Bison: 'char_325_bison', Warfarin: 'char_171_bldsk', Alanna: 'char_4178_alanna',
      Chiave: 'char_349_chiave', Windflit: 'char_433_windft', Vina: 'sandbox_2_Vina', Morgan: 'char_154_morgan',
      Indra: 'char_155_tiger', Dagda: 'char_157_dagda', Myrrh: 'char_117_myrrh', Estelle: 'char_127_estell',
      Pinecone: 'char_440_pinecn', Utage: 'char_337_utage', Aroma: 'char_446_aroma', 'THRM-EX': 'char_376_therex',
      Stormeye: 'sandbox_2_Stormeye', Sharp: 'npc_Sharp',
    }));
    assert.deepEqual(chapter.sections.map(part => part.index), [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(chapter.redirects, { sandbox_2_Vina: 'char_112_siege', sandbox_2_Stormeye: 'main_15_Stormeye' });
    const totals = tally();
    const cast = (group: Pick<StoryStats, 'cast'>) => group.cast.map(({ id, name, lines, firstLine }) =>
      [id, name, lines, firstLine]).sort();
    let rows = 0, named = 0, anonymous = 0;
    for (const part of chapter.sections) {
      const lines: StoryLine[] = read('sandbox_2/' + part.index);
      const section = tally();
      let previous: { id: string; line: number } | undefined;
      for (const [i, line] of lines.entries()) {
        rows++;
        const id = line.speaker && ids.get(line.speaker);
        assert.equal(line.person, id, `sandbox_2/${part.index}:${i}`);
        if (line.scene || line.kind === 'choice') previous = undefined;
        if (!line.speaker) continue;
        if (!id) {
          anonymous++;
          previous = undefined;
          continue;
        }
        named++;
        const person = profileId(id, chapter.redirects);
        assert.equal(profileId(id, people.redirects), person);
        assert.ok(people.chapters[person].includes('sandbox_2'));
        const row = line.rowId ?? i;
        section.speaker({ id, name: line.speaker }, row);
        if (previous && previous.id !== id) section.pair(previous.id, id, 1, previous.line);
        previous = { id, line: row };
      }
      const expected = section.result();
      assert.deepEqual(cast(part), cast(expected));
      assert.deepEqual(part.pairs, expected.pairs);
      totals.merge(expected);
    }
    assert.deepEqual([rows, named, anonymous, chapter.cast.length], [286, 172, 80, ids.size]);
    assert.deepEqual(cast(chapter), cast(totals.result()));
    assert.deepEqual(chapter.pairs, totals.result().pairs.map(({ a, b, count }) => ({ a, b, count })));
    t.diagnostic(`${rows} rows, ${named} named turns, ${anonymous} unassigned turns, ${ids.size} existing profiles`);
  });

test('pinned aliases, journeys, network and all dialogue links match a complete fresh EN compile',
  { skip: !dir || !fresh }, t => {
    assert.ok(dir && fresh);
    const read = (root: string, file: string) => JSON.parse(readFileSync(join(root, file + '.json'), 'utf8'));
    const pinnedPeople = storyPeopleSnapshot(read(dir, 'people'));
    const visible = withRelaunchAnchor(pinnedPeople, fresh);
    const next: StoryPeople = read(fresh, 'people');
    const signature = (value: StoryPeople) => new Map(value.cast.map(row => [row.id, {
      name: row.name, lines: row.lines, firstLine: row.firstLine, local: isChapterSpeaker(row),
      aliases: [...row.aliases ?? []].sort(), names: row.names,
    }]));
    assert.deepEqual(signature(visible), signature(next));
    assert.deepEqual(visible.chapters, next.chapters);
    assert.deepEqual(visible.journeys, next.journeys);
    const pairs = (value: StoryPeople) => new Map(value.pairs.map(({ a, b, count }) => [JSON.stringify([a, b]), count]));
    assert.deepEqual(pairs(visible), pairs(next));
    for (const [source, id] of Object.entries(next.redirects ?? {})) {
      assert.equal(profileId(source, visible.redirects), id, source);
    }
    const archive = linkedNpcArchive(read(dir, 'npcs'));
    assert.deepEqual(linkedNpcArchive(archive), archive);
    const compiledArchive = linkedNpcArchive(read(fresh, 'npcs'));
    assert.deepEqual(compiledArchive.entries.map(row => row.id).sort(), archive.entries.map(row => row.id).sort());
    for (const npc of compiledArchive.entries) {
      const original = archive.entries.find(row => row.id === npc.id)!;
      assert.equal(original.peopleId, npc.peopleId, npc.id);
      // Only these two archive roles gain visits. Sharp keeps his canonical
      // ID on the line. Stormeye gains one chapter-scoped source ID.
      const added = visible !== pinnedPeople && (npc.id === 'npc_Sharp' || npc.id === 'npc_Stormeye');
      const sources = added && npc.id === 'npc_Stormeye'
        ? [...original.speakerIds!, 'sandbox_2_Stormeye'] : original.speakerIds;
      const visits = added ? visible.journeys[original.peopleId!] : original.journeys;
      assert.deepEqual(sources, npc.speakerIds, npc.id);
      assert.deepEqual(visits, npc.journeys, npc.id);
      assert.equal(npc.lines, visits.reduce((sum, visit) => sum + visit.lines, 0), npc.id);
      if (npc.peopleId) assert.ok(visible.journeys[profileId(npc.peopleId, visible.redirects)]);
    }
    let rows = 0, named = 0, anonymous = 0;
    for (const file of readdirSync(dir).filter(name => name.endsWith('.json'))) {
      const chapter = file.slice(0, -5);
      const source = read(dir, chapter);
      if (!Array.isArray(source.sections)) continue;
      const pinned = storyChapterSnapshot(source, chapter);
      const compiled: StoryStats = read(fresh, chapter);
      for (const part of pinned.sections) {
        const key = chapter + '/' + part.index;
        const original = applyStoryEffects(chapter, part.index, read(dir, key));
        const projected = storyLinesSnapshot(original, chapter, part.cast);
        const expected: StoryLine[] = read(fresh, key);
        assert.equal(projected.length, expected.length, key);
        for (const [i, line] of projected.entries()) {
          rows++;
          assert.equal(line.frame, original[i].frame, key);
          assert.equal(line.text, expected[i].text, key);
          assert.equal(line.speaker, expected[i].speaker, key);
          assert.equal(line.person, expected[i].person, key);
          if (!line.person) {
            if (line.speaker) anonymous++;
            continue;
          }
          named++;
          const id = profileId(line.person, pinned.redirects);
          assert.equal(id, profileId(line.person, compiled.redirects), key);
          assert.equal(id, profileId(line.person, visible.redirects), key);
          assert.ok(visible.chapters[id]?.includes(chapter), key);
        }
      }
    }
    assert.deepEqual([rows, named, anonymous], [411500, 280385, 77071]);
    t.diagnostic(`${rows} rows, ${named} named turns, ${anonymous} anonymous turns, ${next.cast.length} profiles and ${next.pairs.length} pairs`);
  });
