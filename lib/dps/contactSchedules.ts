import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import type { Effect } from './effects';
import { lightningWindow } from './lightningWindow';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame } from './skillCasts';
import { say, type ModelText } from './strings';
import type { ActionTiming } from './timing';

type Fields = Record<string, number>;

export function stealStats(b: Build) {
  const up = moduleData(b)?.talents[0];
  const pot = b.potential >= 5;
  const atk = up?.['attack@steal_atk'] ?? ((b.elite === 2 ? 25 : 15) + (pot ? 2 : 0));
  const def = up?.['attack@steal_def'] ?? ((b.elite === 2 ? 20 : 10) + (pot ? 1 : 0));
  const cap = up?.['attack@steal_atk_max'] ? up['attack@steal_atk_max'] / atk : 10;
  return { atk, def, cap, step: up && b.moduleActive ? 2 : 1 };
}

export function priorContacts(b: Build, s: Fields, notes: ModelText[]) {
  if (b.operator === 'narant' && b.elite) {
    const steal = stealStats(b);
    const n = b.contacts ?? 0;
    s.module_flat = steal.atk * n;
    s.def_delta = -steal.def * n;
    if (b.skill === 1 && b.position) {
      s.hits = 1 + b.position;
      s.skip_scope = 1;
      notes.push(say('contact.bounce'));
    }
  }
  if (b.operator === 'typhon' && b.elite && b.skill === 2 && b.activationIndex && b.contacts) {
    // Unlimited second use is a snapshot. No finite total.
    const a = secondaryTalent(b, 0);
    s.def_penetrate = b.contacts * a.def_penetrate;
    const i = notes.findIndex(v => 'key' in v && v.key === 'note.packet.typhon');
    if (i >= 0) notes.splice(i, 1);
  }
  if (b.operator === 'leizi2' && b.skill === 2) {
    s.skip_scope = 1;
    notes.push(say('contact.thunder', { n: 1 + (b.contacts ?? 0) }));
  }
}

// https://prts.wiki/w/提丰 — penetration stacks before damage, even
// on the first arrow. The bonus on a new enemy resets on each activation.
export function firstArrow(b: Build, target: Target) {
  const a = secondaryTalent(b, 0);
  const stacks = Math.min(a.max_stack_cnt, 1 + (b.contacts ?? 0));
  return { ...target, def: target.def * (1 - a.def_penetrate * stacks) };
}

export function arrowVolley(b: Build, s: Fields, atk: number, t: Target, targets: number) {
  const a = secondaryTalent(b, 0), z = secondaryTalent(b, 1);
  const hits = s.split_hits ? s.split_hits / targets : s.hits ?? 1;
  return (stacks: number, volley: number) => {
    let sum = 0;
    for (let i = 0; i < hits; i++) {
      stacks = Math.min(a.max_stack_cnt, stacks + 1);
      const defense = { ...t, def: t.def * (1 - stacks * a.def_penetrate) };
      const first = volley * hits + i < (z.max_stack_cnt ?? 1) ? z.atk_scale ?? 1 : 1;
      sum += targets * mitigate(atk * (s.atk_scale ?? 1) * first, 'Physical', defense);
    }
    return { damage: sum * (s.module_damage ?? 1), stacks };
  };
}

export function theftVolley(b: Build, s: Fields, atk: number, t: Target) {
  const steal = stealStats(b);
  const scale = s.module_scale ?? 1;
  const blast = b.skill === 3 && b.position ? secondarySkill(b).atk_scale_aoe : 0;
  return (stacks: number) => {
    function impact(power: number) {
      const raw = atk + (stacks - (b.contacts ?? 0)) * steal.atk * scale;
      const defense = { ...t, def: Math.max(0, t.def - steal.def * stacks) };
      stacks = Math.min(steal.cap, stacks + steal.step);
      return mitigate(raw * power, 'Physical', defense);
    }
    let damage = impact(s.atk_scale ?? 1);
    if (b.skill === 2) damage += impact(s.followup_scale);
    for (let j = 1; j < s.hits; j++) damage += impact(s.atk_scale);
    if (blast) damage += impact(blast);
    return { damage, stacks };
  };
}

function contactPackets(b: Build, plan: ActionTiming, volley: ReturnType<typeof arrowVolley>) {
  let stacks = b.contacts ?? 0;
  plan.packets = Array.from({ length: plan.count }, (_, i) => {
    const hit = volley(stacks, i);
    stacks = hit.stacks;
    return hit.damage;
  });
}

