import { secondaryEffects } from './secondaryEffects';
import { secondaryTalent } from './secondaryData';
import type { Build } from './calculator';
import { mitigate, resist, type DamageType, type Target } from './mitigation';
import { say, type ModelKey, type ModelText } from './strings';
type Values = Record<string, number>;
export interface Effect {
  activation?: { first: number; count?: number; period?: number; targets?: number; frames?: number[]; phase?: 'end' };
  label: ModelText;
  type: DamageType | 'Injury';
  amount: number;
  condition: ModelText;
}
function effectRows(t: Target) {
  const rows: Effect[] = [];
  function add(label: ModelKey, type: Effect['type'], raw: number, condition: ModelKey | ModelText, target = t, activation?: Effect['activation']) {
    if (!(raw > 0)) return;
    const amount = type === 'Injury' ? resist(raw, target.injuryRes) : mitigate(raw, type, target);
    rows.push({ label: say(label), type, amount, ...(activation && { activation }), condition: typeof condition === 'string' ? say(condition) : condition });
  }
  return { rows, add };
}
export function additionalEffects(
  id: string,
  slot: number,
  atk: number,
  skill: Values,
  first: Values,
  trait: Values,
  t: Target,
) {
  const { rows, add } = effectRows(t);
  switch (id) {
    case 'warmy':
    case 'blaze2':
      add('effect.talentHit', 'Elemental', atk * first.ep_damage_scale, 'effect.when.burnBurst');
      break;
    case 'christ':
    case 'mantra':
      add('effect.talentHit', 'Elemental', atk * first.atk_scale, 'effect.when.paralysis');
      break;
    case 'nymph':
      add(
        'effect.talentTick',
        'Elemental',
        atk * (slot === 2 ? skill.element_atk_scale : first.element_atk_scale),
        'effect.when.necrosisSecond',
      );
      break;
    case 'logos':
      add(
        'effect.lexicalEvolution',
        'Elemental',
        atk * first.element_atk_scale,
        'effect.when.necrosisProc',
      );
      break;
    case 'thorns':
      add(
        'effect.venom',
        'Elemental',
        (first['damage[normal]'] ?? 0) * first.ep_break_multi,
        'effect.when.nervousSecond',
      );
      break;
    case 'mlyss':
      add(
        'effect.flowingShape',
        'Elemental',
        atk * trait.atk_scale,
        'effect.when.corrosionModule',
      );
      break;
    case 'clemnt':
      if (slot === 3)
        add(
          'effect.ammunitionExplosion',
          'Elemental',
          atk * skill.ep_damage_scale,
          'effect.when.corrosionAmmo',
        );
      break;
    case 'thumpy':
      if (slot === 2)
        add(
          'effect.glueHit',
          'Injury',
          atk * skill['ep_damage_ratio[damage]'],
          'effect.when.allyPhysical',
        );
      break;
    case 'bobb':
      add(
        'effect.firstContact',
        'Injury',
        atk *
          first['attack@ep_damage_ratio_talent'] *
          (t.tier === 'Grunt' ? 1 : (trait.ep_damage_scale ?? 1)),
        'effect.when.firstContact',
      );
      break;
  }
  return rows;
}

// Each row describes one event on one victim. These are separate from the
// recurring hit so repositioning a shield, for example, never implies that
// every round of ammunition fires another shell.
export function archivedEffects(
  b: Build, base: number, atk: number, s: Values, first: Values, second: Values, trait: Values, t: Target, effective: Target = t,
) {
  const { rows, add } = effectRows(t);
  if (s.burn_tick) add('effect.burnTick', 'Arts', atk * s.burn_tick, say('effect.when.burnTick', { duration: s.burn_duration }));
  if (s.other_arts) add('effect.otherArts', 'Arts', atk * s.other_arts, 'effect.when.otherArts');
  if (s.collision) add('effect.ram', 'Physical', atk * s.collision, 'effect.when.ram');
  if (b.operator === 'leizi2') {
    if (b.elite === 2) add('effect.opening', 'Arts', atk, 'effect.when.thunderStart');
    add('effect.thunder', 'Arts', atk * [0.5, 0.8, 1][b.elite], 'effect.when.thunder');
    if (s.current_tick) add('effect.current', 'Arts', atk * s.current_tick, 'effect.when.current');
  }
  if (s.sword_begin) {
    const targets = b.targetCount ?? 1;
    add('effect.opening', 'Arts', base * s.sword_begin, 'effect.when.sword', t, { first: 0, targets });
    add('effect.sword', 'Physical', atk * s.sword_end, 'effect.when.finisher', t, { first: 0, phase: 'end', targets });
  }
  if (s.teleport) {
    add('effect.opening', 'Arts', atk * s.teleport, 'effect.when.teleport');
    add('effect.aura', 'Arts', atk * first['yu_t_1[enemy].atk_scale'], 'effect.when.blocking');
    add('effect.burn', 'Injury', atk * first['yu_t_1[enemy].ep_damage_ratio'] * (trait.ep_damage_scale ?? 1), 'effect.when.blocking');
  }
  if (s.cannon) add('effect.cannon', 'Physical', atk * s.cannon, 'effect.when.cannon');
  if (s.shell) add('effect.shell', 'Physical', atk * s.shell, 'effect.when.shell');
  if (s.sonic) add('effect.sonic', 'Arts', atk * s.sonic, 'effect.when.sonic');
  if (s.adjacent) add('effect.adjacent', 'Arts', atk * s.adjacent, 'effect.when.adjacent');
  if (b.operator === 'bluep' && b.skill === 1 && b.elite) {
    const tick = secondaryTalent(b, 0).poison_damage;
    add('effect.poison', 'Arts', tick, 'effect.when.poison');
  }
  if (s.lock_step) {
    const target = { ...t, res: Math.max(0, t.res + (second.magic_resistance ?? 0)) };
    const raw = atk * s.atk_scale + (second.atk_addition ?? 0);
    add('effect.firstTick', 'Arts', raw, 'effect.when.firstTick', target);
    add('effect.lastTick', 'Arts', raw + atk * s.lock_cap * s.lock_step, 'effect.when.lastTick', target);
    add('effect.lexicalEvolution', 'Arts', atk * first.atk_scale + (second.atk_addition ?? 0), 'effect.when.lexical', target);
  }
  rows.push(...secondaryEffects(b, base, atk, s, t, effective));
  return rows;
}
