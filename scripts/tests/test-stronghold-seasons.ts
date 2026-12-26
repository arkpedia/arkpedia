import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { restorePageProps } from '../../lib/content/pageRows';
import opening from '../../data/stronghold-opening.json';
import playbook from '../../data/stronghold-playbook.json';
import { alliancesForPicker, strongholdData, strongholdSeason, strongholdSet, strongholdIcon } from '../../lib/gamemodes/stronghold';
import {
  ISOMORPH_ITEM, guideFits, isomorphItem, isomorphItems, openingFor, seasonOpening, type OpeningGuide,
} from '../../lib/gamemodes/strongholdOpening';
import {
  packStrongholdCompanion, packStrongholdGuide, restoreStrongholdGuide, restoreStrongholdPage, type StrongholdCompanionProps,
} from '../../lib/gamemodes/strongholdPage';
import { foldName } from '../../lib/gamemodes/strongholdPrice';
import {
  harmonyCores, strategyRestriction, rosterBorrows, rosterCopiers, rosterNudge, runKeys, sharedAddons, stackBands, stackSuggestions,
} from '../../lib/gamemodes/strongholdRoster';
import { buildableAlliances, seasonPlaybook, type AlliancePlan } from '../../lib/gamemodes/strongholdPlaybook';

/*
 * Global's Stronghold records move to a new season on the day it opens there, with no
 * redeploy. CN plays that season now (data/gamemodes/stronghold-next), so the companion
 * is checked against it here: everything it builds from the records must still work, and
 * the hand-written guides, written for the season before, must stand aside rather than fail
 * the content export or point players at operators the shop no longer has.
 */
const guide = opening as OpeningGuide;
const plans = playbook as { season?: string; plans: AlliancePlan[] };
const hasNext = fs.existsSync('data/gamemodes/stronghold-next/season.json');

test('a guide fits only the season it was written for; records or guides without one are checked as before', () => {
  assert.equal(guideFits({ season: 'act2autochess' }, { id: 'act2autochess' }), true);
  assert.equal(guideFits({ season: 'act2autochess' }, { id: 'act3autochess' }), false);
  // Every guide written before the field is the Alliance season's.
  assert.equal(guideFits({}, { id: 'act3autochess' }), false);
  assert.equal(guideFits({}, { id: 'act2autochess' }), true);
  assert.equal(guideFits({ season: 'act2autochess' }, null), true);
  assert.equal(strongholdSet(), 'current', 'nothing in a test or a release selects the CN set');
});

test('the current records keep their guide, checked name by name, and every Isomorph pairing finds its item', () => {
  const data = strongholdData('current');
  const season = strongholdSeason('current');
  assert.deepEqual(seasonOpening(data, guide, season), guide);
  assert.notEqual(seasonOpening(data, guide, season).advice, false);
  assert.doesNotThrow(() => seasonPlaybook(data, plans, season));
  for (const alliance of Object.keys(ISOMORPH_ITEM)) assert.ok(isomorphItem(data.items, alliance), `${alliance}'s Isomorph item`);
  // A renamed item keeps its art, so the pairing survives the rename.
  const renamed = data.items.map(item => (item.icon === `/stronghold-items/${ISOMORPH_ITEM.Resilient}.webp` ? { ...item, name: 'Resilient Launcher' } : item));
  assert.equal(isomorphItem(renamed, 'Resilient')?.name, 'Resilient Launcher');
});

