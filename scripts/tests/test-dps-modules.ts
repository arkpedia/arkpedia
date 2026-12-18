import { strict as assert } from 'node:assert';
import test from 'node:test';
import equipment from '../../config/dps-modules.json';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, type Build, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { archiveModuleEligible, moduleData } from '../../lib/dps/modules';
import { DPS_MODEL_TEXT, inEnglish } from '../../lib/dps/strings';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';

const roster = mergeCalculatorProfiles({ version: calculatorRosterVersion, operators: deploymentAllies(), enemyIcons: {} },
  archive.operators as unknown as Profile[]);
const target = { ...initialTarget, def: 350, res: 45 };
const zero = { ...initialTarget, def: 0, res: 0 };
function build(id: string, skill: number, code: string, stage = 3): Build {
  const p = roster.find(op => op.id === id)!;
  const i = [p.module, p.alternateModule, p.thirdModule].findIndex(mod => mod?.name.replace('Δ', 'D') === code);
  assert(i !== -1, id + ' ' + code);
  const b = { ...createBuild(p, 1), skill, stage, alternateModule: i === 1, thirdModule: i === 2 };
  assert(archiveModuleEligible(b));
  return b;
}
function near(a: number, expected: number) {
  assert(Math.abs(a - expected) < .00001, a + ' != ' + expected);
}

test('the selected stage replaces a talent at its own potential gate, separately from conditional ASPD', () => {
  const b = build('surtr', 3, 'AFT-X');
  for (const [stage, penetration] of [[1, 20], [2, 24], [3, 26]]) {
    for (const potential of [1, 4, 5, 6]) {
      const r = calculate({ ...b, potential, stage }, target);
      const enabled = calculate({ ...b, potential, stage, moduleActive: true }, target);
      near(r.damage, r.atk * (55 + penetration + (potential >= 5 ? 2 : 0)) / 100);
      near(enabled.damage, r.damage);
      assert(enabled.attackInterval < r.attackInterval);
    }
  }
  assert.equal(moduleData({ ...b, elite: 1 }), undefined);
  assert.equal(moduleData({ ...b, stage: 0 }), undefined);
  assert.equal(moduleData({ ...b, level: 1 }), undefined);
});

test('hidden and visible SIE-X talents retain distinct multipliers when both conditions apply', () => {
  const b = build('toddi', 1, 'SIE-X');
  for (const potential of [1, 5]) {
    const setup = { ...b, potential };
    const plain = calculate(setup, zero);
    const heavy = calculate({ ...setup, moduleActive: true }, zero);
    const sarkaz = calculate({ ...setup, moduleTalentActive: true }, zero);
    const both = calculate({ ...setup, moduleActive: true, moduleTalentActive: true }, zero);
    near(heavy.damage, plain.damage * 1.15);
    near(sarkaz.damage, plain.damage * (potential === 1 ? 1.65 : 1.7));
    near(both.damage, sarkaz.damage * 1.15);
  }
});

test('Lord Arts rider is mitigated separately, and extra ATK replaces the old aura once', () => {
  const r = calculate(build('svrash', 3, 'LOR-X'), { ...target, tier: 'Grunt' });
  near(r.atk, r.base * 3.25);
  near(r.components.Arts, r.atk * .1 * .55);
  near(r.components.Physical, r.atk - target.def);
});

test('Thorns converts venom to Elemental damage during Nervous Impairment and pauses injury', () => {
  const b = build('thorns', 3, 'LOR-D');
  const r = calculate(b, { ...target, injuryRes: 25 });
  near(r.components.Arts, 300 * .55 * r.attackInterval);
  near(r.injury, r.damage * .1 * .75);
  const burst = calculate(b, { ...target, burst: 'Nervous Impairment', elementalRes: 25 });
  near(burst.injury, 0);
  near(burst.components.Arts, 0);
  near(burst.components.Elemental, 300 * 2.5 * .75 * burst.attackInterval);
});

test('BOM-X adds a shockwave and Wis’adel’s blast encounters DEF separately', () => {
  const r = calculate(build('wisdel', 3, 'BOM-X'), target);
  const strike = (scale: number) => Math.max(.05 * r.atk * scale, r.atk * scale - target.def);
  near(r.damage, strike(2.2 * 1.25) + 2 * strike(1.1 * 1.25) + strike(1.75));
  assert.equal(r.strikes, 4);
});

test('incantation healing uses mitigated damage times both upgraded ratios', () => {
  const b = build('reed2', 1, 'INC-X');
  const r = calculate(b, target);
  near(r.healingPerHeal!, r.damage * .6 * 1.05);
  const stage1 = calculate({ ...b, stage: 1 }, target);
  near(stage1.healingPerHeal!, stage1.damage * .6);
});

test('Mon3tr has its own ASPD, explosion and HP condition, separate from the owner', () => {
  const b = build('kalts', 2, 'PHY-Y');
  const r = calculate(b, zero);
  near(r.interval!, 50 / 30);
  const blast = calculate({ ...build('kalts', 2, 'PHY-X'), potential: 5 }, zero);
  assert(blast.effects.some(e => e.type === 'True' && e.amount === 1700));
  assert(!r.effects.some(e => e.amount === 1700));
});

