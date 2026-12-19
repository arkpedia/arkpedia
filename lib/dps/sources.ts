import { mitigate, type DamageType, type Target } from './calculator';
import { say, type ModelText } from './strings';
type Values = Record<string, number>;
export type DamageUnit = 'attack' | 'volley' | 'tick' | 'pulse' | 'wave' | 'cast'
  | 'activation' | 'detonation' | 'retaliation' | 'stack' | 'trigger' | 'deployment';
export interface SourceInputs {
  id: string;
  slot: number;
  atk: number;
  interval: number;
  target: Target;
  skill: Values;
  talent: Values;
  second: Values;
  trait: Values;
  proc: boolean;
  inRange: boolean;
  traitActive: boolean;
  penetrationStacks: number;
  rangedLord?: boolean;
}
export const elements: Record<string, string> = Object.fromEntries(
  Object.entries({
    Rampage: 'caledo',
    Necrosis: 'phonor threye cello kaitou nymph logos ebnhlz philae',
    Burn: 'warmy blaze2 yu ifrit bobb vvana oxi',
    'Nervous Impairment': 'phatm2 graceb christ mantra thorns cairn',
    Corrosion: 'mlyss thumpy clemnt tanya botany',
  }).flatMap(([kind, names]) => names.split(' ').map((name) => [name, kind])),
);