function execution(b: Build, atk: number, t: Target, effects: Effect[], notes: ModelText[]) {
  const hp = b.enemyCurrentHp;
  const logos = b.operator === 'logos';
  const ratio = logos ? (5 + b.rank) / 10 : [2,2,2,2.3,2.3,2.3,2.5,2.6,2.7,2.8][b.rank - 1];
  const threshold = Math.ceil(atk * ratio - 1e-8) - 1;
  notes.push(say(logos ? 'contact.logos' : 'contact.fear', { threshold }));
  if (!hp || hp > threshold) return;
  const chance = logos || b.position ? 1 : .35;
  effects.push({ label: say('contact.execution'), type: 'True', amount: hp * chance,
    condition: say(chance === 1 ? 'contact.kill' : 'contact.chance') });
  if (!logos || b.position) return;
  // https://prts.wiki/w/逻各斯 — transferable HP is the pre-execution
  // remainder, not the controller's internal 9,999,999 damage sentinel.
  const a = secondaryTalent(b, 0), z = secondaryTalent(b, 1);
  const arts = (raw: number) => mitigate(raw + (z.atk_addition ?? 0), 'Arts', t);
  const expected = (a.prob ?? 0) * (a.emit_count ?? 1);
  // Lexical Evolution is locked at E0, including its damage multiplier.
  const bonus = expected ? expected * arts(atk * a.atk_scale) : 0;
  effects.push({ label: say('contact.transfer'), type: 'Arts',
    amount: arts(hp) + bonus, condition: say(expected ? 'contact.transferred' : 'contact.baseTransfer') });
  if (expected && a.element_atk_scale && t.burst === 'Necrosis')
    effects.push({ label: say('contact.transfer'), type: 'Elemental',
      amount: expected * mitigate(atk * a.element_atk_scale, 'Elemental', t), condition: say('contact.transferred') });
}

export function contactWindow(b: Build, plan: ActionTiming, s: Fields, atk: number, interval: number,
  t: Target, effective: Target, targets: number, effects: Effect[], notes: ModelText[]) {
  if (b.operator === 'typhon' && b.elite && plan.count) {
    plan.mainBasis = say('contact.sustained');
    contactPackets(b, plan, arrowVolley(b, s, atk, t, targets));
    notes.push(say('contact.penetration', { n: b.contacts ?? 0 }));
  }
  if (b.operator === 'narant' && b.elite && plan.count) {
    s.skip_scope = 1;
    plan.mainBasis = say('contact.first');
    contactPackets(b, plan, theftVolley(b, s, atk, t));
    notes.push(say('contact.theft'));
  }
  if (b.operator === 'logos' && b.skill === 1 || b.operator === 'makoto' && b.skill === 2) {
    s.skip_scope = 1;
    execution(b, atk, effective, effects, notes);
  }
  if (b.operator === 'leizi2') {
    if (b.skill !== 1) {
      lightningWindow(plan, 1 + (b.contacts ?? 0), targets, atk, s.atk_scale, b.elite === 2 ? 1 : .8, effective, b.skill === 2);
      plan.mainBasis = say('contact.first');
    }
    const opening = effects.find(e => 'key' in e.label && e.label.key === 'effect.opening');
    if (opening) {
      if (!b.position) opening.activation = { first: 0, targets };
    }
  }
  if (b.operator === 'etlchi' && b.skill === 3) {
    const dot = effects.find(e => 'key' in e.label && e.label.key === 'extra.event.etlchi');
    if (dot) {
      const frames: number[] = [];
      for (let tick = plan.first + 30; tick < plan.duration; tick += 30) frames.push(tick);
      dot.activation = { first: plan.first + 30, period: 30, count: frames.length, frames, targets };
      notes.push(say('contact.refresh'));
    }
    plan.mainBasis = say('basis.attack');
    const hit = Math.max(.35 * atk, mitigate(atk, 'Physical', effective));
    const hp = b.enemyCurrentHp;
    const cap = hp && hp * .6;
    const activation = cap ? { first: plan.first, targets } : undefined;
    const amount = cap ? Math.min(cap, hit * plan.count) : hit;
    effects.push({ label: say('contact.candle'), type: 'True', amount, activation,
      condition: cap ? say('contact.transferCap', { cap: Number(cap.toFixed(1)) }) : say('contact.candleHit') });
    if (cap) notes.push(say('contact.candleScope'));
  }
  if (b.operator === 'pasngr' && b.skill === 3) {
    plan.mainBasis = say('basis.tick');
    s.skip_scope = 1;
    if (!b.position) {
      const period = frame(interval), first = Math.round(period * 8 / 36);
      const count = Math.ceil((plan.duration - first) / period);
      const limit = Math.min(targets, b.elite === 2 ? 4 : 3);
      const falloff = s.module_chain ?? .85;
      const scale = Array.from({ length: limit }, (_, i) => falloff ** i).reduce((sum, n) => sum + n);
      effects.push({ label: say('contact.chain'), type: 'Arts',
        amount: mitigate(atk, 'Arts', effective) * (s.final_scale ?? 1) * scale,
        activation: { first, period, count }, condition: say('contact.chainScope', { count }) });
    }
  }
}