test('every selectable module projects without missing stages, leaking state or producing invalid packets', () => {
  const seen = new Set<string>();
  for (const p of roster) {
    for (const [i, mod] of [p.module, p.alternateModule, p.thirdModule].entries()) {
      if (!mod) continue;
      for (const stage of [1, 2, 3]) for (const potential of [1, 6]) {
        const start = { ...createBuild(p, 1), stage, potential, alternateModule: i === 1, thirdModule: i === 2 };
        const gear = moduleData(start);
        assert(gear, p.id + ' ' + mod.name);
        seen.add(p.id + ':' + gear.code);
        for (const s of p.skills) {
          const b = { ...start, skill: s.slot };
          if (!archiveModuleEligible(b)) continue;
          for (const active of [false, true]) {
            const r = calculate({ ...b, moduleActive: active, moduleTalentActive: active, damageCondition: active }, target);
            assert(r.available);
            for (const amount of [r.damage, r.atk, r.attackInterval, r.hps, r.injury, r.healingPerHeal, ...r.effects.map(e => e.amount)])
              if (amount != null) assert(Number.isFinite(amount) && amount >= 0, [p.id, s.slot, mod.name, stage, potential].join(' '));
            for (const note of r.note) if ('key' in note) assert(DPS_MODEL_TEXT.messages[note.key], p.id + ' ' + note.key);
            assert(!/NaN|undefined/.test(inEnglish(r.note)));
          }
        }
      }
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(equipment)));
});

test('Closure receives her own Rhodes Island talent once, at E2 and each module upgrade', () => {
  for (const slot of [2, 3]) {
    const b = build('closur', slot, 'TAC-X', 0);
    const t = { ...zero, def: 400 };
    near(calculate(b, t).damage, slot === 2 ? 593.6 : 1004);
    for (const [stage, bonus] of [[1, .04], [2, .06], [3, .08]]) {
      const r = calculate({ ...b, stage }, t);
      near(r.atk, r.base * (1 + bonus + (slot === 2 ? .8 : 0)));
    }
  }
  const earlier = calculate({ ...build('closur', 2, 'TAC-X'), elite: 1, rank: 1 }, zero);
  near(earlier.atk, earlier.base * (1 + build('closur', 2, 'TAC-X').character.skills.find(s => s.slot === 2)!.ranks[0].atk));
});

test('Vina counts friendly units including Golden Vows, capped at eight with potential and module replacement', () => {
  for (const [stage, bonus] of [[0, .05], [1, .05], [2, .06], [3, .07]]) for (const potential of [1, 5]) {
    const b = { ...build('siege2', 3, 'AFT-X', stage), potential };
    const none = calculate(b, zero);
    near(none.atk, none.base * 2.9);
    for (const nearbyAllies of [1, 2, 8, 12]) {
      const r = calculate({ ...b, nearbyAllies }, zero);
      near(r.atk, r.base * (2.9 + Math.min(8, nearbyAllies) * (bonus + (potential === 5 ? .01 : 0))));
    }
  }
});

test('unmodded, stage one and upgraded conditional talents respect promotion and potential', () => {
  for (const [id, slot, code, low, high, max] of [
    ['spikes', 2, 'LOR-Y', 1.2, 1.4, 1.58], ['blitz', 2, 'SPT-X', 1.3, 1.6, 1.85],
    ['coldst', 1, 'HUN-X', 1.2, 1.3, 1.41], ['toddi', 1, 'SIE-X', 1.3, 1.45, 1.7],
    ['hamoni', 1, 'MSC-X', 1.12, 1.17, 1.25], ['glacus', 1, 'DEC-X', 1.25, 1.5, 1.8],
  ] as const) {
    for (const [elite, stage, potential, ratio] of [[1, 0, 1, low], [2, 0, 1, high], [2, 1, 1, high], [2, 3, 6, max]]) {
      const b = { ...build(id, slot, code, stage), elite, potential, rank: elite === 1 ? 7 : 10 };
      const plain = calculate(b, zero);
      near(calculate({ ...b, moduleTalentActive: true }, zero).damage, plain.damage * ratio);
    }
  }
});

test('DEF stacks and HP, drone time, DP spend and redeployment stay separate', () => {
  const bellone = build('demetr', 2, 'FGT-Y', 0);
  const full = calculate({ ...bellone, talentStacks: 8, talentHp: 20 }, target);
  near(full.damage, (full.atk * 2 - 350 * (1 - .07 * 8)) * 1.28);
  const lappland = build('whitw2', 1, 'FUN-X', 0);
  const drones = calculate({ ...lappland, talentStacks: 3 }, zero);
  near(drones.damage, drones.atk * (1 + 3 * 1.1 * 1.1));
  const hadiya = { ...createBuild(roster.find(p => p.id === 'hadiya')!, 1), skill: 1 };
  const equipped = calculate(hadiya, zero);
  near(equipped.atk, equipped.base * 2.08);
  near(calculate({ ...hadiya, talentStacks: 99 }, zero).atk, equipped.base * 2.2);
  const orchid = build('orchd2', 1, 'ARC-X', 3);
  const volley = calculate({ ...orchid, moduleTalentActive: true, talentSecondary: true }, zero);
  near(volley.atk, volley.base * 1.2 * 1.15);
  const morgan = build('morgan', 2, 'DRE-X', 0);
  near(calculate(morgan, zero).atk, calculate({ ...morgan, talentHp: 100 }, zero).atk * 1.5);
});

