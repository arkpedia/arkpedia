import assert from 'node:assert/strict';
import test from 'node:test';
import archive from '../../config/dps-profiles.json';
import projection from '../../config/dps-healing-extras.json';
import { calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { healingMeasures } from '../../lib/dps/healing';
import { inEnglish } from '../../lib/dps/strings';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const profiles = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
function sample(key: string, options?: Partial<Build>, res = 20) {
  const [id, slot] = key.split(':');
  const b = normalize({ ...createBuild(profiles.find(p => p.id === id)!, 1), stage: 0, skill: +slot, ...options });
  const r = calculate(b, { ...initialTarget, def: 400, res });
  const event = (label: string) => {
    const e = r.recoveryEffects.find(e => 'key' in e.note && e.note.key === 'recovery.' + label);
    assert.ok(e, key + ': ' + label);
    return e.amount;
  };
  return { ...r, b, event, ...r.healing && healingMeasures(b, r.healing, 1) };
}
function near(actual: number | null | undefined, expected: number) {
  assert.ok(actual != null && Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
}

test('HP shields and Arts barriers never inflate healing or Elemental Injury recovery', () => {
  const bass = sample('baslin:2');
  near(bass.event('bassline'), 941.4 * .6);
  near(bass.healingPerHeal, 941.4);
  assert.equal(bass.injuryBarrier, null);
  near(sample('tuye:1').event('shield'), 568 * 2);
  near(sample('shining:2').event('shield'), 610 * .5);
  const bird = sample('cgbird:2', { stage: 3 });
  near(bird.healingPerHeal, bird.atk * 1.05);
  near(bird.event('arts'), bird.atk * .9);
  assert.equal(sample('cgbird:2', { stage: 1, alternateModule: true }).healing?.cast?.targets, 4);
  const papyrus = sample('papyrs:1', { stage: 3, potential: 6 });
  near(papyrus.event('shield'), papyrus.atk * .29 * 2);
});

test('ordinary attacks, contact, Cinder, retaliation and reflected heals use post-RES packets once', () => {
  const reed = sample('reed2:2', { reedCinder: false });
  near(reed.event('fireball'), 600 * 2.4 * .8 * .5);
  near(reed.event('reed'), reed.event('fireball') * .5);
  near(reed.event('reedAttack'), 600 * .8 * .5);
  near(reed.healingPerHeal, 3 * reed.event('fireball'));
  const burn = sample('reed2:3', { stage: 3, potential: 6 }, 60);
  near(burn.event('reedBurn'), burn.atk * .6 * .4 * 1.32 * .6 * 1.05 * .65);
  near(burn.event('reedBurst'), burn.atk * 1.4 * .4 * 1.32 * .6 * 1.05);
  const vendela = sample('vendla:2', { stage: 3, potential: 6 });
  near(vendela.event('retaliate'), vendela.atk * .5 * .8 * .6 * 1.26);
  near(vendela.healingPerHeal, vendela.atk * .8 * .6);
});

test('HP loss, emergency triggers, and delayed heals stay separate from gross HP', () => {
  const warfarin = sample('bldsk:2', { healingAllyMaxHp: 5400 });
  near(warfarin.event('allyDrain'), 162);
  near(warfarin.healingPerHeal, warfarin.atk);
  near(sample('kalts:3').event('monster'), 5433 * .5);
  near(sample('haak:3').event('aakBase'), 2334 * .15 * 1.2);
  const tuye = sample('tuye:2', { stage: 3 });
  near(tuye.event('storage'), tuye.healingPerHeal! * 1.8);
  near(tuye.event('emergency'), tuye.healingPerHeal! * 3);
  const ulpian = sample('ulpia:2', { stage: 3 });
  near(ulpian.healingPerHeal, 260);
  near(ulpian.event('ulpianLow'), 350);
  for (const key of ['ascln:3', 'highmo:2', 'ulpia:2', 'makoto:1', 'oxi:2', 'pedro:2', 'necras:3'])
    assert.equal(sample(key).totalHealing, null, key);
});

test('healing window and direct heal are independent, including talent and module gates', () => {
  const w = sample('whispr:1');
  near(w.atk, 532);
  near(w.healingPerHeal, 691.6);
  near(w.hps, 31.92);
  near(w.totalHealing, 851.2);
  const m = sample('whispr:1', { stage: 3, potential: 6 });
  near(m.hps, m.atk * .1);
  const early = sample('whispr:1', { rank: 1, elite: 0 });
  near(early.totalHealing, early.healingPerHeal!);
  const cook = sample('sensi:2', { stage: 3 });
  near(cook.healingTiming?.first, 300);
  near(cook.totalHealing, cook.atk * (1.8 * 1.15 + 10 * .45));
  near(sample('sensi:1').healingTiming?.first, 90);
  const vulcan = sample('hpsts:1', { stage: 3 });
  near(vulcan.totalHealing, vulcan.healing!.openingHeal! + vulcan.hps! * 30);
  near(vulcan.healing!.openingHeal, vulcan.hps! / .09 * .6);
});

test('every projected skill and recovery talent renders finite values across module stages and potentials', () => {
  const ids = new Set([...Object.keys(projection.talents), ...Object.keys(projection.skills).map(key => key.split(':')[0])]);
  let rows = 0;
  for (const p of profiles.filter(p => ids.has(p.id))) {
    for (const skill of p.skills) {
      const base = { ...createBuild(p, 1), skill: skill.slot };
      const check = (options: Partial<Build>) => {
        const b = normalize({ ...base, ...options });
        const r = calculate(b, initialTarget);
        for (const e of r.recoveryEffects) {
          assert.ok(Number.isFinite(e.amount) && e.amount > 0, p.id);
          assert.doesNotMatch(inEnglish(e.note), /NaN|undefined|Infinity|\{/, p.id);
          assert.ok(r.note.includes(e.note), p.id + ' did not include recovery in the result');
          rows++;
        }
      };
      for (let rank = 1; rank <= skill.ranks.length; rank++) check({ stage: 0, rank });
      for (const [i, mod] of [p.module, p.alternateModule, p.thirdModule].entries()) {
        if (!mod) continue;
        for (const stage of [1, 2, 3]) for (const potential of [1, 2, 3, 4, 5, 6])
          check({ alternateModule: i === 1, thirdModule: i === 2, stage, potential });
      }
    }
  }
  assert.ok(rows > 3000);
});

test('Silence S2 counts ordinary casts independently of drone pulses and ground healing buffs', () => {
  const r = sample('silent:2', { includeCaster: true });
  near(r.totalHealing, 20 * 125 + 4 * 557);
  near(r.hps, 250 + 557 * 30 / 76);
  near(healingMeasures(r.b, r.healing!, 3).totalHealing, 3 * 20 * 125 + 4 * 557);
  const module = sample('silent:2', { includeCaster: true, moduleActive: true, stage: 3, potential: 6 });
  near(module.totalHealing, 20 * 125 + 5 * 581 * 1.15);
  near(module.healingPerHeal, 125);
});

test('Reed S2 shares Cinder history across independent ordinary hits and fireballs', () => {
  const r = sample('reed2:2', { includeCaster: true, reedContacts: 1 });
  const frames = [...Array.from({ length: 14 }, (_, i) => i * 45), ...Array.from({ length: 13 }, (_, i) => 13 + i * 48)];
  const total = frames.reduce((sum, f, i) => {
    const rolls = frames.filter(g => g <= f && g > f - 180).length;
    return sum + 600 * .8 * (i < 14 ? 2.4 : 1) * (1 + .3 * (1 - .7 ** rolls));
  }, 0);
  near(r.totalHealing, total * .5);
  const ordinary = r.effects.find(e => 'key' in e.label && e.label.key === 'effect.reedAttack')!;
  near(ordinary.activation?.count, 13);
  near(r.damage * 14 + ordinary.amount * 13, total);
  const two = sample('reed2:2', { includeCaster: true, reedContacts: 6, reedCinder: false });
  near(healingMeasures(two.b, two.healing!, 2).totalHealing, 600 * .8 * .5 * (6 * 2.4 * 14 + 13));
});

test('Shu squad and terrain bonuses stack for direct actions, independently of the sown aura', () => {
  near(sample('shu:1', { shuSquad: 2 }).healingPerHeal, 529 * 1.12 * 1.8);
  near(sample('shu:2', { shuSquad: 1 }).hps, 529 * 2.2 * 30 / 67 + 70 * 1.5);
  const r = sample('shu:3', { shuSquad: 3, shuEnemy: true });
  near(r.damage, 529 * 1.87 - 400);
  near(r.hps, 529 * 1.87 * 30 / 26 + 70);
  near(r.totalHealing, 529 * 1.87 * 35 + 70 * 30);
});

test('Kal’tsit S1 counts one unbuffed Mon3tr independently of the owner', () => {
  const r = sample('kalts:1', { targetCount: 5 });
  near(r.damage, 1402 - 400);
  near(r.timing?.count, 20);
  near(r.totalHealing, 490 * 14);
});

test('sustain and barriers follow the owner, module and potential, without mixing costs into gross healing', () => {
  near(sample('yu:3').event('yu'), 3633 * 2.1 * .015);
  near(sample('yu:3', { stage: 3, potential: 6, healingAllyMaxHp: 5000 }).event('yuAlly'), 100);
  near(sample('angel2:2').event('ammoSpent'), 2350 * .06);
  near(sample('angel2:2').event('ammoShield'), 2350 * 2.5);
  near(sample('angel2:2').event('drain'), 2350 * .01);
  near(sample('cathy:1').event('cathy'), 2680 * .2);
  near(sample('cathy:1', { stage: 3, potential: 6 }).event('cathy'), 2880 * .3);
  near(sample('judge:2').event('judge'), 4655 * .5);
  near(sample('zuole:3').event('zuoStrike'), 70 * 3);
  assert.ok(!sample('zuole:3').recoveryEffects.some(e => e.kind === 'self'));
  const tocka = sample('tocka:3');
  near(tocka.event('tocka'), tocka.atk * .8);
});

test('platform HP, self Arts costs and module-specific revival use separate recovery channels', () => {
  for (const platformLevel of [1, 2, 3]) {
    const r = sample('nasti:3', { platformLevel });
    near(r.hps, (4150 + (platformLevel - 1) * 1000) * .02);
  }
  const hit = sample('mortis:2', { stage: 3 });
  near(hit.event('mortis'), 20 * .7);
  assert.match(hit.note.map(n => inEnglish(n)).join(' '), /3 Necrosis/);
  const swire = sample('swire2:3', { stage: 3, alternateModule: true });
  assert.ok(swire.event('swireAdd') > 0);
});
