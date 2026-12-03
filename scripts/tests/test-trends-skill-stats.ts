import test from 'node:test';
import assert from 'node:assert/strict';
import archive from '../../config/dps-profiles.json';
import { initialTarget, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import type { Owned } from '../../lib/planner/roster';
import { operatorDamageTypes, skillDamageTypes } from '../../lib/trends/damageTypes';
import { trendPoints, type Axis, type TrendsOperator } from '../../lib/trends/metrics';
import { applyStatChange, parseSkillBonuses, skillStatChanges } from '../../lib/trends/skillStats';

const roster = mergeCalculatorProfiles({
  version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {},
}, archive.operators as unknown as Profile[]);
const profile = (name: string) => roster.find(entry => entry.name === name)!;
const operator = (name: string): TrendsOperator => {
  const { branch, rarity } = profile(name);
  return { name, class: null, branch, rarity, releaseAt: '2020-01-16T16:00:00Z' };
};
const scenario = { x: 'rarity', skill: 'best', skillStats: true, target: initialTarget, enemies: 1, allies: 1, today: 0 } as const;
const read = (name: string, y: Axis, extra: Partial<Parameters<typeof trendPoints>[2]> = {}) =>
  trendPoints([operator(name)], roster, { ...scenario, y, ...extra })[0];

test('a skill bonus counts only when the description gives it to the operator using the skill', () => {
  const changes = (text: string, name = 'Tester') => skillStatChanges(text, name);
  assert.deepEqual(changes('DEF -70%; ATK +200%; Range expands; Attacks at most 6 targets simultaneously'),
    { def: { percent: -0.7, flat: 0 }, atk: { percent: 2, flat: 0 } });
  // A flat bonus after "attack target count" is still the operator's own.
  assert.deepEqual(changes('Immediately recover all HP; ATK +330%, attack range +2, attack target count +3 and Max HP +5000'),
    { atk: { percent: 3.3, flat: 0 }, hp: { percent: 0, flat: 5000 } });
  assert.deepEqual(changes('ATK +120%; Nearby allied Operators gain DEF +80%, Block +1 and status resistance'), { atk: { percent: 1.2, flat: 0 } });
  assert.deepEqual(changes('Deals half damage to enemies around the target and their RES -25% for 6 seconds'), {});
  assert.deepEqual(changes('For all enemies within range, DEF -60% and RES -30%'), {});
  assert.deepEqual(changes("Reinforcements DEF +60%, Block +1, Closure's ATK +80%, attacks 2 targets simultaneously", 'Closure'), { atk: { percent: 0.8, flat: 0 } });
  assert.deepEqual(changes('Active: Ling and her summons gain +100% ATK and +100% DEF', 'Ling'),
    { atk: { percent: 1, flat: 0 }, def: { percent: 1, flat: 0 } });
  assert.deepEqual(changes('This unit gains ASPD +100; Mon3tr gains ATK +90% and attacks all blocked enemies', "Kal'tsit"), {});
  assert.deepEqual(changes("All Tentacles' ATK and DEF +60%; Restores 70 HP per second", 'Deepcolor'), {});
  assert.deepEqual(changes("Sets up Deployable Shield to increase this unit's DEF by +300%; Attack Range reduces"), { def: { percent: 3, flat: 0 } });
  assert.deepEqual(changes('ATK interval increases, Block +1, ATK and DEF +120%, and attacks hit 3 times in a row'),
    { block: { percent: 0, flat: 1 }, atk: { percent: 1.2, flat: 0 }, def: { percent: 1.2, flat: 0 } });
  // The word "restores" holds no RES bonus, and a damage multiplier is not an ATK bonus.
  assert.deepEqual(changes('ATK +80%, each attack deals an additional 35% ATK as Arts damage, and restores +1 DP when defeating an enemy'), { atk: { percent: 0.8, flat: 0 } });
  assert.deepEqual(changes('Shoots 5 times in a row; Slight Attack Interval reduction; ATK increases to 110%'), {});
  assert.deepEqual(changes('Increases the ATK of next attack to 290%'), {});
});

test('bonuses that build up, stack or arrive later count at their stated maximum; chance and uncapped stacks do not', () => {
  const changes = (text: string, name = 'Tester') => skillStatChanges(text, name);
  assert.deepEqual(changes('Upon skill activation, ATK and DEF gradually increases to +80%, and attacks slice all enemies in front of this unit'),
    { atk: { percent: 0.8, flat: 0 }, def: { percent: 0.8, flat: 0 } });
  assert.deepEqual(changes('Attack Range expands and ATK gradually increases up to +280%'), { atk: { percent: 2.8, flat: 0 } });
  assert.deepEqual(changes('ASPD +60\nStarting from the second use of the skill, ATK +60%'), { atk: { percent: 0.6, flat: 0, assumes: ['later activation'] } });
  assert.deepEqual(changes("Each enemy defeated during these slashes will increase Amiya's ATK by +40% and RES by +20, stacking up to 3 times", 'Amiya (Guard)'),
    { atk: { percent: 1.2, flat: 0, assumes: ['max stacks'] }, res: { percent: 0, flat: 60, assumes: ['max stacks'] } });
  assert.deepEqual(changes('ATK +240%; After every attack, splash area expands and Pepe gets an additional +25% ATK, stacking up to 4 times', 'Pepe'), { atk: { percent: 3.4, flat: 0, assumes: ['max stacks'] } });
  assert.deepEqual(changes('For every attack taken, increases ATK by +30% (up to 10 times)'), { atk: { percent: 3, flat: 0, assumes: ['max stacks'] } });
  assert.deepEqual(changes('For every enemy hit, ATK +30% (up to 5 stacks), subsequent damage becomes True', 'Amiya (Medic)'), { atk: { percent: 1.5, flat: 0, assumes: ['max stacks'] } });
  assert.deepEqual(changes('every attack or release of stored charges grants ATK +15% and ASPD +8 (max 9 stacks) until skill ends'), { atk: { percent: 1.35, flat: 0, assumes: ['max stacks'] } });
  assert.deepEqual(changes('Gains 5 stacks of a buff that grants DEF +20% per stack // Buff stacks up to 5 times'), { def: { percent: 1, flat: 0, assumes: ['max stacks'] } });
  // A cap given as a value is the most the extra bonus reaches.
  assert.deepEqual(changes('ATK +60%, Attack range decreases; Gains an additional +20% ATK each time this skill is used (Up to a max of 60%)'), { atk: { percent: 1.2, flat: 0, assumes: ['max stacks'] } });
  // No stated maximum: the stacking part stays out and the base bonus stays in.
  assert.deepEqual(changes('ATK +100%, and deals a chain of five hammer blows, each blow dealing 240% ATK as Physical damage and granting an additional +30% ATK'), { atk: { percent: 1, flat: 0 } });
  assert.equal(parseSkillBonuses('each blow granting an additional +30% ATK', 'Tester')[0].excluded, 'uncapped');
  // Doubling at the second activation applies to stat bonuses, not to block count.
  assert.deepEqual(changes('Attack Range expands, ATK +60%, ASPD +25 // Upon the second activation of this skill and afterwards, this skill has unlimited duration, and its bonuses are twice the base amount'), { atk: { percent: 1.2, flat: 0, assumes: ['doubled'] } });
  assert.deepEqual(changes('Block count +1, gains Vigor effect of +45% ATK when over 50% HP; effect doubles when over 80% HP'),
    { block: { percent: 0, flat: 1 }, atk: { percent: 0.9, flat: 0, assumes: ['doubled'] } });
  // Conditions that are not stacks still do not count.
  assert.deepEqual(changes('Max HP +50%; if Elemental Injury is received while skill is active, ATK +100% until this skill ends'), { hp: { percent: 0.5, flat: 0 } });
  assert.deepEqual(changes('ATK +70%. ATK increases by an additional +50% against enemies with less than 50% HP'), { atk: { percent: 0.7, flat: 0 } });
  assert.deepEqual(changes('When skill is activated, ATK +60% and gain one of the following effects at random: ASPD +28; Gain +50% Physical Dodge and Block +1'), { atk: { percent: 0.6, flat: 0 } });
  assert.deepEqual(changes('ATK +75% for the next hit; The target\'s ATK -40% for 5 seconds'), {});
  const [own, ally] = parseSkillBonuses('ATK +50% // All allies within range DEF +100%', 'Shining');
  assert.deepEqual([own.excluded, ally.excluded], [undefined, 'others']);
  // Flat bonuses join the base value before the percentage applies.
  assert.equal(applyStatChange(1000, { percent: 0.5, flat: 200 }), 1800);
  assert.equal(applyStatChange(783, { percent: 0.9, flat: 0 }), 1487.7);
});

test('stat lists, block wording, summons, later activations and stronger modes follow the reviewed rules', () => {
  const changes = (text: string, name = 'Tester') => skillStatChanges(text, name);
  assert.deepEqual(changes('Range shortens; ATK & DEF +80%; Block +1; Attacks all blocked targets'),
    { atk: { percent: 0.8, flat: 0 }, def: { percent: 0.8, flat: 0 }, block: { percent: 0, flat: 1 } });
  assert.deepEqual(changes('ATK +80%, DEF +80%, Blocked enemies +1, attack all blocked enemies').block, { percent: 0, flat: 1 });
  assert.deepEqual(changes('Block count +1, gains Vigor effect of +45% ATK when over 50% HP'),
    { block: { percent: 0, flat: 1 }, atk: { percent: 0.45, flat: 0 } });
  // A penalty on the operator's target is not the operator's, even when the text names the operator.
  assert.deepEqual(changes('After deployment, ATK +70%, and the ATK of the target attacked by Waai Fu -40% for 3 seconds', 'Waai Fu'), { atk: { percent: 0.7, flat: 0 } });
  // "attacks all blocked enemies, ATK +260%" raises ATK and leaves block alone.
  assert.deepEqual(changes('Attack interval increases, attacks all blocked enemies, ATK +260%, Max HP +200%'),
    { atk: { percent: 2.6, flat: 0 }, hp: { percent: 2, flat: 0 } });
  // A summon named at the start of the sentence keeps the bonuses after the comma.
  assert.deepEqual(changes('Gradually gains 12 DP over the skill duration, ATK +80%; Cherry-3 stops attacking, gains Block +1 and DEF +140%', 'Mitm'),
    { atk: { percent: 0.8, flat: 0 } });
  assert.deepEqual(changes('Stops attacking, gains 40% Sanctuary, ATK gradually increases to +50%'), { atk: { percent: 0.5, flat: 0 } });
  assert.deepEqual(changes('Immediately loses 50% of current HP and gains a Barrier equal to 120% Max HP; ATK +170%, Block +1'),
    { atk: { percent: 1.7, flat: 0 }, block: { percent: 0, flat: 1 } });
  assert.deepEqual(changes('Passive: Summons may be deployed on Melee tiles // Active: Raidian and her summons gain DEF +80% and gain a Barrier', 'Raidian'),
    { def: { percent: 0.8, flat: 0 } });
  // Later activations and capped stacks count at their strongest.
  assert.deepEqual(changes('Healing target count +1 // From second activation and on: ATK +40%, and has unlimited duration', 'Haruka'), { atk: { percent: 0.4, flat: 0, assumes: ['later activation'] } });
  assert.deepEqual(changes('Attack Interval increases slightly, ATK +25% after every attack, stacks up to 4 times'), { atk: { percent: 1, flat: 0, assumes: ['max stacks'] } });
  // The target's HP can fall by 20% four times before it is gone.
  assert.deepEqual(changes("ATK +25% every time the HP of the target falls by 20%"), { atk: { percent: 1, flat: 0, assumes: ['max stacks'] } });
  // A stronger mode states the whole bonus, so it replaces the first figure instead of adding to it.
  assert.deepEqual(changes('ATK +70%, attack interval greatly reduced // Overload: ATK becomes +140%, gradually lose HP'), { atk: { percent: 1.4, flat: 0 } });
});

test('the reviewed roster cases read the corrected values', () => {
  const value = (name: string, axis: Axis) => { const point = read(name, axis); return [point.y.value, point.skill?.slot]; };
  assert.deepEqual(value('Grani', 'atk'), [993.6, 2]);
  assert.deepEqual(value('Mitm', 'def'), [read('Mitm', 'def', { skillStats: false }).y.value, undefined]);
  assert.deepEqual(value('Mitm', 'block'), [1, undefined]);
  assert.deepEqual(value('Astesia', 'block'), [2, 2]);
  assert.deepEqual(value('Fang the Fire-Sharpened', 'block'), [2, 2]);
  assert.deepEqual(value('Humus', 'block'), [3, 2]);
  assert.deepEqual(value('Horn', 'atk'), [2414.4, 3]);
  // Haruka's S3 (ATK +55%) still beats S2's later-activation +40%.
  assert.equal(read('Haruka', 'atk').skill?.slot, 3);
  // Kichisei's S1 reaches +100% at four stacks, above S2's +80%. Provence's S2 (+220%) beats S1's +100%.
  assert.deepEqual([read('Kichisei', 'atk').skill?.slot, read('Kichisei', 'atk').skill?.assumes], [1, ['max stacks']]);
  assert.equal(read('Provence', 'atk').skill?.slot, 2);
  // Thorns E2 Lv 90: 741 ATK. Destreza M3 doubles its ATK +60% from the second activation.
  const thorns = read('Thorns', 'atk');
  assert.deepEqual([thorns.y.value, thorns.plain?.y, thorns.skill?.slot, thorns.skill?.assumes], [1630.2, 741, 3, ['doubled']]);
  assert.deepEqual(read('Eyjafjalla', 'atk').skill?.assumes, []);
});

test('a bonus for a whole group counts when the operator belongs to it', () => {
  const zima = "Gradually gains 12 DP over the skill duration // All Vanguard Operators' ATK and DEF +60%; Gains 1 extra DP when killing an enemy";
  assert.deepEqual(skillStatChanges(zima, 'Zima', 'Vanguard'), { atk: { percent: 0.6, flat: 0 }, def: { percent: 0.6, flat: 0 } });
  // The same text does nothing for an operator of another class, or of an unknown one.
  assert.deepEqual(skillStatChanges(zima, 'Tester', 'Guard'), {});
  assert.deepEqual(skillStatChanges(zima, 'Tester'), {});
  // A group with a place is the allies there, not the caster: Nian's S3 gives her only ATK.
  assert.deepEqual(skillStatChanges('ATK +120%; Nearby allied Operators gain DEF +80%, Block +1 and status resistance', 'Nian', 'Defender'), { atk: { percent: 1.2, flat: 0 } });
  assert.deepEqual(skillStatChanges('ATK +50% // All allies within range DEF +100%', 'Shining', 'Medic'), { atk: { percent: 0.5, flat: 0 } });
  assert.deepEqual(skillStatChanges('ATK +70%; DP cost of all Defender and Supporter Operators in the Deployment Waiting Zone -1, and Max HP +15% (HP increase stacks up to 2 times)', 'Matsukiri', 'Defender'), { atk: { percent: 0.7, flat: 0 } });
  assert.deepEqual(skillStatChanges('All Operators gain ATK +20%', 'Tester'), { atk: { percent: 0.2, flat: 0 } });
  // On the roster: Zima (Vanguard) 2 ATK and DEF with S2, and Nian's DEF comes from her own S2.
  const vanguard = { ...operator('Zima'), class: 'Vanguard' };
  const [zimaDef] = trendPoints([vanguard], roster, { ...scenario, y: 'def' });
  assert.deepEqual([zimaDef.skill?.slot, zimaDef.y.value], [2, Math.round(zimaDef.plain!.y * 1.6 * 100) / 100]);
  const [nian] = trendPoints([{ ...operator('Nian'), class: 'Defender' }], roster, { ...scenario, y: 'def' });
  assert.deepEqual([nian.skill?.slot, nian.y.value], [2, 1830.8]);
});

test('skill stats use the build’s stat and the best skill at its rank', () => {
  // SilverAsh E2 Lv 90, full trust: 763 ATK and 447 DEF. Truesilver Slash M3: ATK +200%, DEF -70%.
  const atk = read('SilverAsh', 'atk');
  assert.deepEqual([atk.y.value, atk.plain?.y, atk.skill?.slot, atk.skill?.rank], [2289, 763, 3, 10]);
  // Rules of Survival M3 (DEF +100%) is the highest DEF, not Truesilver Slash.
  const def = read('SilverAsh', 'def');
  assert.deepEqual([def.y.value, def.plain?.y, def.skill?.slot], [894, 447, 2]);
  // Surtr E2 Lv 90: 772 ATK, 2916 HP. Twilight M3: ATK +330%, Max HP +5000.
  assert.deepEqual([read('Surtr', 'atk').y.value, read('Surtr', 'hp').y.value, read('Surtr', 'hp').skill?.slot], [3319.6, 7916, 3]);
  // Hoshiguma E2 Lv 90: 783 DEF, 490 ATK. Saw of Strength M3: DEF +90%, ATK +140%.
  assert.deepEqual([read('Hoshiguma', 'def').y.value, read('Hoshiguma', 'atk').y.value, read('Hoshiguma', 'def').skill?.slot], [1487.7, 1176, 3]);
  // Mudrock E2 Lv 90: 662 DEF, 882 ATK. DEF Up γ M3 (+100%) beats S3's DEF +80%; S3 gives ATK +140%.
  const mudrock = read('Mudrock', 'def');
  assert.deepEqual([mudrock.y.value, mudrock.skill?.slot, read('Mudrock', 'atk').y.value, read('Mudrock', 'atk').skill?.slot], [1324, 1, 2116.8, 3]);
  // Amiya's Chimera M3: ATK +230%, Max HP +100%.
  assert.deepEqual([read('Amiya', 'hp').y.value, read('Amiya', 'atk').y.value], [3360, 2250.6]);
  // Block count is a whole-number bonus.
  assert.deepEqual([read('Nian', 'block').y.value, read('Nian', 'block').skill?.slot], [4, 2]);
});

test('an operator whose skills do not raise the stat keeps its plain value and names no skill', () => {
  for (const [name, axis] of [['Saria', 'atk'], ['Saria', 'def'], ['SilverAsh', 'hp'], ['Exusiai', 'atk']] as const) {
    const point = read(name, axis);
    const plain = read(name, axis, { skillStats: false });
    assert.equal(point.y.value, plain.y.value, `${name} ${axis}`);
    assert.equal(point.skill, undefined);
    assert.equal(point.plain, undefined);
  }
  // A skill that lowers the stat never replaces the plain value: Bena's S1 halves Max HP.
  assert.equal(read('Bena', 'hp').skill, undefined);
});

test('both stat axes read the skill chosen by the Y axis, and the mode leaves other axes alone', () => {
  const both = read('SilverAsh', 'atk', { x: 'def' });
  assert.deepEqual([both.x.value, both.y.value, both.skill?.slot], [134.1, 2289, 3]);
  const swapped = read('SilverAsh', 'def', { x: 'atk' });
  assert.deepEqual([swapped.x.value, swapped.y.value, swapped.skill?.slot], [763, 894, 2]);
  // With a stat on X only, X chooses the skill.
  const onX = read('Surtr', 'rarity', { x: 'atk' });
  assert.deepEqual([onX.x.value, onX.y.value, onX.skill?.slot], [3319.6, 6, 3]);
  const interval = read('Eyjafjalla', 'interval');
  assert.deepEqual([interval.skill, interval.y.value], [undefined, read('Eyjafjalla', 'interval', { skillStats: false }).y.value]);
});

test('skill stats follow the build: promotion gates skills, and an imported skill level picks its rank', () => {
  const owned: Owned = { elite: 2, level: 90, potential: 1, trust: 100, skillLevel: 7, masteries: [0, 0, 0], modules: {} } as unknown as Owned;
  const sevens = read('SilverAsh', 'atk', { accountBuilds: { SilverAsh: owned } });
  const rankSeven = skillStatChanges(profile('SilverAsh').skills[2].archive!.descriptions[6], 'SilverAsh').atk!.percent;
  assert.equal(sevens.skill?.rank, 7);
  assert.equal(sevens.y.value, applyStatChange(763, { percent: rankSeven, flat: 0 }));
  assert.ok(sevens.y.value < 2289);
  // At Elite 1 Truesilver Slash is locked, so the ATK stays at its plain value.
  const eliteOne = read('SilverAsh', 'atk', { accountBuilds: { SilverAsh: { ...owned, elite: 1, level: 80 } } });
  assert.equal(eliteOne.skill, undefined);
});

test('every roster skill parses, and ATK bonuses agree with the calculator wherever it models one', () => {
  // The calculator reads "ATK +N%" from the same descriptions. Where both find a bonus they must agree.
  let compared = 0;
  for (const entry of deploymentAllies()) {
    for (const skill of entry.skills) {
      skill.ranks.forEach((rank, index) => {
        const mine = skillStatChanges(skill.archive!.descriptions[index], entry.name).atk?.percent;
        // The calculator hard-codes Młynar's trait and models Horn's S3 without Overload.
        const change = skillStatChanges(skill.archive!.descriptions[index], entry.name).atk;
        // Maximum stacks and doubled bonuses are this view's assumptions, not the calculator's.
        if (change?.assumes?.some(note => note !== 'later activation')) return;
        if (!rank.atk || !mine || entry.id === 'mlynr' || entry.name === 'Horn' && skill.slot === 3) return;
        compared++;
        assert.ok(Math.abs(mine - rank.atk) < 1e-9, `${entry.name} S${skill.slot} rank ${index + 1}: ${mine} vs ${rank.atk}`);
      });
    }
  }
  assert.ok(compared > 2000);
});

test('damage types combine the normal attack with what skills are described as dealing', () => {
  assert.deepEqual(skillDamageTypes('Deals 500% of ATK Physical damage and 500% of ATK Arts damage to at most 7 enemies'), ['Physical', 'Arts']);
  assert.deepEqual(skillDamageTypes('ATK +230%, Max HP +100%, Range expands, damage type changes to True'), ['True']);
  assert.deepEqual(skillDamageTypes('Dodges the next instance of Arts damage, and reduces Arts damage taken by -30% during the skill duration'), []);
  assert.deepEqual(skillDamageTypes('ATK +70%; 40% chance to resist Physical damage'), []);
  assert.deepEqual(skillDamageTypes("each heal giving the target a Barrier that absorbs Arts damage equal to 60% of Bassline's ATK"), []);
  // Reviewed calculator profiles carry no normal-attack type, so the roster's class decides it.
  const types = (name: string, role = {}) => [...operatorDamageTypes(role, profile(name))].sort();
  assert.deepEqual(types('SilverAsh'), ['Physical']);
  assert.deepEqual(types('Surtr'), ['Arts']);
  assert.deepEqual(types("Ch'en", { class: 'Guard', branch: 'Swordmaster' }), ['Arts', 'Physical']);
  assert.deepEqual(types('Amiya', { class: 'Caster', branch: 'Core Caster' }), ['Arts', 'True']);
  assert.deepEqual(types('Nian'), ['Arts', 'Physical']);
  // Phalanx Casters attack only during a skill, with Arts damage.
  assert.ok(operatorDamageTypes({ class: 'Caster', branch: 'Phalanx Caster' }, profile('Carnelian')).has('Arts'));
  assert.ok(operatorDamageTypes({ class: 'Caster', branch: 'Phalanx Caster' }, profile('Lin')).has('Arts'));
  assert.ok(operatorDamageTypes({}, profile('Lin')).has('Arts'));
  assert.deepEqual(types('Ptilopsis', { class: 'Medic', branch: 'Multi-target Medic' }), []);
  // Without a loaded profile the class and branch still give the normal attack.
  assert.deepEqual([...operatorDamageTypes({ class: 'Caster', branch: 'Core Caster' })], ['Arts']);
  assert.deepEqual([...operatorDamageTypes({ class: 'Medic', branch: 'Medic' })], []);
});
