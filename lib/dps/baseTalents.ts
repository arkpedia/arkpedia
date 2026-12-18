import data from '../../config/dps-base-talents.json';
import type { Build } from './calculator';
import type { moduleData } from './modules';
import { say, type ModelText } from './strings';

type Gear = ReturnType<typeof moduleData>;
type Board = Record<string, number>;
type Candidate = { e: number; l: number; p: number; v: Board };
const archive = data as unknown as Record<string, { slots: Record<number, Candidate[]>; rank?: number[] }>;
const toggles = {
  aroma: 'first', blemsh: 'sleep', ceylon: 'water', flamtl: 'dodge', mizuki: 'lowInRange',
  spikes: 'drone', blitz: 'stun', coldst: 'pause2', glacus: 'drone', hamoni: 'blockedAny',
  melnte: 'second', liesel: 'splash', orchd2: 'firstFifty', tmoris: 'slowFear', toddi: 'sarkaz',
  strong: 'infected', varkis: 'lowerRatio', jaksel: 'dodge', ines: 'steal', milu: 'ranged', ray: 'sandbeast',
} as const;
function clamp(value: number | undefined, min: number, max: number, fallback = min) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value!))) : fallback;
}

// Slot zero can belong to both a hidden trait and a talent (SIE-X).
// Never read stage 1 as a talent or import an unrelated module's field.
export function talentOptions(b: Build, gear: Gear) {
  const id = b.operator;
  // ASPD changes alone do not change a next-attack packet. DEC-Y's
  // full-stack ATK bonus still matters to Lightchaser's S2.
  if (id === 'halo' && b.skill === 1 || id === 'halo2' && b.skill === 2 && !gear?.extra.atk) return;
  if ((id === 'flamtl' || id === 'svash2') && b.skill !== 3 || id === 'lmlee' && b.skill === 2 || id === 'haini' && b.skill !== 2) return;
  const row = archive[id];
  if (!row || !b.skill || (id === 'sidero' && b.skill !== 2) || (id === 'rmixer' && b.skill === 3)) return;
  const read = (index: number) => row.slots[index]?.findLast(c =>
    (b.elite > c.e || b.elite === c.e && b.level >= c.l) && b.potential >= c.p)?.v;
  const slot = ['cqbw', 'tmoris', 'blemsh', 'mizuki'].includes(id) ? 1 : 0;
  const base = read(slot);
  if (!base || id === 'swire2' && !base.max_stack_cnt || id === 'spikes' && base.atk_scale === 1) return;
  const upgrade = b.stage >= 2 ? gear?.talents[slot] : undefined;
  const a = upgrade ? { ...base, ...upgrade } : base;
  const z = slot === 0 && read(1) ? { ...read(1), ...gear?.talents[1] } : undefined;
  const key = toggles[id as keyof typeof toggles];
  const condition = id === 'inside' ? say('talent.deployed', { n: a.duration })
    : id === 'renatu' ? say('talent.inRange', { n: a.trigger_delay })
    : id === 'laios' ? say(upgrade?.def_penetrate ? 'talent.sameNearby' : 'talent.sameKill')
    : id === 'lemuen' && z ? say('talent.deployed', { n: z.interval })
    : id === 'odda' ? say('talent.physicalHits', { n: a.count })
    : id === 'sidero' ? say('talent.afterKills', { n: a.times })
    : id === 'fartth' ? say('talent.safe', { n: a.delay })
    : id === 'hamoni' && b.skill === 2 ? undefined : key && say(`talent.${key}`);
  const other = id === 'lemuen' && b.skill !== 2 && a.damage_scale > 1 ? say('talent.wanted')
    : id === 'cqbw' ? say('talent.stunRange') : id === 'heyak' ? say('talent.aerial')
    : id === 'orchd2' && z ? say('talent.adjacentRedeploy', { n: z.atk_duration }) : undefined;
  const counter = (label: ModelText, max: number, min = 0, seconds = 0) => ({
    label, min, max, seconds, count: clamp(b.talentStacks, min, max),
  });
  const stacks = id === 'swire2' ? counter(say('talent.paid'), a.max_stack_cnt)
    : id === 'halo' ? counter(say('talent.elapsed'), a.max_stack_cnt, 0, a.interval)
    : id === 'halo2' ? counter(say('talent.slows'), a.max_stack_cnt)
    : id === 'haini' ? counter(say('talent.affected'), 4)
    : id === 'dagda' ? counter(say('talent.glasgow'), Math.ceil((a.atk_up_max_value - a.atk_scale) / a.atk_up_each_time - 1e-9))
    : id === 'lmlee' ? counter(say('talent.lee'), 2)
    : id === 'excu2' && z ? counter(say('talent.laterano'), z.add_count_max_stack, 1)
    : id === 'demetr' ? counter(say('talent.reduction'), a[b.skill === 2 ? 'attack@s2_limited_stack_cnt' : 'attack@limited_stack_cnt'])
    : id === 'hadiya' ? counter(say('talent.dp'), a.max_stack_cnt, 2)
    : id === 'chiave' ? counter(say('talent.robots'), 8)
    : id === 'rmixer' ? counter(say('talent.recent', { seconds: a.duration }), a.max_stack_cnt)
    : id === 'whitw2' ? counter(say('talent.elapsed'), 3, 0, a.interval)
    : id === 'rockr' ? counter(say('talent.elapsed'), a.max_stack_cnt, 0, a.interval)
    : id === 'ray' && z ? counter(say('talent.same'), z.max_stack_cnt)
    : id === 'bibeak' || id === 'crow' ? counter(say('talent.kills'), a.max_stack_cnt)
    : id === 'kichi' ? counter(say('talent.kinds'), a.max_stack_cnt) : undefined;
  const rank = b.skill === 2 || id === 'svash2' ? row.rank?.[b.rank - 1] : undefined;
  const hp = id === 'phenxi' ? { label: say('talent.ownHp'), value: clamp(b.talentHp, 1, 100, 50) } : id === 'demetr' || id === 'morgan' ? {
    label: say(id === 'demetr' ? 'talent.enemyHp' : 'talent.ownHp'),
    value: clamp(b.talentHp, 1, 100, Math.round(100 * (1 - (rank ?? 0)))),
  } : undefined;
  return { a, z, stacks, condition, other, hp, rank, upgrade };
}

