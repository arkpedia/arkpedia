import assert from 'node:assert/strict';
import test from 'node:test';
import { community, guideApplies, guideNotes, openingTeams, rankedFit } from '../../lib/is-planner/guideNotes';
import { teamPlan, combinations, beneficiaries } from '../../lib/is-planner/teamPlan';
import { offerKey, readLiveOffers } from '../../lib/is-planner/liveOffers';
import { openings, budget, sales, rewardFit, recruitFit, voucherFit, vouchers } from '../../lib/is-planner/advice';
import { routeStatus } from '../../lib/is-planner/guide';
import { recruitment, type SquadOperator } from '../../lib/is-planner/squad';
import { operatorDrawer, readOperators } from '../../lib/is-planner/visionSquad';
import { titleVariant } from '../../lib/is-planner/visionVariant';
import { collectHits } from '../../lib/is-planner/inventory';
import type { Frame } from '../../lib/is-planner/mapCapture';

const frame = (): Frame => ({ width: 960, height: 540, data: new Uint8ClampedArray(960 * 540 * 4) });
function rect(f: Frame, x: number, y: number, w: number, h: number, rgb: number[]) {
  for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) f.data.set([...rgb, 255], 4 * (v * f.width + u));
}
const op = (name: string, profession: string, branch?: string): SquadOperator =>
  ({ id: name, name, profession, rarity: 3, branch, portraits: [] });

test('opening and ending tips have explicit scope and training needs an eligible Medic', () => {
  const [start] = guideNotes('', 'Mechanist', true);
  assert.equal(guideApplies(start, 1), true);
  assert.equal(guideApplies(start, 3), false);
  const [end] = guideNotes('', 'Mizuki', true);
  assert.equal(guideApplies(end, 3, 'ro6_ending_3'), false);
  assert.equal(guideApplies(end, 3, 'ro6_ending_2'), true);
  const book = { id: 'rogue_6_relic_assign_6', name: 'Training' };
  assert.match(rewardFit(book, [op('Ukusik', 'Medic')], []).label, /Ukusik/);
  const red = community('rogue_6_relic_cargo_2', '', false, { floor: 1 });
  assert.deepEqual(red.regions, ['CN', 'Global', 'JP', 'KR']);
  assert.deepEqual(red.active.map(note => note.source), ['cn', 'en', 'wiki', 'kw']);
});

test('Puppet checks specific control skills in both directions and damage choices use team context', () => {
  const puppet = { id: 'rogue_6_relic_legacy_115', name: 'Puppet' };
  const binder = { ...op('Tragodia', 'Supporter'), controlSkills: ['S1'] };
  assert.match(rewardFit(puppet, [binder], []).label, /Tragodia S1/);
  assert.deepEqual(recruitFit(binder, [binder], [], [puppet]).buffs, [puppet]);
  const team = [op('Click', 'Caster'), op('May', 'Sniper')];
  const damage = (effect: string) => rewardFit({ id: effect, name: effect, description: 'All enemies take ' + effect }, team, []);
  assert.ok(damage('+30% Arts damage').rank > damage('+15% Physical damage').rank);
});

test('first-hit choices follow tracked attackers and stay tied without evidence', () => {
  const fit = (n: number, team: SquadOperator[]) =>
    rewardFit({ id: 'rogue_6_relic_fight_' + n, name: 'Choice' }, team, []).rank;
  const high = [{ ...op('May', 'Sniper'), position: 'Ranged' }];
  const low = [{ ...op('SilverAsh', 'Guard'), position: 'Melee' }];
  assert.ok(fit(1, high) > fit(2, high));
  assert.ok(fit(2, low) > fit(1, low));
  assert.equal(fit(1, []), fit(2, []));
  assert.equal(fit(1, [{ ...op('Ansel', 'Medic'), position: 'Ranged' }]), fit(1, []));
});

