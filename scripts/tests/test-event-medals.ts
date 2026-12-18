import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { selectEventMedals, type EventMedalCatalogue } from '../../lib/events/eventMedals';
import { eventMedals } from '../../lib/events/eventMedalsServer';
import { loadAllEventYears } from '../../lib/events/loadEventsData';

test('the original and rerun show the same complete board, including trim art', async () => {
  const original = await eventMedals('[Side Story] Twilight of Wolumonde');
  assert.equal(original?.set?.id, 'medalGroupActivity11d0');
  assert.deepEqual(await eventMedals('[Rerun] Twilight of Wolumonde Rerun'), original);
  const people = await eventMedals('[Side Story] People, A People');
  assert.ok(people?.set?.background);
  assert.deepEqual(new Set(people.set.layout?.positions.map(p => p.id)), new Set(people.set.medals));
  assert.ok(people.medals.some(m => m.origin === 'medal_activity_51side_10' && m.icon));
  assert.ok(people.medals.every(m => people.set!.medals.includes(m.origin ?? m.id)));
});

test('CC, battleplans and activities with prefixed IDs use their own sets', async () => {
  assert.equal((await eventMedals('Contingency Contract Blade'))?.set?.id, 'medalGroupActivityRune02');
  assert.equal((await eventMedals('Contingency Contract Obliteration'))?.set?.id, 'medalGroupActivityCrisisV205');
  assert.equal((await eventMedals('Icebreaker Games #2'))?.set?.id, 'medalGroupActivityAct2multi');
});

test('vignettes have individual medals and no invented board', async () => {
  const mini = await eventMedals('[Story Collection] Bolívar Diagnosed');
  assert.equal(mini?.set, null);
  assert.deepEqual(mini.medals.map(m => m.id), ['medal_activity_21mini_01', 'medal_activity_21mini_02']);
  assert.equal(await eventMedals('Immemorial Bright'), null);
  assert.equal(await eventMedals('No matching activity'), null);
});

const catalogue: EventMedalCatalogue = JSON.parse(readFileSync('public/medal-catalogue.json', 'utf8'));

test('crossover medals include reruns but never unrelated hidden records', async () => {
  const crossovers = {
    "[Story Collection – Crossover] It's Been A While": '13mini',
    '[Side Story – Crossover] A Flurry to the Flame': '24side',
    '[Rerun] A Flurry to the Flame Rerun': '24side',
    '[Side Story – Crossover] Operation Lucent Arrowhead': '32side',
    '[Side Story – Crossover] Delicious On Terra': '36side',
    '[Side Story – Crossover] Somniloquium Serenum': '45side',
    '[Side Story – Crossover] Thunder in the Azure Dream': '50side',
  };
  for (const [name, key] of Object.entries(crossovers)) {
    const result = await eventMedals(name);
    assert.equal(result?.set, null, name);
    assert.deepEqual(result.medals.map(m => m.id), [`medal_hidden_${key}_01`, `medal_hidden_${key}_02`], name);
  }
  for (const activity of ['acttower', 'actstory', 'actvoucher', 'acteggstage']) {
    assert.equal(selectEventMedals('example', { example: { activity } }, catalogue), null);
  }
});

test('older catalogues work and Global supersedes the CN fallback', () => {
  const activity = { example: { activity: 'act1dp' } };
  const medal = { ...catalogue.medals[0], id: 'medal_activity_ac1dp_01', origin: null };
  const empty = { ...catalogue, medals: [], sets: [], cnEvents: undefined };
  assert.equal(selectEventMedals('example', activity, empty), null);
  const cn = { ...empty, cnEvents: { medals: [medal], sets: [] } };
  assert.equal(selectEventMedals('example', activity, cn)?.sourceLanguage, 'zh-CN');
  const global = { ...cn, medals: [{ ...medal, name: 'Global' }] };
  const result = selectEventMedals('example', activity, global);
  assert.equal(result?.sourceLanguage, undefined);
  assert.deepEqual(result?.medals.map(m => m.name), ['Global']);
});