test('the season CN plays now builds a working companion, without the guides written for the season before', { skip: !hasNext && 'data has no stronghold-next' }, () => {
  const data = strongholdData('next');
  const season = strongholdSeason('next');
  assert.equal(season?.id, 'act3autochess');
  assert.equal(season?.provisional, true);
  assert.deepEqual(data.tiers, ['I', 'II', 'III', 'IV', 'V', 'VI']);
  assert.ok(data.operators.length > 100 && data.strategies.length > 40 && data.items.length > 50);

  // Every alliance an operator names is one the season lists, so no column comes up empty.
  const alliances = new Set(data.alliances.map(a => a.alliance));
  for (const alliance of ['Ursus', 'Iberia', 'Leithanien', 'Convergence']) assert.ok(alliances.has(alliance), alliance);
  assert.ok(!alliances.has('Laterano'));
  for (const op of data.operators) for (const a of op.alliances) assert.ok(alliances.has(a), `${op.operator}: ${a}`);
  // Every Core still pays out a second time, which is the number the run is played towards.
  for (const core of data.alliances.filter(a => a.alliance_type === 'Core')) assert.ok(core.milestones?.length, `${core.alliance} milestones`);
  // The planner's numbers come out of the English it was given.
  assert.ok(data.operators.filter(op => op.stacks?.length).length >= 70);

  // Only roster effects may fill the bands. No Alliance endorsements or round guidance.
  assert.equal(guideFits(guide, season), false);
  const derived = seasonOpening(data, guide, season);
  assert.deepEqual(derived.bands.map(b => b.tier), data.tiers);
  assert.ok(derived.bands.every(b => b.picks.length && !b.blocks.length && !b.fallback.length && !b.rounds));
  assert.ok(derived.bands.every(b => b.picks.every(p => p.for.every(f => !f.commit))));
  assert.equal(derived.advice, false, 'the companion\'s compiled advice stands down too');
  const future = seasonOpening(data, guide, { id: 'future' });
  assert.equal(future.advice, false);
  assert.ok(future.bands.every(b => !b.picks.length));
  assert.doesNotThrow(() => seasonPlaybook(data, plans, season));
  // Checked as if it were this season's, the same guide would fail: the guard is what stands aside.
  assert.throws(() => seasonOpening(data, { season: 'act3autochess', bands: guide.bands }, season), /does not match the roster/);

  // The page's own path: picker, packing, and the companion's opening rows.
  const picker = buildableAlliances(alliancesForPicker(data));
  assert.ok(picker.some(a => a.alliance === 'Ursus'));
  const guideWire = packStrongholdGuide({ data, picker });
  const reference = restorePageProps({ restorePageProps: restoreStrongholdGuide }, JSON.parse(JSON.stringify(guideWire)));
  assert.deepEqual(reference.data.modes, data.modes);
  assert.deepEqual(reference.data.bosses, data.bosses);
  const packed = packStrongholdCompanion({ data, picker });
  const restored = restoreStrongholdPage(JSON.parse(JSON.stringify(packed))) as StrongholdCompanionProps;
  assert.equal(restored.data.operators.length, data.operators.length);
  assert.deepEqual(restored.data.season, season);
  assert.ok(!('modes' in restored.data) && !('hp_by_mode' in restored.data.bosses[0]) && !('round_by_mode' in restored.data.bosses[0]));
  assert.deepEqual(restored.data.alliances.map(a => a.noStack), data.alliances.map(a => a.noStack));
  assert.deepEqual(stackBands(restored.data), derived.bands);
  assert.deepEqual(restored.data.items.map(i => [i.gameId, i.alliance, i.can_give_bond]),
    data.items.map(i => [i.gameId, i.alliance, i.can_give_bond]));
  assert.deepEqual(restored.data.strategies.map(s => [s.leader, s.alliances, s.inactive_modes]),
    data.strategies.map(s => [s.leader, s.alliances, s.inactive_modes]));
  for (const band of derived.bands) {
    const rows = openingFor({ data: restored.data, band, chosen: ['Ursus'] });
    assert.deepEqual([rows.rows.length, rows.fallback.length, rows.blocks.length], [band.picks.length, 0, 0]);
  }
});

test('published ID art wins after renames and absent art preserves Isomorph pairing', () => {
  assert.match(strongholdIcon('alliance-icons', 'Yan') ?? '', /^\/alliance-icons\/yan\.webp/);
  assert.equal(strongholdIcon('alliance-icons', '../yan'), null);
  assert.equal(strongholdIcon('stronghold-types', 'unpublished_test_id'), null);
  const item = { gameId: ISOMORPH_ITEM.Resilient, icon: null, name: 'Renamed' };
  assert.equal(isomorphItem([item], 'Resilient'), item);
});

test('run and launch keys preserve Alliance saves and isolate Regulation', () => {
  const alliance = runKeys('act2autochess');
  assert.deepEqual(runKeys(undefined), alliance);
  assert.deepEqual(alliance, { run: 'gm-co-run', got: 'gm-co-got', live: 'gm-co-live' });
  for (const key of Object.values(runKeys('act3autochess'))) assert.ok(!Object.values(alliance).includes(key));
});

test('equipment grants use every matching item and never fill a gap from an older season', () => {
  const items = [
    { gameId: 'acarm041', alliance: 'Victoria' }, { gameId: 'acarm045', alliance: 'Victoria' },
    { gameId: 'acarm057', alliance: 'Ursus' },
  ];
  assert.deepEqual(isomorphItems(items, 'Victoria', false), items.slice(0, 2));
  assert.deepEqual(isomorphItems(items, 'Ursus', false), [items[2]]);
  assert.deepEqual(isomorphItems(items, 'Laterano', false), []);
  assert.deepEqual(isomorphItems([{ gameId: 'acarm057' }], 'Laterano', false), []);
});