test('recruitment filters the voucher and accounts for role overlap and recruited picks', () => {
  const roster = [op('Spot', 'Defender', 'Guardian'), op('May', 'Sniper', 'Marksman'), op('Ansel', 'Medic'),
    op('Kroos', 'Sniper', 'Marksman'), op('Steward', 'Caster'), op('Cuora', 'Defender')];
  const guide = recruitment(roster, ['Spot', 'May']);
  assert.equal(guide[0].need, 'Arts damage');
  assert.ok(guide.find(row => row.need === 'Healing')?.covered);
  assert.ok(guide.find(row => row.need === 'Lane holding')?.covered);
  const picks = recruitment(roster, ['May'], 'Sniper').flatMap(row => row.picks.map(item => item.name));
  assert.deepEqual(picks, ['Kroos']);
});

test('offer advice prioritizes route conflicts and separates price, ownership and class benefits', () => {
  const team = [op('May', 'Sniper', 'Marksman')];
  const item = { id: 'boost', name: 'Boost', description: 'Sniper Operators have +70 ASPD' };
  assert.equal(rewardFit(item, team, []).label, 'Class match · May');
  assert.equal(rewardFit(item, team, ['boost']).label, 'Already owned');
  const route = routeStatus({ id: 'route', name: 'Reboot', steps: ['avoid'], source: '',
    stepItems: [[{ id: item.id, kind: 'avoid', how: '' }]] }, [], []);
  assert.equal(rewardFit(item, team, [], route).label, 'Avoid for Reboot');
  assert.equal(rewardFit({ id: 'rogue_6_relic_final_3', name: 'Pulsating Beacon' }, [], []).rank, -1);
  const fit = recruitFit(team[0], team, [], [item]);
  assert.deepEqual(fit.buffs, [item]);
  assert.ok(fit.needs.includes('Anti-air'));
  assert.equal(budget('2', '3', 'Hope'), 'Short by 1 Hope');
  assert.equal(budget('2', '0', 'Hope'), '2 Hope left');
  assert.equal(budget('', '0', 'Hope'), '');
  const moss = { id: 'rogue_6_scrap_G_08', name: 'Withered Mossball' };
  assert.deepEqual(sales([item, moss], { [moss.id]: 2 }).map(row => row.count), [2]);
});

test('class voucher advice uses the tracked team and does not assume a recruit', () => {
  const pool = [op('May', 'Sniper', 'Marksman'), op('Ansel', 'Medic')];
  assert.equal(vouchers.length, 8);
  assert.match(voucherFit('Sniper', pool, []).label, /Anti-air/);
  assert.match(voucherFit('Sniper', pool, ['May']).label, /promotion eligibility · May/);
  assert.match(voucherFit('Supporter', pool, ['May']).label, /conserving/);
});

test('EN recruitment sets have only the available voucher combinations', () => {
  assert.deepEqual(openings.map(row => row.classes.join('/')), [
    'Vanguard/Sniper/Specialist', 'Defender/Caster/Sniper', 'Guard/Supporter/Medic',
    'Vanguard/Supporter/Specialist', 'Defender/Caster/Medic', '',
  ]);
});

test('the recruitment screen uses a separate portrait offset and never populates owned operators', () => {
  const f = frame();
  const portrait = Buffer.alloc(400);
  const gold = [170, 105, 10];
  rect(f, 300, 14, 72, 17, gold);
  rect(f, 814, 496, 125, 30, [0, 110, 164]);
  for (let i = 0; i < 100; i++) {
    const rgb = [i * 67 % 255, i * 13 % 255, i * 7 % 255];
    portrait.set([...rgb, 255], 4 * i);
    rect(f, 327 + (i % 10) * 7, 89 + Math.floor(i / 10) * 7, 7, 7, rgb);
  }
  const units = [{ ...op('Ines', 'Vanguard'), portraits: [portrait.toString('base64')] }];
  assert.equal(readLiveOffers(f, units), undefined);
  rect(f, 413, 127, 25, 12, gold);
  assert.deepEqual(readLiveOffers(f, units), { mode: 'Recruit', ids: ['Ines'], ambiguous: 0 });
  assert.deepEqual(readOperators(f, units), []);
  rect(f, 650, 127, 25, 12, gold);
  assert.deepEqual(readLiveOffers(f, units), { mode: 'Recruit', ids: ['Ines'], slots: ['Ines', null], ambiguous: 1 });
});

