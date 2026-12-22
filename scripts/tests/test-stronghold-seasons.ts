import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import opening from '../../data/stronghold-opening.json';
import playbook from '../../data/stronghold-playbook.json';
import { alliancesForPicker, strongholdData, strongholdSeason, strongholdSet, strongholdIcon } from '../../lib/gamemodes/stronghold';
import {
  ISOMORPH_ITEM, guideFits, isomorphItem, openingFor, seasonOpening, type OpeningGuide,
} from '../../lib/gamemodes/strongholdOpening';
import { packStrongholdCompanion, restoreStrongholdPage, type StrongholdCompanionProps } from '../../lib/gamemodes/strongholdPage';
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

  // The act2 guide does not fit: empty bands, one per tier, and no throw for the 45 operators gone.
  assert.equal(guideFits(guide, season), false);
  const empty = seasonOpening(data, guide, season);
  assert.deepEqual(empty.bands.map(b => b.tier), data.tiers);
  assert.ok(empty.bands.every(b => !b.picks.length && !b.blocks.length && !b.fallback.length));
  assert.equal(empty.advice, false, 'the companion\'s compiled advice stands down too');
  assert.doesNotThrow(() => seasonPlaybook(data, plans, season));
  // Checked as if it were this season's, the same guide would fail: the guard is what stands aside.
  assert.throws(() => seasonOpening(data, { season: 'act3autochess', bands: guide.bands }, season), /does not match the roster/);

  // The page's own path: picker, packing, and the companion's opening rows over empty bands.
  const picker = buildableAlliances(alliancesForPicker(data));
  assert.ok(picker.some(a => a.alliance === 'Ursus'));
  const packed = packStrongholdCompanion({ data, picker });
  const restored = restoreStrongholdPage(JSON.parse(JSON.stringify(packed))) as StrongholdCompanionProps;
  assert.equal(restored.data.operators.length, data.operators.length);
  for (const band of empty.bands) {
    const rows = openingFor({ data: restored.data, band, chosen: ['Ursus'] });
    assert.deepEqual([rows.rows.length, rows.fallback.length, rows.blocks.length], [0, 0, 0]);
  }
});

test('published ID art wins after renames and absent art preserves Isomorph pairing', () => {
  assert.match(strongholdIcon('alliance-icons', 'Yan') ?? '', /^\/alliance-icons\/yan\.webp/);
  assert.equal(strongholdIcon('alliance-icons', '../yan'), null);
  assert.equal(strongholdIcon('stronghold-types', 'unpublished_test_id'), null);
  const item = { gameId: ISOMORPH_ITEM.Resilient, icon: null, name: 'Renamed' };
  assert.equal(isomorphItem([item], 'Resilient'), item);
});