test('CN activity IDs resolve to the correct boards and individual medals', { skip: !catalogue.cnEvents }, async () => {
  const sets = {
    '[side story] Yet Another Wave': '52side',
    '[Side Story – Carnival] Till the Lands Become an Orange': '53side',
    "[Side Story – Celebration] Vremya, v Put'!": '55side',
    "[Event] Stars Don't Sleep": '56side',
    '[Event] Vector Breakthrough Bio Mimicry': 'Act3break',
  };
  for (const [name, key] of Object.entries(sets)) {
    const result = await eventMedals(name);
    assert.equal(result?.set?.id, `medalGroupActivity${key}`, name);
    assert.ok(result?.set?.background && result.medals.every(m => m.icon));
    assert.deepEqual(new Set(result.set.layout?.positions.map(p => p.id)), new Set(result.set.medals));
  }
  // This permanent mode has no scheduled window. Exercise the exact ID directly.
  const permanent = selectEventMedals('example', { example: { activity: 'act3autochess' } }, catalogue);
  assert.equal(permanent?.set?.id, 'medalGroupActivity3autochess');
  const individual = {
    "[Event] Dolly's Playground": 'activity_ac1dp',
    '[Event] 视相博物馆：演化': 'activity_act1museum',
    'Interactive Exhibition': 'activity_1arkhub',
    '[Side Story ‐ Crossover] Sur le lac lune vivante': 'hidden_54side',
  };
  for (const [name, key] of Object.entries(individual)) {
    const result = await eventMedals(name);
    assert.equal(result?.set, null, name);
    assert.deepEqual(result.medals.filter(m => !m.origin).map(m => m.id), [`medal_${key}_01`, `medal_${key}_02`], name);
  }
});

test('every scheduled rerun carries its original board, trims or individual medals', async () => {
  // Pair by schedule title independently of the selector's rerun IDs. In particular,
  // act5sre–act11sre predate the aligned numbering, and some reruns have the [Event] tag.
  const events = loadAllEventYears() as { name: string; activityId?: string }[];
  const rewards = JSON.parse(readFileSync('data/event-rewards.json', 'utf8')).events;
  const originalTitles: Record<string, string> = {
    'Ideal City': 'Ideal City: Endless Carnival',
    'Il Siracusano': 'IL Siracusano',
    'So Long, Adele': 'So Long, Adele: Home Away From Home',
  };
  const withoutMedals = new Set([
    "Grani and the Knights' Treasure", 'Code of Brawl', 'Darknights Memoir',
    'Heart of Surging Flame', 'Operation Originium Dust',
  ]);
  const reruns = events.filter(e => /Rerun/.test(e.name));
  assert.ok(reruns.length >= 45);
  for (const { name } of reruns) {
    const short = name.replace(/^\[[^\]]+\] /, '').replace(/ Rerun$/, '');
    const title = originalTitles[short] ?? short;
    const originals = events.filter(e => !/Rerun/.test(e.name) && e.name.replace(/^\[[^\]]+\] /, '') === title);
    assert.equal(originals.length, 1, name);
    const [original] = originals;
    const result = await eventMedals(name);
    assert.deepEqual(result, await eventMedals(original.name), name);
    if (withoutMedals.has(title)) {
      assert.equal(result, null, name);
      continue;
    }
    assert.ok(result, name);
    const key = (original.activityId ?? rewards[original.name]?.activity)?.replace(/^act/, '');
    assert.ok(key, name);
    if (title === 'A Flurry to the Flame') {
      assert.equal(result.set, null, name);
      assert.deepEqual(result.medals.map(m => m.id), [`medal_hidden_${key}_01`, `medal_hidden_${key}_02`], name);
      continue;
    }
    const { set } = result;
    assert.ok(set, name);
    assert.equal(set.id, `medalGroupActivity${key}`, name);
    assert.ok(set.background, name);
    assert.deepEqual(new Set(set.layout?.positions.map(p => p.id)), new Set(set.medals), name);
    const source = result.sourceLanguage === 'zh-CN' ? catalogue.cnEvents : catalogue;
    assert.ok(source, name);
    const expected = source.medals.filter(m => set.medals.includes(m.origin ?? m.id));
    assert.deepEqual(result.medals.map(m => m.id), expected.map(m => m.id), name);
    assert.ok(result.medals.some(m => m.origin && m.icon), name);
  }
});