test('a portrait needs squad or battle cues for passive tracking and two distinct identities cannot tie', () => {
  const f = frame();
  const portrait = Buffer.alloc(400);
  for (let i = 0; i < 100; i++) {
    const rgb = [i * 67 % 255, i * 13 % 255, i * 7 % 255];
    portrait.set([...rgb, 255], 4 * i);
    rect(f, 880 + (i % 10) * 8, 459 + Math.floor(i / 10) * 8, 8, 8, rgb);
  }
  const unit = { ...op('Kroos', 'Sniper'), portraits: [portrait.toString('base64')] };
  assert.deepEqual(readOperators(f, [unit]), []);
  rect(f, 900, 30, 20, 12, [255, 255, 255]);
  rect(f, 830, 22, 15, 10, [255, 255, 255]);
  rect(f, 505, 18, 12, 10, [0, 175, 255]);
  assert.deepEqual(readOperators(f, [unit]), [{ kind: 'operator', id: 'Kroos' }]);
  assert.deepEqual(readOperators(f, [unit, { ...unit, id: 'Other' }]), []);
  assert.deepEqual(readOperators(f, [unit], false, true), []);
  rect(f, 900, 458, 19, 18, [255, 255, 255]);
  rect(f, 904, 459, 4, 12, [20, 20, 20]);
  rect(f, 920, 458, 20, 17, [20, 20, 20]);
  rect(f, 924, 462, 3, 11, [255, 255, 255]);
  assert.deepEqual(readOperators(f, [unit], false, true), [{ kind: 'operator', id: 'Kroos' }]);
  rect(f, 900, 30, 20, 12, [40, 40, 40]);
  assert.deepEqual(readOperators(f, [unit], false, true), []);
});

test('the white Operator button on a dark map is not an open drawer', () => {
  const f = frame();
  const white = [244, 244, 244];
  rect(f, 731, 499, 9, 13, white);
  rect(f, 725, 520, 22, 5, white);
  assert.equal(operatorDrawer(f), false);
  rect(f, 0, 45, 231, 165, white);
  rect(f, 0, 238, 231, 235, white);
  assert.equal(operatorDrawer(f), true);
  rect(f, 155, 494, 340, 36, white);
  assert.equal(operatorDrawer(f), true);
});

test('expanded card distinguishes an intact base title from a Greek suffix or cropped name', () => {
  const id = 'rogue_6_relic_legacy_27', variants = [id, id + '_a', id + '_b', id + '_c'];
  for (const [index, top, h] of [[0, 0, 0], [1, 58, 12], [2, 53, 22], [3, 58, 17]]) {
    const f = frame(), green = [72, 210, 149];
    rect(f, 175, 53, 183, 17, green);
    if (index) {
      rect(f, 364, 63, 6, 2, green);
      rect(f, 377, top, 10, h, green);
    }
    assert.equal(titleVariant(f, 100, 105, 100, variants), variants[index]);
    rect(f, 295, 50, 110, 35, [0, 0, 0]);
    assert.equal(titleVariant(f, 100, 105, 100, variants), undefined);
  }
  const base = { kind: 'collectible' as const, id, variants, suggested: id };
  const beta = { ...base, suggested: variants[2] };
  assert.equal(collectHits([], [base], [beta])[0].suggested, undefined);
  assert.equal(collectHits([], [beta], [beta])[0].suggested, variants[2]);
});

test('the offer key keeps screen order, unknown slots and trader context', () => {
  const view = { mode: 'Rewards' as const, ids: ['a', 'b'], ambiguous: 0 };
  assert.notEqual(offerKey(view), offerKey({ ...view, ids: ['b', 'a'] }));
  assert.notEqual(offerKey(view), offerKey({ ...view, mode: 'Shop' }));
  assert.notEqual(offerKey({ ...view, slots: [null, 'a'] }), offerKey({ ...view, slots: ['a', null] }));
  assert.equal(readLiveOffers(frame(), [], [], true), undefined);
});

