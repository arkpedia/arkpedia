import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import type { Effect } from './effects';
import { moduleData } from './moduleData';
import { sideAttack } from './sidePackets';
import { frame, framesPerSecond } from './skillCasts';
import { say, type ModelKey, type ModelText } from './strings';
import type { ActionTiming } from './timing';

type Values = Record<string, number>;
const clamp = (value: number | undefined, max: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value!))) : 0;

export function companionCap(b: Build) {
  switch (b.operator + ':' + b.skill) {
    case 'tecno:1': case 'tecno:2': return [2, 3, 5][b.elite];
    case 'radian:1': case 'radian:2': case 'radian:3': case 'dusk:3': case 'kazema:2': return 1;
    case 'bstalk:2': case 'blkngt:1': return 2;
    case 'blkngt:2': return 1; // Blacknight cannot attack the sleeping target.
    case 'mcnist:1': return Number(b.elite > 0);
    default: return 0;
  }
}

// Pin individual actors to character_table level keyframes. An optional
// actor must be able to attack continuously for its own contribution to be
// included. An encounter trigger without a shared clock stays per event.
export function companionPackets(b: Build, v: Values, target: Target, base: number, atk: number, ownerInterval: number,
  plan: ActionTiming, effects: Effect[], notes: ModelText[]) {
  if (!['radian', 'bstalk', 'blkngt', 'dusk', 'kazema', 'tecno', 'mcnist', 'ironmn', 'wisdel', 'necras', 'mlyss'].includes(b.operator)) return;
  const gear = moduleData(b);
  const count = clamp(b.companions, companionCap(b));
  const add = (name: ModelKey, raw: number, type: 'Physical' | 'Arts', condition: ModelText) => {
    const row: Effect = { label: say(name), amount: mitigate(raw, type, target), type, condition };
    effects.push(row);
    return row;
  };
  const attacks = (name: ModelKey, raw: number, type: 'Physical' | 'Arts', interval: number, n = count, duration = plan.duration) => {
    const period = Math.max(1, frame(interval));
    const hits = Math.ceil(duration / period);
    const seconds = Number((period / framesPerSecond).toFixed(3));
    const row = add(name, raw, type, say('companion.interval', { seconds }));
    if (n && hits && plan.count) {
      row.activation = { first: 0, period, count: hits * n };
      row.condition = say('companion.clock', { seconds, n, hits });
      notes.push(row.condition);
    }
  };
  const key = b.operator + ':' + b.skill;
  switch (key) {
    case 'radian:1': case 'radian:2': case 'radian:3':
      attacks('companion.owner', base * (1 + (v.actor_atk ?? 0)) * (v.final_scale ?? 1), 'Arts', ownerInterval);
      break;
    case 'bstalk:2': case 'blkngt:1': case 'blkngt:2': {
      const block = count === 2 ? gear?.trait.atk_scale ?? 1.5 : 1;
      const sleeping = key === 'blkngt:2' && b.moduleTalentActive ? gear?.extra.atk ?? 0 : 0;
      attacks('companion.owner', base * (1 + sleeping) * block, 'Physical', ownerInterval, Number(count > 0));
      if (count && key === 'blkngt:2') notes.push(say('companion.awake'));
      break;
    }
    case 'dusk:3':
      attacks('companion.freeling', 398 + (gear?.tokenStats?.token_10015_dusk_drgn?.atk ?? 0), 'Arts', 1.9);
      break;
    case 'kazema:2': {
      // PRTS /风丸, S2: the paper doll receives S2 ATK before its
      // arrival burst, but is not the PUM-X substitute on lethal damage.
      const doll = sideAttack(b, [[351, 481], [481, 633], [633, 772]]) * (1 + v.atk);
      attacks('companion.doll', doll, 'Physical', 1.2);
      const burst = effects.find(e => 'key' in e.label && e.label.key === 'extra.event.kazema');
      if (count && burst) burst.activation = { first: 0 };
      break;
    }
    case 'tecno:1': case 'tecno:2': {
      const puppet = sideAttack(b, [[126, 178], [184, 236], [244, 298]]) + (gear?.tokenStats?.token_10042_tecno_puppet?.atk ?? 0);
      attacks('companion.puppet', puppet, 'Arts', 2.5 * 100 / (100 + (v.attack_speed ?? 0)));
      break;
    }
    case 'mcnist:1': case 'mcnist:2': {
      if (!b.elite) break;
      const device = sideAttack(b, [[242, 346], [357, 477], [492, 600]]);
      attacks('companion.device', device, 'Physical', 1.5, count, Math.min(plan.duration + 1, frame(b.elite === 2 ? 30 : 20)));
      if (b.skill === 2) add('companion.break', device * v.atk_scale, 'Arts', say('companion.onBreak'));
      break;
    }
    case 'ironmn:3': {
      // CN sktok_ironmn_pile3 uses Stainless's ATK, not the device's
      // placeholder stat. Five allied hits supply the required SP.
      const primary = [2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.85, 3][b.rank - 1];
      const splash = [1, 1, 1, 1.1, 1.1, 1.1, 1.2, 1.3, 1.4, 1.5][b.rank - 1];
      add('companion.turret', atk * primary, 'Physical', say('companion.five'));
      add('companion.splash', atk * splash, 'Physical', say('companion.near'));
      break;
    }
    case 'wisdel:1': case 'wisdel:2': case 'wisdel:3':
      if (b.elite === 2)
        add('companion.shadow', sideAttack(b, [[385, 521], [521, 660], [660, 777]]), 'Arts', say('companion.shadowSP'));
      break;
    case 'necras:1': case 'necras:2': case 'necras:3': {
      const servant = sideAttack(b, [[130, 184], [190, 244], [252, 308]]);
      if (b.skill === 3) {
        const special = servant * (3 + .8 * clamp(b.servantUpgrades, 6));
        attacks('companion.special', special, 'Arts', 2.5, 0);
        add('companion.servantSkill', special * 1.2, 'Arts', say('companion.servantTick'));
      } else {
        attacks('companion.servant', servant, 'Arts', 1.8, 0);
        attacks('companion.upgrade', servant * (b.elite === 2 ? 2 : 1.5), 'Arts', 1.8, 0);
      }
      break;
    }
    case 'mlyss:2': case 'mlyss:3': {
      const copy = clamp(b.copyForm, 4);
      if (!copy) break;
      const ranged = copy > 2;
      const value = Math.max(1, clamp(b.copyAtk || 500, 9999));
      const period = Math.max(1, clamp(b.copyFrames || 30, 600));
      const hits = ranged && b.skill === 2 ? 2 : 1;
      const total = ranged ? 1 + clamp((b.copyCount ?? 1) - 1, 4) : 1;
      // https://prts.wiki/w/流形 and /缪尔赛思. Theft is a final
      // additive modifier. Each of S2's two shots counts toward splitting.
      const raw = value * (1 + v.atk);
      const type = copy % 2 === 1 ? 'Physical' : 'Arts';
      const attacksInSkill = Math.ceil(plan.duration / period);
      if (!attacksInSkill) break;
      if (!ranged) {
        const start = 10 * clamp(b.copyTheft, 25);
        const stolen = (prior: number) => Math.min(250, start + prior * 10);
        const reduced = (prior: number) => ({ ...target, def: Math.max(0, target.def - stolen(prior)) });
        // Same enemy, theft credited after a hit. The owner's hit wins
        // ties. The displayed main rate still uses the original DEF.
        let sum = 0, gain = 0;
        for (let i = 0; i < attacksInSkill; i++) sum += mitigate(raw + stolen(i), type, reduced(i));
        for (let i = 0; i < plan.count; i++) {
          const prior = Math.ceil((plan.first + i * plan.period) / period);
          gain += mitigate(atk, 'Physical', reduced(prior)) - mitigate(atk, 'Physical', target);
        }
        const condition = say('companion.meleeClock', { n: attacksInSkill, start });
        effects.push({ label: say('companion.stealHit'), type, amount: sum / attacksInSkill, condition,
          activation: { first: 0, period, count: attacksInSkill } });
        if (gain > 0) effects.push({ label: say('companion.ownerGain'), type: 'Physical', amount: gain, condition, activation: { first: 0 } });
        notes.push(condition);
      } else if (b.copySplits && b.skill === 2 && total < 5) {
        // New copies live 25 seconds, longer than either skill window.
        let shots = 0;
        for (let i = 0; i < attacksInSkill; i++)
          shots += hits * Math.min(5, total + Math.floor(i * hits / 10));
        const amount = mitigate(raw, type, target);
        const condition = say('companion.splitClock', { n: total, hits: shots, amount: Number(amount.toFixed(2)) });
        effects.push({ label: say('companion.copy'), type, amount, condition, activation: { first: 0, count: shots } });
        notes.push(condition);
      } else {
        attacks('companion.copy', raw, type, period / 30, hits * total);
        notes.push(say('companion.shape', { value, total, hits }));
      }
      break;
    }
  }
}
