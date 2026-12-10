import { mitigate, type DamageType, type Target } from './calculator';
import { say, type ModelKey, type ModelText } from './strings';
type Values = Record<string, number>;
export interface Effect {
  label: ModelText;
  type: DamageType | 'Injury';
  amount: number;
  condition: ModelText;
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
  const rows: Effect[] = [];
  function add(label: ModelKey, type: Effect['type'], raw: number, condition: ModelKey) {
    if (!(raw > 0)) return;
    const amount = type === 'Injury' ? raw * Math.max(0.05, 1 - t.injuryRes / 100) : mitigate(raw, type, t);
    rows.push({ label: say(label), type, amount, condition: say(condition) });
  }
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