test('ending roles use substitutes, allow overlapping utility and require a second healer', () => {
  const team = [op('Ines', 'Vanguard'), op('Ptilopsis', 'Medic', 'Multi-target Medic'), op('Yu', 'Defender'),
    op('Purestream', 'Medic', 'Therapist'), op('Exusiai', 'Sniper', 'Marksman'), op('May', 'Sniper', 'Marksman')];
  const owned = ['Ines', 'Ptilopsis', 'Yu', 'Exusiai'];
  const plan = teamPlan(team, owned, 'ro6_ending_3');
  assert.equal(plan.slots.find(row => row.role === 'Group healing')?.member, undefined);
  assert.equal(plan.slots.filter(row => row.member?.name === 'Ines').length, 2);
  const air = plan.slots.find(row => row.role === 'Anti-air');
  assert.equal(air?.member?.name, 'Exusiai');
  assert.equal(air?.options[0].name, 'May');
  assert.equal(teamPlan(team, [...owned, 'Purestream'], 'ro6_ending_2').slots.filter(row => row.member?.profession === 'Medic').length, 2);
  assert.equal(teamPlan(team, owned, 'ro6_ending_1').slots[0].member?.name, 'Yu');
});

test('collectible interactions work in both directions and never pair an item with itself', () => {
  const puppet = { id: 'rogue_6_relic_legacy_115', name: 'Puppet' };
  const bomb = { id: 'rogue_6_relic_fight_17', name: 'Ground Bomb' };
  assert.equal(combinations(puppet, [puppet, bomb])[0].other, bomb);
  assert.equal(combinations(bomb, [puppet])[0].other, puppet);
  const caster = { ...op('Click', 'Caster'), controlSkills: ['S2'] };
  assert.deepEqual(beneficiaries(puppet, [caster, op('May', 'Sniper')]), [caster]);
});

test('guide tiers drive ordering within eligibility, while route items have priority', () => {
  const run = { floor: 3 };
  const priority = community('', 'Mechanist', true, run);
  const backup = community('', 'Shaw', true, run);
  const uncovered = community('', 'Ansel', true, run);
  assert.equal(priority.tier, 'Priority');
  assert.equal(priority.confidence, 'Cross-region');
  assert.ok(rankedFit(1, priority) > rankedFit(9, backup));
  assert.ok(rankedFit(1, backup) > rankedFit(20, uncovered));
  assert.equal(rankedFit(-1, priority), -1);
  assert.equal(rankedFit(0, priority), 0);
  assert.ok(rankedFit(4, uncovered, true) > rankedFit(10, priority));
  const reserve = community('rogue_6_relic_legacy_59', '', false, { floor: 1, shopping: true, squad: 'Supertrader Squad' });
  assert.equal(reserve.tier, 'Mixed');
  assert.equal(rankedFit(4, reserve), rankedFit(4, uncovered));
  const later = community('rogue_6_relic_legacy_59', '', false, { floor: 2, shopping: true, squad: 'Supertrader Squad' });
  assert.equal(rankedFit(4, later), 0);
  assert.equal(community('rogue_6_relic_legacy_59', '', false, { floor: 1, squad: 'Supertrader Squad' }).tier, 'Arkpedia');
});

test('conflicting regions stay visible, background notes cannot promote an offer', () => {
  const mixed = community('rogue_6_scrap_G_06', '', false, { floor: 2 });
  assert.equal(mixed.tier, 'Mixed');
  assert.equal(mixed.active.length, 3);
  const background = community('', 'Shirayuki', true, { floor: 2 });
  assert.equal(background.tier, 'Arkpedia');
  assert.equal(rankedFit(2, mixed), rankedFit(2, background));
  assert.equal(community('', 'Ines', true, { floor: 2, ending: 'ro6_ending_3' }).tier, 'Priority');
  assert.equal(community('rogue_6_relic_assign_6', '', false, { floor: 3, team: ['Nowell'] }).tier, 'Priority');
  assert.equal(community('rogue_6_relic_assign_6', '', false, { floor: 3, team: [] }).tier, 'Arkpedia');
});

test('D15 ranged picks depend on difficulty, ending and squad, including when unset', () => {
  const run = { floor: 2, difficulty: 15, ending: 'ro6_ending_2', squad: 'Tactical Ranged Squad' };
  assert.equal(community('', 'Archetto', true, run).tier, 'Priority');
  for (const change of [{ difficulty: undefined }, { difficulty: 14 }, { ending: 'ro6_ending_3' }, { ending: '' }, { squad: '' }]) {
    assert.equal(community('', 'Archetto', true, { ...run, ...change }).tier, 'Arkpedia');
  }
  assert.equal(community('', 'Mizuki', true, run).confidence, 'Cross-region');
});