test('deployment rolls, hits, Robots and prior activations scale only eligible packets', () => {
  const gitano = build('fmout', 2, 'SPC-X', 0);
  const hp = calculate(gitano, zero);
  near(calculate({ ...gitano, moduleRoll: 'atk' }, zero).atk, hp.atk + hp.base * .13);
  assert(calculate({ ...gitano, moduleRoll: 'speed' }, zero).attackInterval < hp.attackInterval);
  const chiave = build('chiave', 2, 'SOL-Y', 0);
  near(calculate({ ...chiave, talentStacks: 2 }, zero).atk, calculate(chiave, zero).atk * 1.22);
  const mix = build('rmixer', 2, 'SPT-Y', 3);
  assert(calculate({ ...mix, talentStacks: 3 }, zero).attackInterval < calculate(mix, zero).attackInterval);
  for (const [id, slot, code, extra, ratio] of [
    ['melnte', 1, 'ARC-Y', { moduleTalentActive: true }, 1.15],
    ['odda', 1, 'HAM-X', { moduleTalentActive: true }, 1.15],
    ['liesel', 1, 'SPC-Y', { moduleTalentActive: true }, 1.2],
    ['cqbw', 1, 'ART-Y', { talentSecondary: true }, 1.18],
    ['tmoris', 1, 'AMB-Y', { moduleTalentActive: true }, 1.1],
  ] as const) {
    const b = build(id, slot, code, 0);
    near(calculate({ ...b, ...extra }, zero).damage, calculate(b, zero).damage * ratio);
  }
});

test('terrain, Sleep and enemy duration adjust only the appropriate healing channels', () => {
  for (const stage of [0, 3]) {
    const active = { moduleTalentActive: true };
    const ceylon = calculate({ ...build('ceylon', 2, 'WAH-X', stage), ...active, potential: 5 }, zero);
    near(ceylon.healingPerHeal!, ceylon.base * (1.6 + (stage ? .48 : .24)));
    const b = build('blemsh', 3, 'GUA-X', stage);
    const sleep = calculate({ ...b, ...active }, zero);
    near(sleep.damage, sleep.atk * (stage ? 1.6 : 1.4) * 2);
    near(sleep.healingPerHeal!, calculate(b, zero).healingPerHeal!);
    const linger = calculate({ ...build('renatu', 1, 'INC-X', stage), ...active }, zero);
    near(linger.damage, linger.atk * 2.5 * (stage ? 1.15 : 1.12));
    near(linger.healingPerHeal!, linger.damage * (stage ? .6 : .5));
  }
});

test('Glasgow kill stacks, Vigor bands, Fragile kills and DEF ignore are applied before or after DEF as appropriate', () => {
  const dagda = calculate({ ...build('dagda', 2, 'FGT-Y'), talentStacks: 99 }, target);
  near(dagda.damage, 2 * ((dagda.atk - 350) * .4 + (dagda.atk * 2.4 - 350) * .6));
  for (const [talentHp, atk] of [[50, 2], [51, 2.3], [80, 2.3], [81, 2.6]]) {
    const r = calculate({ ...build('phenxi', 1, 'ART-X'), talentHp }, zero);
    near(r.atk, r.base * atk);
  }
  const lucilla = { ...build('haini', 2, 'UMD-X'), talentStacks: 4 };
  const grunt = calculate(lucilla, { ...zero, tier: 'Grunt' });
  near(grunt.damage, grunt.atk * (1 + .23 * 3));
  near(calculate(lucilla, zero).damage, grunt.atk);
  const laios = calculate({ ...build('laios', 2, 'DRE-Y'), moduleTalentActive: true }, target);
  near(laios.damage, laios.atk * 4.5 - .5 * target.def);
});

test('Insider expands the magazine on deployment and Astgenne gains the last-stack bonus only at cap', () => {
  for (const stage of [0, 3]) {
    const inside = calculate({ ...build('inside', 1, 'MAR-X', stage), moduleTalentActive: true }, zero);
    near(inside.timing!.count, 4 + (stage ? 5 : 3));
  }
  const b = build('halo2', 1, 'DEC-Y');
  const cap = calculate({ ...b, talentStacks: 25 }, zero);
  near(cap.atk, cap.base * 2.12);
  near(calculate({ ...b, talentStacks: 24 }, zero).atk, cap.base * 2);
  near(calculate({ ...build('halo', 2, 'CHA-Y'), talentStacks: 7 }, zero).attackInterval, 54 / 30);
  const coins = calculate({ ...build('swire2', 2, 'MER-X'), talentStacks: 4 }, zero);
  near(coins.atk, coins.base * 1.2);
});
