import type { SkillLevel } from '../operators/operatorTypes';
import type { ArchivedAction, TargetRule } from './archivedSkills';

type Values = Record<string, number>;
type Compiled = { rank: Values; action: ArchivedAction | null };
const area = 100;

// These primary actions have explicit target/cadence rules and rank-by-rank
// numerical regression checks. Module stat-only cases still report partial.
const checkedHeals = new Set([
  'demkni:1', 'demkni:2', 'demkni:3', 'baslin:1', 'ansel:1', 'hibisc:1', 'silent:1',
  'nearl:1', 'nearl:2', 'spot:1', 'shining:1', 'shining:3', 'cgbird:1', 'cgbird:3',
  'myrrh:1', 'myrrh:2', 'hmau:1', 'glider:2', 'ardign:1', 'rdoc:2', 'snakek:2',
]);

// Each selector identifies one action in the rank's text. The same percentage
// can instead describe a shield, an ally buff or a second actor. Hidden interval
// modifiers come from the matching skill_table blackboard (see dps-audit).
export function compileHealing(operator: string, slot: number, level: SkillLevel, base: Values, index: number):
  { rank: Values; action: ArchivedAction } | undefined {
  const text = level.description ?? '';
  if (!text) return;
  const key = operator + ':' + slot;
  const number = (re: RegExp) => Number(text.match(re)?.[1]);
  const pct = (re = /([\d.]+)%/) => number(re) / 100;
  const buff = () => pct(/ATK(?: and DEF)?\s*\+([\d.]+)%/);
  const speed = () => number(/ASPD\s*\+(\d+)/);
  const healing = (params: Values, action?: ArchivedAction) => {
    const rank: Values = { duration: base.duration, sp: base.sp, initialSp: base.initialSp,
      ...(base.charges && { charges: base.charges }), ...(base.skill_max_trigger_time && { skill_max_trigger_time: base.skill_max_trigger_time }),
      ...(action ? { mixed_healing: 1 } : { healing: 1 }), ...(checkedHeals.has(key) && { damage_model: 1 }), ...params };
    if (!Object.values(rank).every(Number.isFinite)) return;
    return { rank, action: action ?? { kind: params.heal_once ? 'cast' as const : 'attack' as const,
      ...(/unlimited duration/i.test(text) && { permanent: true as const }) } };
  };
  const cast = (scale: number, targets = 1, extra: Values = {}) =>
    healing({ heal_once: 1, heal_scale: scale, heal_targets: targets, ...extra });
  const arts = (targets: TargetRule = 1): ArchivedAction => ({ kind: 'attack', type: 'Arts', targets });
  const tick = (targets: TargetRule = 1): ArchivedAction => ({ kind: 'tick', type: 'Arts', targets });

  switch (key) {
    // Restoring HP once on the next attack is a discrete action. Stored
    // charges are neither a multiplier on one heal nor a continuous rate.
    case 'baslin:1': case 'shu:1': case 'demkni:1': case 'nearl:1': case 'sunbr:1': case 'hmau:1':
    case 'swire2:1': case 'sensi:1': case 'rdoc:2': case 'flwr2:1': return cast(pct());
    case 'pedro:2': return cast(pct(/equal to ([\d.]+)%/), number(/to (\d+) Operators/));
    case 'demkni:2': case 'finlpp:1': case 'xingzh:1': return cast(pct(), area);
    case 'lumen:2': return cast(pct(), number(/to (\d+) allies/));
    case 'myrrh:1': case 'reckpr:1': case 'whispr:1': return cast(pct(), 2);
    case 'monstr:1': case 'papyrs:1': return cast(pct(), operator === 'monstr' ? 4 : 3, { heal_chain: 1 });
    case 'ceylon:1': case 'mberry:1': return cast(pct());
    case 'rosesa:1': return cast(pct(), 3);
    case 'tuye:1': case 'shining:2': return cast(1);
    case 'cgbird:2': return cast(1, 3);
    case 'bldsk:1': return cast(1, 1, { ally_hp: pct() });
    case 'chnut:1': return cast(1, 1, { ep_bonus: pct() });
    case 'glider:1': return cast(1, 2, { ep_tick: pct(), heal_duration: number(/for (\d+) seconds/) });

    // Continuous direct healing, including healing-only stances.
    case 'ansel:1': case 'folnic:1': case 'hibisc:1': case 'silent:1': case 'harold:1':
    case 'podego:1': case 'shining:3': case 'reckpr:2': case 'tuye:2':
      return healing({ atk: buff() });
    case 'bldsk:2': return healing({ atk: buff(), heal_duration: number(/lasting for (\d+) seconds/) });
    case 'breeze:1': case 'ceylon:2': case 'myrrh:2': return healing({ atk: buff(), heal_targets: 2 });
    case 'breeze:2': return healing({ atk: buff(), heal_targets: 9, heal_splash: 0.5 });
    case 'cgbird:1': case 'cgbird:3': return healing({ atk: buff(), heal_targets: 3 });
    case 'glider:2': return healing({ atk: buff(), heal_targets: number(/prioritizes (\d+) Operators/) });
    case 'kalts2:1': case 'shining:1': case 'nowell:1': return healing({ atk: buff(), attack_speed: speed() });
    case 'kalts2:3': return healing({ atk: buff(), base_attack_time: -1.55, heal_targets: 2 });
    case 'silent:2': return healing({ drone: 1, heal_duration: 10, heal_targets: 9, heal_tick: 0.5 });
    case 'harold:2': return healing({ attack_speed: speed(), ep_injured: pct(/increased to ([\d.]+)%/) });
    case 'chnut:2': return healing({ attack_speed: speed(), heal_scale: pct(/increased to ([\d.]+)%/) });
    case 'mberry:2': return healing({ base_attack_time: 2.85 * ((index < 3 ? 0.4 : index < 8 ? 0.33 : 0.26) - 1) });
    case 'taraxa:1': return healing({ base_attack_time: -2.85 * 0.8, heal_scale: pct() });
    case 'taraxa:2': return healing({ atk: buff(), heal_targets: 4, heal_splash: pct(/healed for ([\d.]+)%/) });
    case 'finlpp:2': return healing({ base_attack_time: -2.85 * 0.88, heal_scale: pct() });
    case 'rosesa:2': return healing({ base_attack_time: index < 3 ? -0.75 : index < 6 ? -1.05 : -1.35, heal_targets: 3 });
    case 'whispr:2': return healing({ interval_delta: -0.2, regen_talent: pct() });
    case 'peper:1': case 'turdus:1': return healing({ attack_speed: speed(), heal_chain: 1, heal_targets: operator === 'peper' ? 3 : 4 });
    case 'peper:2': case 'papyrs:2': return healing({ atk: buff(), heal_chain: 1, heal_targets: 4, base_attack_time: operator === 'papyrs' ? -1.1 : 0 });
    case 'ncdeer:1': case 'quercu:1': case 'slent2:1': return healing({ atk: buff(), heal_scale: 0.75 });
    case 'slent2:3': return healing({ atk: pct(), heal_scale: 0.75 });
    case 'slent2:2': return healing({ attack_speed: number(/\+(\d+) ASPD/), heal_scale: 0.75 });
    case 'tknogi:1': return healing({ heal_scale: 0.75 });
    case 'ncdeer:2': case 'quercu:2': case 'flwr2:2': return healing({ attack_speed: speed(), heal_scale: 0.75 });
    case 'xingzh:2': return healing({ attack_speed: speed(), heal_scale: 0.75, heal_targets: 2, heal_regen: pct(/equal to ([\d.]+)%/), regen_targets: 2 });
    case 'baslin:2': case 'hmau:2': case 'nearl:2': case 'spot:1': case 'sunbr:2': case 'shu:2':
      // Gummy and Nearl change the interval by 130%. Other stances add seconds.
      return healing({ atk: buff(), ...(operator === 'nearl' || operator === 'sunbr' ? { interval_delta: 1.3 } : { base_attack_time: 1.3 }), heal_targets: operator === 'shu' ? 2 : 1,
        ...(operator === 'sunbr' && { heal_duration: base.duration - 10 }),
        ...(operator === 'shu' && { regen_talent: number(/increases to ([\d.]+) x/) }) });

    // Periodic effects use their own duration and recipient limit, independent
    // of the operator's ordinary attacks and SP recovery type.
    case 'demkni:3': case 'wanqin:2': return healing({ heal_scale: pct(), heal_tick: 1, heal_targets: area });
    case 'myrtle:2': case 'jcinta:2': return healing({ heal_scale: pct(/(?:equal to|for) ([\d.]+)%/), heal_tick: 1 });
    case 'sleach:2': return healing({ heal_regen: pct(/equal to ([\d.]+)%/), regen_targets: 1 });
    case 'lisa:3': case 'tknogi:2': return healing({ heal_regen: pct(/for ([\d.]+)%/) });
    case 'zebra:1': return healing({ flat_regen: number(/(\d+) HP recovery/), regen_targets: 1 });
    case 'sensi:2': return cast(pct(/once for ([\d.]+)%/), area, { heal_regen: pct() });
    case 'nowell:2': return healing({ heal_regen: pct(), regen_targets: 3, heal_duration: number(/for (\d+)s/) });
    case 'ccheal:1': case 'ccheal:2': return healing({ heal_regen: pct(), injured_regen: pct(/\(by ([\d.]+)%/),
      regen_targets: slot === 1 ? 1 : area, heal_duration: number(/lasting (\d+) seconds/) });
    case 'lumen:1': return healing({ heal_regen: pct(), heal_duration: number(/for (\d+) seconds/) });
    case 'turdus:2': return cast(1, 3, { heal_chain: 1, heal_regen: pct(/healing amount of ([\d.]+)%/),
      regen_targets: 3, heal_duration: number(/for (\d+)s/) });
    case 'cetsyr:1': case 'cetsyr:3': case 'sora:1': return healing({ heal_regen: pct() });
    case 'heidi:1': case 'sora:2': case 'dolris:1': return healing({ heal_regen: 0.1 });
    case 'heidi:2': return healing({ heal_regen: pct(/increased to ([\d.]+)%/) });

    // Hybrid sources. Damage and healing remain distinct in the chart.
    case 'folnic:2': return healing({ heal_scale: pct(), heal_targets: area, atk_scale: pct(/deals ([\d.]+)%/) }, arts('area'));
    case 'kalts2:2': return healing({ atk: buff(), heal_scale: pct(/restore HP equal to ([\d.]+)%/), heal_targets: area, atk_scale: pct(/deal ([\d.]+)%/) },
      { kind: 'attack', type: 'True', targets: 'area' });
    case 'dolris:2': return healing({ period: 0.3, heal_tick: 0.3, atk_scale: pct(), heal_scale: pct(/ally within Attack Range by ([\d.]+)%/) }, tick());
    case 'cetsyr:2': return healing({ heal_regen: 0.1, atk_scale: pct(/deal ([\d.]+)%/) }, { kind: 'trigger', type: 'True' });
    case 'monstr:3': return healing({ atk: buff(), base_attack_time: -1.5, block: 2, heal_scale: 0.5 }, { kind: 'attack', type: 'True', targets: 'block' });
    case 'blemsh:1': return healing({ atk_scale: pct(), heal_scale: pct(/ally for ([\d.]+)%/), heal_once: 1 }, { kind: 'cast', type: 'Physical', nextAttack: true });
    case 'blemsh:2': return healing({ atk: buff(), heal_regen: pct(/by ([\d.]+)%/) }, { kind: 'attack' });
    case 'blemsh:3': return healing({ atk: buff(), followup_scale: pct(/additional ([\d.]+)%/), followup_hits: 1,
      heal_scale: pct(/for ([\d.]+)%/) }, { kind: 'attack', followupType: 'Arts' });
    case 'shu:3': return healing({ atk: buff(), heal_scale: 1 }, { kind: 'attack' });
    case 'thorn2:1': return healing({ heal_regen: pct(/equal to ([\d.]+)%/), regen_targets: 9, heal_duration: number(/for (\d+)s/) });
    case 'thorn2:2': case 'tinman:2': return healing({ heal_regen: pct(/(?:equal to|by) ([\d.]+)%/),
      period: 1, heal_duration: number(/for (\d+)(?:s| seconds)/i), atk_scale: pct(/(?:take|taking) ([\d.]+)%/) }, tick('area'));

    // Incantation Medics recover a fraction of post-RES damage. The number of
    // enemies and the number of recipients are independent limits.
    case 'hbisc2:1': case 'titi:1': case 'vendla:2': return healing({ atk: buff(), heal_damage: 0.5 }, arts());
    case 'reed2:1': return healing({ atk: buff(), attack_speed: speed(), heal_damage: 0.5 }, arts());
    case 'vendla:1': return healing({ attack_speed: speed(), heal_damage: 0.5 }, arts());
    case 'hbisc2:2': return healing({ atk_scale: pct(/deals ([\d.]+)%/), period: 1, heal_tick: 1, heal_damage: 0.5 }, tick(2));
    case 'reed2:2': return healing({ atk_scale: pct(), period: 1.5, heal_tick: 1.5, heal_damage: 0.5 }, tick());
    case 'reed2:3': return healing({ atk: buff(), heal_damage: 0.5,
      cinder_dot: pct(/effect take ([\d.]+)%/), cinder_blast: pct(/defeated deal ([\d.]+)%/) }, arts(2));
    case 'titi:3': return healing({ atk: buff(), heal_damage: 0.5, wake: pct(/up to ([\d.]+)% ATK/) }, arts(2));
    case 'renatu:2': return healing({ atk: buff(), heal_damage: 0.5 }, arts(2));
    case 'renatu:1': return healing({ atk_scale: pct(), heal_damage: 0.5, heal_once: 1, heal_targets: 2 }, { kind: 'cast', nextAttack: true, type: 'Arts' });
    case 'amiya3:1': return healing({ attack_speed: speed(), heal_damage: 0.5, heal_area: pct() }, arts());
    case 'amiya3:2': return healing({ amiya_opening: pct(), skill_max_trigger_time: 1, atk: pct(/ATK \+([\d.]+)%/), heal_damage: 0.5 }, { kind: 'attack', type: 'True', targets: 2 });
  }
}

export function attachRecovery(operator: string, slot: number, level: SkillLevel, compiled: Compiled): Compiled {
  const { action, rank } = compiled;
  const text = level.description ?? '';
  if (!text) return compiled;
  const number = (re: RegExp) => Number(text.match(re)?.[1]);
  const pct = (re: RegExp) => number(re) / 100;
  const add = (params: Values, fallback?: ArchivedAction): Compiled => {
    if (!Object.values(params).every(Number.isFinite)) return compiled;
    const attack = action ?? fallback;
    return { rank: { ...rank, ...(attack ? { mixed_healing: 1 } : { healing: 1 }),
      ...(checkedHeals.has(operator + ':' + slot) && { damage_model: 1 }), ...params },
      action: attack ?? { kind: params.heal_once ? 'cast' : 'attack' } };
  };
  const physical: ArchivedAction = { kind: 'attack', type: 'Physical' };
  const arts: ArchivedAction = { kind: 'attack', type: 'Arts' };
  const hp = () => pct(/(?:restore[s]?|recover[s]?)(?: HP by)? ([\d.]+)%/i);
  switch (operator + ':' + slot) {
    case 'kalts:2': return add({ heal_scale: 1, owner_speed: number(/ASPD \+(\d+)/), ...(!action && { atk: 0, attack_speed: number(/ASPD \+(\d+)/) }) });
    case 'kalts:1': case 'kalts:3': return add({ heal_scale: 1, ...(!action && { atk: 0 }) });
    case 'bstalk:1': return add({ token_restore: 1, heal_once: 1 });
    case 'blkngt:1': return add({ token_regen: hp(), regen_targets: 1, no_heal_total: 1 });
    case 'vigil:2': return add({ token_restore: pct(/restore (\d+)%/), heal_once: 1 });
    case 'necras:3': return add({ token_restore: pct(/restore (\d+)%/), heal_once: 1 });
    case 'mlyss:2': return add({ copied_regen: hp(), regen_targets: 1 });
    case 'nasti:2': return add({ heal_flat: 1, heal_once: 1 });
    case 'nasti:3': return add({ token_regen: 0.02, regen_targets: 1 });
    case 'surtr:3': return add({ heal_once: 1, heal_flat: number(/Max HP \+(\d+)/) });
    case 'excu2:3': return add({ reaper: number(/effectiveness to (\d+) times/) });
    case 'titi:2': return add({ heal_damage: 0.5, heal_tick: 1 });
    case 'hsgma2:2': return add({ shield_contact: pct(/on contact, dealing ([\d.]+)%/), shield_drain: pct(/recovers HP equal to ([\d.]+)%/), heal_tick: 0.5 });
    case 'tanya:1': return add({ ep_flat: number(/recovers (\d+) Elemental/) });
    case 'philae:1': return add({ injury_shield: number(/up to (\d+) Elemental/) });
    case 'ardign:1': case 'gyuki:1': case 'sidero:1':
      return add({ heal_once: 1, heal_hp: hp() });
    case 'nothin:1': case 'snakek:2': case 'utage:1': return add({ regen_hp: hp() });
    case 'svrash:2': return add({ regen_hp: hp() }, { ...physical, melee: true, permanent: true });
    case 'sidero:2': return add({ regen_hp: hp() }, arts);
    case 'zumama:3': case 'makiri:2': case 'hpsts:1': case 'f12yin:2':
      return add({ regen_hp: hp() }, physical);
    case 'kirara:2': return add({ regen_talent: number(/increases to ([\d.]+) times/) });
    case 'yak:1': return add({ flat_regen: number(/HP by (\d+) per/), regen_targets: 1 }, physical);
    case 'rdoc:1': return add({ heal_once: 1, heal_scale: pct(/by (\d+)%/) });
    case 'marcil:1': return add({ heal_scale: 1 }, { ...arts, targets: 'area' });
    case 'makoto:1': return add({ heal_scale: pct(/heals them for (\d+)%/), heal_once: 1 });
    case 'makoto:3': return add({ heal_scale: pct(/in range for (\d+)%/), heal_targets: 4, heal_tick: 1 });
    case 'flameb:1': case 'mudrok:2': case 'hodrer:1':
      return add({ heal_once: 1, heal_hp: hp() }, { kind: 'cast', nextAttack: true, type: 'Physical' });
    case 'humus:1': return add({ heal_once: 1, heal_flat: number(/recovers (\d+) HP/) });
    case 'hodrer:3': return add({ heal_hp: hp(), max_hp_buff: pct(/Max HP \+(\d+)%/) });
    case 'varkis:2': case 'hpsts:2': return add({ heal_hp: hp() }, physical);
    case 'gvial2:1': case 'strong:2': case 'tiger:2': case 'oxi:2':
      return add({ heal_damage: pct(/([\d.]+)% of (?:the )?damage dealt/i), ...(operator === 'oxi' && { heal_once: 1 }) });
    case 'nightm:1': return add({ heal_damage: pct(/([\d.]+)% of damage dealt/), heal_targets: number(/at most (\d+) allies/) }, arts);
    case 'ascln:3': case 'highmo:2': return add({ heal_once: 1, heal_hp: hp() });
    case 'ulpia:2': return add({ heal_once: 1, triggered_heal: number(/increases to ([\d.]+)x/) });
    default: return compiled;
  }
}