test('boss lists, team synergies and guide categories respect their scope', () => {
  const boss = { floor: 5, difficulty: 15, ending: 'ro6_ending_3' };
  assert.equal(community('', 'Thumpy', true, boss).tier, 'Priority');
  assert.equal(community('', 'Thumpy', true, { ...boss, difficulty: 14 }).tier, 'Arkpedia');
  assert.equal(community('', 'Thumpy', true, { ...boss, ending: 'ro6_ending_1' }).tier, 'Arkpedia');
  const effect = community('rogue_6_relic_legacy_27_b', '', false, boss);
  assert.equal(effect.tier, 'Effect match');
  assert.deepEqual(effect.regions, []);
  assert.equal(rankedFit(0, effect), 0);
  assert.equal(community('rogue_6_relic_legacy_27_b', '', false, { floor: 2 }).tier, 'Arkpedia');
  const assault = { ...boss, squad: 'Tactical Assault Squad', team: ['Qiubai', 'Mantra'] };
  const refund = community('rogue_6_relic_fight_28', '', false, assault);
  assert.deepEqual(refund.regions, ['CN']);
  assert.equal(refund.active.length, 2);
  assert.equal(community('rogue_6_relic_fight_28', '', false, { ...assault, squad: '' }).tier, 'Effect match');
  assert.equal(community('', 'Hoederer', true, boss).tier, 'Arkpedia');
  assert.equal(community('', 'Hoederer', true, assault).tier, 'Consider');
});

test('team-based source notes require the exact operator, class or alternate form', () => {
  const context = { floor: 3, team: ['Wang'], professions: ['Specialist'] };
  const crown = 'rogue_6_relic_fight_1';
  assert.equal(community(crown, '', false, context).tier, 'Priority');
  assert.deepEqual(community(crown, '', false, context).regions, ['CN', 'KR']);
  const hand = 'rogue_6_relic_hand_1';
  assert.equal(community(hand, '', false, context).tier, 'Arkpedia');
  assert.equal(community(hand, '', false, { floor: 3, branches: ['Strategist'] }).tier, 'Priority');
  assert.equal(community('rogue_6_relic_book_1', '', false, { floor: 3, branches: ['Pioneer'], owned: [hand] }).tier, 'Consider');
  assert.equal(community(crown, '', false, { floor: 3 }).tier, 'Arkpedia');
  assert.equal(community('rogue_6_relic_assign_7', '', false, context).tier, 'Consider');
  assert.equal(community('rogue_6_relic_assign_5', '', false, context).tier, 'Arkpedia');
  assert.equal(community('rogue_6_relic_fight_7', '', false, { floor: 3, team: ['Orchid'] }).tier, 'Arkpedia');
  assert.equal(community('', 'Cuora', true, context).tier, 'Arkpedia');
  assert.equal(community('', 'Eyjafjalla the Hvít Aska', true, { ...context, ending: 'ro6_ending_2' }).tier, 'Consider');
});

test('community openers only reference fixed starting sets and have three distinct operators', () => {
  for (const row of openingTeams) {
    assert.equal(openings.find(o => o.name === row.set)?.classes.length, 3);
    assert.equal(new Set(row.names).size, 3);
  }
});

test('run-specific guide combinations need the matching recruit or Part', () => {
  const run = { floor: 2 };
  const moss = { id: 'rogue_6_scrap_G_07', name: 'Multiplying Moss' };
  const wood = { id: 'rogue_6_scrap_G_09', name: 'Entangled Wood' };
  assert.equal(community(moss.id, moss.name, false, run).tier, 'Mixed');
  const combined = community(moss.id, moss.name, false, { ...run, materials: { [wood.id]: 1 } });
  assert.equal(combined.tier, 'Mixed');
  assert.ok(combined.active.some(n => n.when === 'withWood' && n.tier === 'Priority'));
  assert.match(combinations(moss, [wood])[0].reason, /Mossballs/);
  assert.equal(community('', 'Gnosis', true, { ...run, team: ['SilverAsh'] }).tier, 'Consider');
  assert.equal(community('', 'Gnosis', true, { ...run, team: ['SilverAsh the Reignfrost'] }).tier, 'Priority');
});