test('Regulation choices and strategy restrictions reflect the current roster', { skip: !hasNext }, () => {
  const data = strongholdData('next');
  const names = new Set(data.operators.map(op => foldName(op.operator)));
  assert.equal(names.size, data.operators.length);
  assert.ok(!names.has(''));
  assert.notEqual(foldName('Ольга'), foldName('Тоска'));
  assert.equal(foldName('Młynar'), 'mlynar');
  assert.equal(rosterNudge(data, 'Paganini'), null);
  assert.deepEqual(rosterNudge(data, 'Zima the Raging Tide')?.favours, ['Ursus']);
  const exclusions = data.strategies.map(s => strategyRestriction(s.inactive_modes));
  assert.equal(exclusions.filter(key => key === 'strategy.teamOnly').length, 1);
  assert.equal(exclusions.filter(key => key === 'strategy.noExpress').length, 29);
  assert.equal(strategyRestriction(data.strategies.find(s => s.leader === 'Sankta Miksaparato')?.inactive_modes), 'strategy.teamOnly');
  const copiers = rosterCopiers(data.operators);
  assert.ok(copiers.some(c => c.operator === 'Amiya' && c.does === 'inBattle'));
  assert.ok(copiers.every(c => data.operators.some(op => c.reads(op)) && c.operator !== 'Civilight Eterna'));
  const borrows = rosterBorrows(data, ['Ursus'], []);
  assert.ok(borrows.some(op => op.operator === 'Hellagur'));
  const restricted = rosterBorrows(data, ['Ursus'], ['Marvel', 'Kazimierz', 'Raid']);
  assert.ok(restricted.some(op => op.operator === 'Zima the Raging Tide'), 'Zima still belongs to Ursus');
  assert.ok(restricted.some(op => op.operator === 'Flametail'), 'Flametail still shares Swift');
  assert.ok(!restricted.some(op => op.operator === 'Blemishine'), 'both Kazimierz and Raid are restricted');
  assert.ok(borrows[0].alliances.includes('Ursus'));
  assert.ok(borrows.every(op => op.icon?.startsWith('/six-star-icons/')));
  assert.deepEqual(rosterBorrows(data, ['Ursus'], ['Ursus']), []);
  assert.ok(sharedAddons(data, 'Ursus', []).includes('Swift'));
  assert.ok(!sharedAddons(data, 'Ursus', ['Swift']).includes('Swift'));
  const bands = stackBands(data);
  const swift = stackSuggestions(bands, [], ['Swift']);
  assert.ok(swift.has('Caleido') && !swift.has('Nearl the Radiant Knight'));
  assert.ok(!swift.has('Quercus') && !swift.has('Silence the Paradigmatic') && !swift.has('Civilight Eterna'));
  assert.ok(!stackSuggestions(bands, ['Swift'], ['Swift']).has('Caleido'));
  assert.ok(stackSuggestions(bands, [], ['Yan']).has('Bison'));
  assert.ok(!stackSuggestions(bands, ['Yan'], ['Yan']).has('Bison'));
  assert.equal(stackSuggestions(bands, [], ['Harmony']).size, 0);
  assert.ok(stackSuggestions(bands, [], ['Raid']).has('Nearl the Radiant Knight'));
  const ursus = stackSuggestions(bands, [], ['Ursus']);
  assert.ok(!ursus.has('Nearl the Radiant Knight') && !ursus.has('Caleido') && ursus.has('Civilight Eterna'));
  assert.ok(ursus.has('Leto') && !ursus.has('Viy') && !ursus.has('Thorns'));
  assert.ok(stackSuggestions(bands, [], ['Iberia']).has('Thorns'));
  assert.ok(!stackSuggestions(bands, ['Ursus'], []).has('Leto'));
});

test('non-stacking alliances are never targets, even for a grant to all active alliances', { skip: !hasNext }, () => {
  const data = strongholdData('next');
  // Include explicit flags even when testing an older fixture.
  const fixed = ['Harmony', 'Solo', 'Assist Operator', 'Elite'];
  for (const a of data.alliances) if (fixed.includes(a.alliance)) a.noStack = true;
  const op = data.operators[0];
  data.operators.push({ ...op, operator: 'Global grant', stacks: [{ n: 1, targets: ['all-active'], trigger: 'battle', cadence: 'battle' }] });
  data.operators.push({ ...op, operator: 'Add-on grant', stacks: [{ n: 1, targets: ['addon'], trigger: 'battle', cadence: 'battle' }] });
  const bands = stackBands(data);
  for (const a of fixed) assert.equal(stackSuggestions(bands, [], [a]).size, 0);
  assert.ok(stackSuggestions(bands, [], ['Raid']).has('Global grant'));
  assert.ok(stackSuggestions(bands, [], ['Raid']).has('Add-on grant'));
  assert.ok(!stackSuggestions(bands, [], ['Ursus']).has('Add-on grant'));
});

test('Harmony activates once and only for represented cores, including equipped pairs', () => {
  const picker = alliancesForPicker(strongholdData('current'));
  const counts = new Map([['Victoria', 2], ['Aid', 2]]);
  assert.equal(harmonyCores(picker, counts, {}, []).size, 0);
  counts.set('Harmony', 1);
  assert.deepEqual(harmonyCores(picker, counts, { Yan: 1 }, []), new Set(['Victoria', 'Yan']));
  assert.deepEqual(harmonyCores(picker, counts, { Yan: 1 }, ['Victoria']), new Set(['Yan']));
  assert.equal(harmonyCores(picker, counts, {}, ['Harmony']).size, 0);
});