// A named damage source has its own cadence. A null cadence means one discrete
// activation, not a repeating attack at the operator's normal attack interval.
export function sourceAction({
  id,
  slot,
  atk,
  interval,
  target: t,
  skill: s,
  talent: a,
  second: b,
  trait: m,
  proc,
  inRange,
  traitActive,
  penetrationStacks,
  rangedLord,
}: SourceInputs): {
  parts: Record<DamageType, number>;
  injury: number;
  cadence: number | null;
  strikes: number;
  volley?: { beforeDefense: number; def: number };
  unit: DamageUnit;
  name: ModelText;
  note: ModelText[];
} | null {
  const bursting = t.burst === elements[id];
  const locked = t.burst !== 'None';
  const parts: Record<DamageType, number> = { Physical: 0, Arts: 0, True: 0, Elemental: 0 };
  let rawInjury = 0,
    cadence: number | null = interval,
    name: ModelText = say('source.normalAttack');
  let note: ModelText[] = [],
    focus = false;
  let unit: DamageUnit = 'attack';
  let injuryAmp = 1;
  let strikes = 1;
  let volley: { beforeDefense: number; def: number } | undefined;
  const amount = (type: DamageType, scale: number) => mitigate(atk * scale, type, t);
  const hit = (type: DamageType, scale = 1, count = 1) => {
    parts[type] += amount(type, scale) * count;
    strikes = Math.max(strikes, count);
  };
  const art = () => hit('Arts');
  const trigger = (label: ModelText, damageUnit: DamageUnit) => {
    name = label;
    unit = damageUnit;
    cadence = null;
  };
  const field = (label: ModelText, period: number, damageUnit: 'tick' | 'pulse' | 'wave' = 'tick') => {
    name = label;
    unit = damageUnit;
    cadence = period;
  };
  if (['threye', 'bobb', 'botany', 'cello'].includes(id) && t.tier !== 'Grunt')
    injuryAmp *= m.ep_damage_scale ?? 1;
  if (
    !slot &&
    ![
      'chen',
      'angel',
      'ela',
      'phonor',
      'thumpy',
      'oxi',
      'cello',
      'cairn',
      'yu',
      'ifrit',
      'logos',
      'thorns',
      'vvana',
      'mlyss',
    ].includes(id)
  )
    return null;
  switch (id) {
    case 'chen': {
      const scale = s.atk_scale ?? 1;
      hit('Physical', scale, slot === 0 ? 2 : (s.times ?? 1));
      if (slot === 2) hit('Arts', scale);
      if (slot) {
        trigger(say(`source.chen.${slot as 1 | 2 | 3}`), 'cast');
        parts.Physical *= m.damage_scale ?? 1;
        parts.Arts *= m.damage_scale ?? 1;
      }
      note = [say(slot === 3 ? 'note.chen.sameTarget' : 'note.oneTarget')];
      break;
    }
    case 'angel': {
      const shots = s['attack@times'] ?? s.times ?? 1;
      const scale = (s['attack@atk_scale'] ?? s.atk_scale ?? 1) * (traitActive ? (m.atk_scale ?? 1) : 1);
      const ignore = (a.def_penetrate_fixed ?? 0) * Math.min(penetrationStacks, a.max_stack_cnt ?? 0);
      strikes = shots;
      volley = { beforeDefense: atk * scale, def: Math.max(0, t.def - ignore) };
      parts.Physical = shots * mitigate(volley.beforeDefense, 'Physical', { ...t, def: volley.def });
      if (slot) {
        name = say('source.volley', { shots });
        unit = 'volley';
      }
      if (slot === 1) trigger(say('source.chargedVolley'), 'volley');
      note = [say('note.angel.shots'), ...(slot === 1 ? [say('note.angel.charged')] : [])];
      break;
    }
    case 'phonor':
      art();
      rawInjury = a['attack@dark_damage_value'] ?? 0;
      parts.Arts *= a.damage_scale ?? 1;
      note = [say('note.phonor')];
      break;
    case 'caledo':
      if (slot === 1) trigger(say('source.chargedStrike'), 'attack');
      hit('Physical', s.atk_scale ?? 1);
      rawInjury = atk * (s.ep_damage_ratio && slot === 1 ? s.ep_damage_ratio : s['attack@ep_damage_ratio']);
      injuryAmp *= m.ep_damage_scale ?? 1;
      note = [slot === 2 ? say('extra.caleido', { ratio: Math.round(s.ep_damage_ratio * 100) }) : say('note.caledo')];
      break;
    case 'graceb':
      if (slot === 2) {
        trigger(say('source.chargedTripleStrike'), 'attack');
        hit(bursting ? 'Elemental' : 'Physical', s.atk_scale, 3);
        break;
      }
      hit('Physical', s['attack@atk_scale'], 2);
      rawInjury = parts.Physical * s.ep_damage_ratio;
      name = say('source.twoStrikes');
      note = [say('note.graceb')];
      break;
    case 'kaitou':
    case 'nymph':
    case 'warmy':
    case 'christ':
      if (id === 'nymph' && slot === 3) {
        hit(bursting ? 'Elemental' : 'Arts');
      } else if (id === 'nymph' && slot === 2) {
        trigger(say('source.primaryAndSplash'), 'cast');
        hit('Arts', s.atk_scale, 2);
        rawInjury = parts.Arts * s.ep_damage_ratio;
      } else if (id === 'christ' && slot === 2) {
        field(say('source.sensorySpiritTick'), s.interval);
        hit('Arts', s.atk_scale);
        if (bursting) hit('Elemental', s.atk_scale_ep);
      } else {
        art();
        rawInjury = parts.Arts * (s['attack@ep_damage_ratio'] ?? 0);
        if (bursting) hit('Elemental', s['attack@extra_ep_damage_scale'] ?? s['attack@ep_damage_scale'] ?? 0);
      }
      if (bursting) {
        parts.Arts *= m.damage_scale ?? 1;
        parts.Elemental *= m.damage_scale ?? 1;
      }
      note = [say('note.spirit')];
      break;
    case 'philae':
      trigger(say('source.retaliation'), 'retaliation');
      hit('Arts', s.atk_scale);
      rawInjury = atk * s.ep_damage_ratio;
      note = [say('note.philae', { cooldown: s.aoe_cd })];
      injuryAmp *= m.ep_damage_scale ?? 1;
      break;
    case 'tanya':
      trigger(say('source.crackingDamStack'), 'stack');
      rawInjury = atk * s.ep_damage_ratio;
      injuryAmp *= m.ep_damage_scale ?? 1;
      note = [say('note.tanya')];
      break;
    case 'threye':
    case 'bobb':
    case 'botany':
      if (slot === 1) {
        trigger(say('source.empoweredAttack'), 'attack');
        hit('Arts', s.atk_scale);
        rawInjury = atk * s.ep_damage_ratio;
        if (id === 'botany' && !bursting) {
          hit('Arts', s['botany_s1_extra.atk_scale']);
          rawInjury += atk * s['botany_s1_extra.ep_damage_ratio'];
        }
        break;
      }
      if (id === 'threye') {
        art();
        rawInjury = atk * s['attack@ep_damage_ratio'];
        note = [say('note.threye')];
        break;
      }
      if (id === 'bobb') {
        field(say('source.burningFieldTick'), 1);
        hit('Arts', s['attack@atk_scale']);
        rawInjury = atk * s['attack@ep_damage_ratio'];
        note = [say('note.bobb')];
        break;
      }
      art();
      hit('Physical', s['attack@extra_atk_scale']);
      rawInjury = atk * s['attack@ep_damage_ratio'];
      break;
    case 'mlyss':
      hit('Physical');
      rawInjury = parts.Physical * (m.ep_damage_ratio ?? 0);
      note = [say('note.mlyss')];
      break;
    case 'skadi2':
      if (slot !== 3) return null;
      field(say('source.trueDamageAura'), 1);
      hit('True', s.atk_scale);
      note = [say('note.skadi2')];
      break;
    case 'ifrit': {
      const arts = mitigate(atk, 'Arts', { ...t, res: Math.max(0, t.res * (1 + (a.magic_resistance ?? 0))) });
      parts.Arts = arts;
      rawInjury = arts * (m.ep_damage_ratio ?? 0);
      if (bursting) hit('Elemental', m.element_atk_scale ?? 0);
      break;
    }
    case 'logos': {
      const debuffed = { ...t, res: Math.max(0, t.res + (b.magic_resistance ?? 0)) };
      parts.Arts = mitigate(atk + (b.atk_addition ?? 0), 'Arts', debuffed);
      note = [say('note.logos')];
      lexicalEvolution(parts, atk, a, b, debuffed, note);
      rawInjury = parts.Arts * (m.ep_damage_ratio ?? 0);
      break;
    }
    case 'ebnhlz':
      trigger(say('source.oldDayRemnant'), 'detonation');
      hit('Arts', s.atk_scale);
      rawInjury = parts.Arts * (m.ep_damage_ratio ?? 0);
      note = [say('note.ebnhlz')];
      break;
    case 'blaze2':
      if (slot === 3) {
        art();
        if (bursting) hit('Elemental', s['attack@atk_scale']);
        name = say('source.ammunitionHit');
        break;
      }
      if (slot === 2) {
        field(say('source.burningFieldTick'), 1);
        hit('Arts', s.atk_scale);
        rawInjury = parts.Arts * s.element_damage_scale;
        note = [say('note.blaze2.field')];
        break;
      }
      field(say('source.allyCentredPulse'), s.interval, 'pulse');
      hit('Arts', s.atk_scale);
      rawInjury = parts.Arts * s.element_multiplier;
      note = [say('note.blaze2.pulse')];
      break;
    case 'mantra':
      if (slot === 3) {
        trigger(say('source.paralysisOverflow'), 'trigger');
        hit('Elemental', s.atk_scale);
        note = [say('note.mantra.overflow')];
        break;
      }
      if (slot === 2) {
        hit('Arts', s['attack@atk_scale']);
        rawInjury = parts.Arts * s['attack@ep_damage_ratio'];
        if (bursting) {
          hit('Elemental', s['attack@element_atk_scale']);
          parts.Elemental *= m.damage_scale ?? 1;
          parts.Arts *= m.damage_scale ?? 1;
        }
        name = say('source.primaryChainHit');
        note = [say('note.mantra.chain')];
        break;
      }
      trigger(say('source.resonanceCollapse'), 'cast');
      hit('Arts', s.atk_scale);
      rawInjury = parts.Arts * s.ep_damage_ratio;
      if (bursting) {
        hit('Elemental', s.element_atk_scale);
        parts.Arts *= m.damage_scale ?? 1;
        parts.Elemental *= m.damage_scale ?? 1;
      }
      break;
    case 'cello':
      injuryAmp *= 1 + ((b.ep_damage_scale ?? 1) - 1) * (s.scale_delta_to_one ?? 1);
      if (slot === 1) {
        trigger(say('source.goldenEcstasy'), 'cast');
        if (locked) {
          note = [say('note.cello.held')];
          break;
        }
        hit('Arts', s.atk_scale);
        rawInjury = atk * s.ep_damage_ratio;
      } else if (slot === 2) {
        name = say('source.requiemMassAttack');
        art();
        rawInjury = atk * s.ep_damage_ratio;
      } else {
        field(slot === 3 ? say('source.liberalTangoAura') : say('source.talentAura'), 1);
        rawInjury = atk * (a.ep_damage_ratio ?? 0);
      }
      note = [say(slot === 1 ? 'note.cello.1' : slot === 2 ? 'note.cello.2' : 'note.cello.aura')];

      break;
    case 'yu':
      injuryAmp *= m.ep_damage_scale ?? 1;
      if (slot) {
        trigger(say('source.retaliation'), 'retaliation');
        rawInjury = atk * s.ep_damage_ratio;
      } else {
        field(say('source.blockedEnemyAura'), a['yu_t_1[enemy].interval'] ?? 1);
        hit('Arts', a['yu_t_1[enemy].atk_scale'] ?? 0);
        rawInjury = atk * (a['yu_t_1[enemy].ep_damage_ratio'] ?? 0);
      }
      note = [say('note.yu')];
      break;
    case 'thumpy':
      if (slot) {
        field(slot === 2 ? say('source.glueTick') : say('source.conveyorTick'), s.interval);
        hit('Physical', s.atk_scale);
      } else hit('Physical');
      rawInjury = atk * (a['ep_damage_ratio[trigger]'] ?? 0);
      note = [say('note.thumpy')];
      break;
    case 'thorns': {
      hit('Physical', rangedLord ? .8 : 1);
      rawInjury = parts.Physical * (m.ep_damage_ratio ?? 0);
      note = [say(rangedLord ? 'note.archive.lord' : 'note.thorns')];
      break;
    }
    case 'vvana': {
      const factor = t.tier === 'Grunt' ? 1 : (a.super_scale ?? 1);
      hit('Arts', 1, slot ? 2 : 1);
      parts.Arts *= 1 + (a.damage_scale_m ?? 0) * factor;
      rawInjury = parts.Arts * (a.ep_damage_ratio_m ?? 0) * factor;
      if (bursting) hit('Elemental', m.ep_damage_ratio ?? 0, slot ? 2 : 1);
      if (slot) note = [say('note.vvana')];
      break;
    }
    case 'oxi':
      if (slot) {
        field(say('source.fireWave'), s.normal_interval, 'wave');
        hit(bursting ? 'Elemental' : 'Arts', s.heatwave_atk_scale);
      } else art();
      rawInjury = parts.Arts * (a.ep_damage_ratio ?? 0);
      note = [say('note.oxi')];
      break;
    case 'clemnt':
      if (slot === 2) {
        field(say('source.whirlpoolTick'), 1);
        hit('Physical', s['attack@physical_atk_scale']);
        rawInjury = s['attack@water_element'];
      } else {
        hit('Physical', s['attack@atk_scale']);
        rawInjury = parts.Physical * s['attack@ep_damage_ratio'];
      }
      note = [say('note.clemnt')];
      break;
    case 'cairn':
      field(slot ? say('source.s2Pulse') : say('source.blockedEnemyAura'), 1, slot ? 'pulse' : 'tick');
      injuryAmp *= m.ep_damage_scale ?? 1;
      if (slot) hit('Arts', s.atk_scale);
      rawInjury = atk * (slot ? s.ep_damage_ratio : (a.ep_damage_ratio ?? 0));
      note = [say('note.cairn')];
      break;
    case 'ela':
      if (!slot || slot === 3) {
        // No mine activation is scheduled. Each possible bullet resolves
        // DEF and the minimum damage floor before probability weighting.
        const chance = b.prob ?? 0;
        parts.Physical = (1 - chance) * amount('Physical', 1) + chance * amount('Physical', b.atk_scale ?? 1);
        if (slot) name = say('source.ammunitionHit');
        if (chance) note.push(say('note.talent.expected', { chance: Math.round(100 * chance) }));
        break;
      }
      trigger(say('source.grzmotMine'), 'trigger');
      note = [say('note.ela')];
      break;
    case 'rfrost':
    case 'wulfen':
    case 'doroth':
    case 'robin':
      trigger(say('source.trapDetonation'), 'trigger');
      {
        const target =
          (id === 'doroth' && slot === 1) || (id === 'wulfen' && slot === 2)
            ? { ...t, def: t.def * (1 + s.def) }
            : t;
        strikes = id === 'wulfen' && slot === 2 ? 2 : 1;
        parts[id === 'doroth' && slot === 3 ? 'Arts' : 'Physical'] =
          strikes *
          mitigate(
            atk * (s.trap_atk_scale ?? s.atk_scale) * (proc ? (m.atk_scale ?? 1) : 1),
            id === 'doroth' && slot === 3 ? 'Arts' : 'Physical',
            target,
          );
      }
      note = [say('note.trap')];
      if (id === 'rfrost' && slot === 2 && inRange) {
        hit('Physical', s.atk_scale, s.times);
        strikes = 1 + s.times;
        name = say('source.welcomeMat');
        note = [say('note.rfrost')];
      }
      break;
    case 'svash2':
      trigger(say('source.countergambitCast'), 'cast');
      hit('Physical', s.atk_scale);
      break;
    case 'phatom':
      if (slot === 2) {
        trigger(say('source.bloodyOpusOpening'), 'attack');
        hit('Physical');
        note = [say('note.phatom')];
      } else {
        trigger(say('source.nightRaidOnDeploy'), 'deployment');
        hit('Physical', s.atk_scale);
      }
      break;
    default:
      focus = true;
  }
  return focus
    ? null
    : {
        parts,
        injury: locked ? 0 : rawInjury * injuryAmp * Math.max(0.05, 1 - t.injuryRes / 100),
        cadence,
        strikes,
        ...(volley && { volley }),
        unit,
        name,
        note,
      };
}

// CCR-Y repeats the bonus shot even on one surviving target. For a group
// of identical enemies the expected share per target is unchanged.
// See https://prts.wiki/w/逻各斯 (语汇演化).
export function lexicalEvolution(parts: Pick<Record<DamageType, number>, 'Arts' | 'Elemental'>,
  atk: number, a: Values, b: Values, target: Target, notes: ModelText[]) {
  if (!a.prob) return;
  const rolls = a.emit_count ?? 1;
  const bonus = a.prob * rolls;
  parts.Arts += bonus * mitigate(atk * a.atk_scale + (b.atk_addition ?? 0), 'Arts', target);
  if (target.burst === 'Necrosis' && a.element_atk_scale)
    parts.Elemental += bonus * mitigate(atk * a.element_atk_scale, 'Elemental', target);
  notes.push(say('average.logos', { chance: Math.round(a.prob * 100), rolls }));
}