export function bonusAmmo(b: Build, gear: Gear) {
  if (b.operator === 'inside') return b.moduleTalentActive ? talentOptions(b, gear)?.a.self_ammo ?? 0 : 0;
  if (b.operator !== 'lemuen' && b.operator !== 'excu2') return 0;
  const choice = talentOptions(b, gear);
  return (choice?.z?.add_count ?? 0) * (choice?.stacks?.count ?? Number(!!b.moduleTalentActive));
}

export function applyBaseTalent(b: Build, gear: Gear, s: Board, notes: ModelText[]) {
  const options = talentOptions(b, gear);
  if (!options) return false;
  const { a, z, stacks, condition, other, hp, rank, upgrade } = options;
  const active = !!b.moduleTalentActive;
  const status = (label: ModelText, on: boolean) =>
    notes.push(say('talent.state', { label, state: say(on ? 'module.on' : 'module.off') }));
  if (condition) status(condition, active);
  if (other) status(other, !!b.talentSecondary);
  const n = stacks?.count ?? 0;
  if (stacks && !(b.operator === 'ray' && b.skill === 3)) notes.push(say(stacks.seconds ? 'talent.seconds' : 'talent.number',
    { label: stacks.label, n: stacks.seconds ? n * stacks.seconds : n }));
  if (hp) notes.push(say('talent.hp', { label: hp.label, n: hp.value }));
  const attack = (v: number) => { s.atk = (s.atk ?? 0) + v; };
  const speed = (v: number) => { s.attack_speed = (s.attack_speed ?? 0) + v; };
  const scale = (v: number) => { s.module_scale = (s.module_scale ?? 1) * v; };
  const damage = (v: number) => { s.module_damage = (s.module_damage ?? 1) * v; };
  const id = b.operator;
  if (id === 'ray' && z) attack(n * z.atk);
  if (id === 'orchd2' && b.talentSecondary && z) attack(z.atk);
  if (id === 'lemuen') {
    if (active && z) attack(z.atk);
    const wanted = b.skill === 2 ? b.variableMode === 1 : b.talentSecondary;
    if (wanted) damage(a.damage_scale + (a.damage_scale_add ?? 0));
    if (b.skill === 3) {
      s.skip_scope = 1;
      notes.push(say('talent.bombard'));
    }
    return !!(wanted && upgrade || active && gear?.talents[1]);
  }
  if (condition && !active) return !!(gear?.talents[1] && (id === 'ray' && n || id === 'orchd2' && b.talentSecondary));
  switch (id) {
    case 'aroma':
      if (b.skill === 1) scale(a.damage_scale);
      else notes.push(say('talent.firstOnly', { n: Math.round(a.damage_scale * 100) }));
      break;
    case 'blemsh':
      // The sleeping-target multiplier is attached to damage. Healing
      // continues to use Blemishine's own ATK, even when hitting Sleep.
      s.atk_scale = (s.atk_scale ?? 1) * a.atk_scale;
      if (s.followup_scale) s.followup_scale *= a.atk_scale;
      break;
    case 'ceylon': attack(a['celyon_t_1[map].atk']); break;
    case 'dagda': s.proc_scale = Math.min(a.atk_up_max_value, a.atk_scale + n * a.atk_up_each_time); break;
    case 'flamtl':
      s.hits = 2;
      damage(a['attack@atkscale_t1+.atk_scale'] ?? 1);
      notes.push(say('talent.dodgeState'));
      break;
    case 'laios': s.def_penetrate = a.def_penetrate; break;
    case 'lmlee': speed(a['lmlee_t_1[self].attack_speed'] * n); break;
    case 'mizuki': attack(a.atk); break;
    case 'renatu': damage(a.damage_scale); break;
    case 'phenxi': {
      for (const i of [2, 1]) {
        const prefix = 'phenxi_t_1[peak_' + i + '].peak_performance.';
        if (hp!.value > a[prefix + 'hp_ratio'] * 100) {
          attack(a[prefix + 'atk']);
          break;
        }
      }
      break;
    }
    case 'swire2':
      attack(n * a.atk);
      // MER-Y can already be fully stacked before activation. Otherwise
      // each selected payment feeds both the module and talent.
      if (gear?.code === 'MER-Y' && !b.moduleActive)
        attack(Math.min(n, gear.extra.max_stack_cnt) * gear.extra.atk);
      break;
    case 'inside': notes.push(say('talent.ammoBonus', { n: a.self_ammo })); break;
    case 'haini':
      if (s.final_scale) s.final_scale = 1 + (s.final_scale - 1) * (1 + n * rank!);
      break;
    case 'halo': case 'halo2':
      speed(n * a.attack_speed);
      if (id === 'halo2' && n === a.max_stack_cnt && gear?.extra.atk) attack(gear.extra.atk);
      break;
    case 'svash2':
      notes.push(say('talent.fragileFollow', { n: Math.round(100 * (rank! - 1)) }));
      return false; // The module ATK upgrade is handled separately.

    case 'excu2':
      s.module_bonus_hit = a.prob;
      s.module_bonus_ignore = a.def_penetrate_fixed ?? 0;
      notes.push(say('module.ammo', { chance: Math.round(a.prob * 100), step: Math.round(a.prob_add * 100) }));
      break;
    case 'fmout':
      if (b.moduleRoll === 'atk') attack(a.atk);
      if (b.moduleRoll === 'speed') speed(a.attack_speed);
      notes.push(say(b.moduleRoll === 'atk' ? 'module.atkRoll' : b.moduleRoll === 'speed' ? 'module.speedRoll' : 'module.hpRoll'));
      break;
    case 'hadiya': // Deployment and the selected equipment alteration or S2 activation each count once.
      notes.push(say('talent.dpMinimum'));
      attack(n * a.atk);
      break;
    case 'chiave': attack(n * a.atk); break;
    case 'demetr':
      s.def_factor = n * a['attack@def'];
      damage(1 + a.max_add_on_scale * Math.min(1, (1 - hp!.value / 100) / (1 - a.max_hp_ratio)));
      break;
    case 'morgan': attack(a.min_atk * Math.min(1, (1 - hp!.value / 100) / (1 - a.min_hp_ratio))); break;
    case 'rmixer': speed(n * a.attack_speed); break;
    case 'whitw2': // https://prts.wiki/w/荒芜拉普兰德 — multiplier on the cap, not an ATK stat.
      if (n) {
        s.module_drone = (gear?.trait.max_atk_scale ?? 1.1) * a.scale;
        if (n === 3) s.drones += 1;
        s.skip_scope = 1;
        notes.push(say('talent.lock', { n: s.drones, percent: Number((s.module_drone * 100).toFixed(1)) }));
      }
      break;
    case 'glacus':
      if (rank) {
        s.atk_scale = rank;
        s.skip_scope = 1;
        s.damage_model = 0;
        notes.push(say('talent.emp'));
      }
      scale(a.atk_scale);
      break;
    case 'milu': {
      const i = notes.findIndex(note => 'key' in note && note.key === 'note.talent.meleeEnemy');
      if (i >= 0) notes.splice(i, 1);
      scale(a.atk_scale);
      break;
    }
    case 'spikes': case 'coldst': case 'blitz': case 'hamoni': case 'toddi': case 'strong':
      scale(a.atk_scale); break;
    case 'liesel': // https://prts.wiki/w/复奏 — splash bonus never increases the later DoT.
      if (b.skill === 2) s.atk_scale *= a.damage_scale;
      else damage(a.damage_scale);
      break;
    case 'melnte': case 'tmoris': damage(a.damage_scale); break;
    case 'cqbw': if (b.talentSecondary) damage(a.damage_scale); else return false; break;
    case 'heyak': if (b.talentSecondary) scale(a.atk_scale); else return false; break;
    case 'orchd2': scale(a.power_attack_scale); return !!(gear?.talents[1] && b.talentSecondary);
    case 'odda': attack(a.atk); break;
    case 'varkis': scale(a.talent_atk_scale); break;
    case 'bibeak': case 'crow':
      speed(n * a.attack_speed);
      if (a.atk) attack(a.atk * (id === 'crow' ? Number(n === a.max_stack_cnt) : n));
      break;
    case 'kichi': damage(1 + a.damage_scale * n); break;
    case 'rockr':
      attack(a.atk * n);
      if (gear?.extra.attack_speed && n === a.max_stack_cnt) speed(gear.extra.attack_speed);
      break;
    case 'jaksel': speed(a['charge_atk_speed_on_evade.attack_speed']); break;
    case 'fartth': attack(a.atk); speed(a.attack_speed ?? 0); break;
    case 'sidero': speed(a.attack_speed); break;
    case 'ines': s.module_flat = a.steal_atk; break;
    case 'ray': damage(1 + a.damage_scale); return !!upgrade || !!gear?.talents[1] && n > 0;
  }
  return !!upgrade && (!stacks || n > 0 || id === 'demetr');
}
