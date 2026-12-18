// Compare the frozen partial-skill cohort against the browser calculator.
// Instructions and input layout are in docs/development/dps-audit.md.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import archive from '../../config/dps-profiles.json';
import { calculate, createBuild, initialTarget, normalize, type Profile } from '../../lib/dps/calculator';
import { moduleData } from '../../lib/dps/modules';
import { damageCasts, damagePerActivation, damageTimeline, simulateEnemyHp } from '../../lib/dps/damageTimeline';
import { healingMeasures } from '../../lib/dps/healing';
import { inEnglish } from '../../lib/dps/strings';
import { mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { activationOptions, type ActionTiming } from '../../lib/dps/timing';

type Row = {
  id: string; name: string; skill: string; skillId: string; region: 'en' | 'cn';
  slot: number; rank: number; highest: boolean; coverage: string;
  damage: number; hps: number | null; injury: number; dps: number | null;
};
type ModuleReport = { id: string; slot: number; stage: number; module: string; category: string; limitation: string };
type Board = { blackboard: { key: string; value: number }[] };
type Level = Board & { duration: number; description: string };
type Character = {
  talents: { candidates: (Board & { requiredPotentialRank: number })[] }[];
  skills: { skillId: string }[];
  phases: { attributesKeyFrames: Stats[] }[];
  favorKeyFrames: Stats[];
};
type Stats = { data: { atk: number; baseAttackTime: number } };
type Clip = { loop: string };
type Model = {
  animationRoles?: { skills?: Record<number, Clip>; attack?: Clip };
  hits?: Record<string, number[]>;
  animations?: Record<string, number>;
};
const [root, tables, manifest] = process.argv.slice(2);
assert(root && tables && manifest, 'Expected report root, pinned tables directory and SD manifest');
const read = (file: string) => readFileSync(file, 'utf8');
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const lines = <T>(file: string): T[] => read(file).trim().split('\n').map(line => JSON.parse(line));
const digest = (item: Board) => Object.fromEntries(item.blackboard.map(({ key, value }) => [key, value]));
const baseline = join(root, 'expanded/ranks.jsonl');
const modules = join(root, 'modules/modules.jsonl');
const roster = 'public/dps-roster.json';
const hashes = {
  baseline: hash(baseline), modules: hash(modules),
  roster: hash(roster), manifest: hash(manifest),
  projections: Object.fromEntries(['profiles', 'actions', 'modules', 'base-talents', 'secondary', 'timing', 'healing-extras'].map(k => [k, hash('config/dps-' + k + '.json')])),
};
const source = JSON.parse(read(join(root, 'expanded/summary.json'))).upstream;
assert.equal(source.revision, JSON.parse(read('data/upstream.lock.json')).repositories[source.repo].commit);
assert.equal(hashes.manifest, '28fd0afd42f85e46a61b96f42d00f2320dbfd0737f0d3194d577db603623a2dc', 'SD manifest changed');
function region(lang: string) {
  function table(name: string) {
    const file = lang + '/' + name + '_table.json';
    const path = join(tables, file);
    assert.equal(hash(path), source.hashes[file], file + ' changed since the baseline');
    return JSON.parse(read(path));
  }
  return {
    characters: { ...table('character'), ...table('char_patch').patchChars } as Record<string, Character>,
    skills: table('skill') as Record<string, { levels: Level[] }>,
  };
}
const regional = { en: region('en'), cn: region('cn') };
const models: Record<string, Model> = JSON.parse(read(manifest)).models;
const profiles = mergeCalculatorProfiles(JSON.parse(read(roster)), archive.operators as unknown as Profile[]);
const byId = new Map(profiles.map(p => [p.id, p]));
const cohort = lines<Row>(baseline).filter(r => r.slot && r.coverage === 'partial');
const scenarios: Record<string, string> = {
  'aosta': 'Unblocked enemies by default. Bleed refreshes until expiry and stops at the skill boundary.',
  'ascln': 'Starts on a fresh enemy. Stacks refresh on impact. Does not simulate enemy movement or post-skill damage.',
  'angel2': 'Allied ammunition procs depend on deployment and allied actions.',
  'aphris': 'One deployed repeater selectable. Multiple redirections require placement.',
  'archet:2': 'Ricochet damage per strike available. No enemy path or repeat allocation.',
  'aroma': 'Levitate, landing and aerial triggers are per event.',
  'bgsnow': 'Typewriter has its own attack and DEF reduction. Placement, uptime and overlap with the owner remain conditional.',
  'bluep': 'Simultaneous target poison refresh and end-of-skill tail are not inferred.',
  'cammou': 'Sustained lock baseline. New lock, travel, retargeting and ramp time vary per drone.',
  'kjera': 'Sustained lock baseline. New lock, travel, retargeting and ramp time vary per drone.',
  'malist': 'Sustained lock baseline. New lock, travel, retargeting and ramp time vary per drone.',
  'rockr': 'Sustained lock baseline. New lock, travel, retargeting and ramp time vary per drone.',
  'tmslot': 'Sustained lock baseline. New lock, travel, retargeting and ramp time vary per drone.',
  'gdglow': 'Expected drone lock, self-destruction and resets assume instantaneous travel and reacquisition.',
  'whitw2': 'Drone count and maximum bonus upgrades over deployment time are separate from the initial lock.',
  'malist:2': 'Empowered caster volley only. Does not assume an additional drone shot per strike.',
  'cerber:2': 'Same-target consecutive Reap bonuses need an uninterrupted chain. Displayed rate uses the opening hit.',
  'cerber:3': 'Same-target consecutive Reap bonuses need an uninterrupted chain. Displayed rate uses the opening hit.',
  'chen3:3': 'Minimum sword-wave damage only. HP-dependent excess and projectile path depend on the victim.',
  'chyue:2': 'Second hit requires Levitate. Does not infer control status or resistance.',
  'clemnt:1': 'Critical hits averaged after mitigation. No prediction of actual random outcomes or Corrosion cooldown.',
  'crosly:3': 'Target eligibility depends on marks and enemy distribution.',
  'dminon': 'Area placement, ground occupancy, incoming attacks and retreat timing are conditional.',
  'dolris': 'Additional damage requires allied Ave Mujica attacks in range.',
  'ebnhlz': 'Released charges depend on idle windows and availability of eligible targets.',
  'iris': 'Released charges depend on idle windows and availability of eligible targets.',
  'hamoni': 'Released charges depend on idle windows and availability of eligible targets.',
  'delphn': 'Released charges depend on idle windows and availability of eligible targets.',
  'etlchi:2': 'Overlap requires an eligible ally and both fields covering the same victim.',
  'lava2:2': 'Overlap requires an eligible ally and both fields covering the same victim.',
  'excu2': 'Expected extra hits include probability growth and one bonus round for the operator. Additional allies and ammo from dodges require a deployment or incoming attacks.',
  'firwhl:2': 'Burn field location, duration and refresh cannot be inferred from target count.',
  'ghost2': 'Substitute appearance, independent attacks and uptime require placement or death timing.',
  'kazema': 'Substitute appearance, independent attacks and uptime require placement or death timing.',
  'halo2': 'Linked-target damage and ASPD stacks require enemy movement and prior Slows.',
  'hdbell:2': 'Travel endpoints shown separately. No intervening path estimate.',
  'heyak:3': 'Travel endpoints shown separately. No intervening path estimate.',
  'headb2': 'Adjacent terrain and chain splash depend on layout.',
  'judge': 'Barrier and reactive damage require incoming attack timing.',
  'lin': 'Barrier and reactive damage require incoming attack timing.',
  'pianst': 'Barrier and reactive damage require incoming attack timing.',
  'lemuen': 'Wanted target, aim cancellation and reload depend on HP and prior tags.',
  'logos': 'One eligible execution and transfer can be priced at specified HP. Repeated executions require target state.',
  'makoto': 'End-of-form blast assumes normal ATK. S.E.E.S. area overlap and changing forms depend on ally and HP state.',
  'mlynar': 'No ally hit schedule, incoming attack schedule or decay from individual kills.',
  'morphs': 'Carlton defeats and Nightmare wake times require combat events. Empowered cast is a capped stack scenario.',
  'narant': 'Return time, bounce availability and nearby enemies are conditional.',
  'nearl2': 'Deployment and Blazing Sun need adjacent enemies. Previous deployment determines a possible extra hit.',
  'oblvns': 'Maximum note penetration selectable. Organ note separate. No Fever schedule or moving note tracking.',
  'oxi': 'Footprints, idle bonuses and successive retaliation stacks depend on incoming events.',
  'pasngr': 'No exact lightning distribution. One healthy-target trigger selectable and isolation bonus separate.',
  'pedro:1': 'Marked hit requires external Arts damage.',
  'phenxi:2': 'Incendiary mark overlap depends on distance.',
  'puzzle': 'Opening full HP attack separate. Stacking and refresh behavior depends on attack history.',
  'sbell2': 'Snow coverage, crossings and ground occupancy remain conditional.',
  'snhunt': 'Skill trigger modeled. Actual target lock and stationary eligibility are situational.',
  'swire2:3': 'Coins collected and randomly selected victims are not inferred.',
  'thorns': 'Melee and ranged poison values are distinct. Enemy class and previous attack history determine actual poison uptime.',
  'tocka': 'Triggered buff initial value and decay rate shown. Ally cast timing and chain transfer are not inferred.',
  'typhon': 'Finite totals apply penetration before each arrow. No switching or loss of contact.',
  'veen': 'Transposed and uncharged snapshots selectable. Charge combinations, per-victim exclusion and bounce routes remain conditional.',
  'vendla:2': 'Retaliation requires an incoming hit on the selected ally.',
  'vigil': 'Selected Wolf Shadow count is held constant. Operator and Wolfpack attacks use separate clocks.',
  'vulpis': 'Extra hit window depends on first contact with each enemy.',
  'weedy:3': 'Travel distance is conditional. Water Cannon placement and contribution are separate.',
  'yu': 'Blocking, wall crossings and allied Arts hits are per-event conditions.',
};
const gear = new Map<string, ModuleReport>();
for (const item of lines<ModuleReport>(modules)) {
  const key = [item.id, item.slot, item.module, item.stage].join(':');
  assert(!gear.has(key), 'Duplicate module ' + key);
  gear.set(key, item);
}
assert.equal(gear.size, 2679);
assert.equal(cohort.length, 7074);

// Independent count checks. Use the pinned lifespan of a field, projectile,
// status or buff when it differs from the duration reported on the skill.
const windows: Record<string, string> = {
  'ethan:1': 'attack@duration', 'blkngt:2': 'blkngt_s_2.duration', 'glady:3': 'hit_duration',
  'lumen:1': 'aura.projectile_life_time', 'nowell:2': 'status_resistance[limit]',
  'ccheal:1': 'duration', 'ccheal:2': 'duration', 'utage:2': 'duration', 'bldsk:2': 'duration',
};
const delays: Record<string, string> = {
  'aglna2:2': 'chant_duration', 'aphris:3': 'charge_time', 'crosly:3': 'attack@s3_cd',
  'grabds:2': 'sleep', 'mudrok:3': 'sleep', 'sunbr:2': 'disarm',
  'marcil:1': 'chant_duration', 'marcil:2': 'chant_duration', 'marcil:3': 'chant_duration',
};
function executorAmmo(op: Character) {
  return digest(op.talents[1].candidates.filter(c => !c.requiredPotentialRank).at(-1)!).add_count;
}
function checkPlan(key: string, row: Row, plan: ActionTiming, raw: Level, op: Character) {
  const { kind, period, first, duration, count, delay } = plan;
  const fields = digest(raw);
  const label = key + ' R' + row.rank;
  assert.equal(delay, Math.round((delays[key] ? fields[delays[key]] : 0) * 30), label + ' startup');
  if (kind === 'cast') return assert.equal(count, 1, label);
  if (['unbounded', 'trigger', 'variable'].includes(kind)) return assert.equal(count, 0, label);
  if (kind === 'ammo') {
    const capacity = key === 'aurora:2' ? Number(/(\d+) ammo/.exec(raw.description)?.[1])
      : fields['attack@trigger_time'] ?? fields['attack@s2.trigger_time'] ?? fields['attack@s3_trigger_time'];
    const rounds = capacity + (fields.addtional_ammo_each ?? 0) + (key.startsWith('excu2:') ? executorAmmo(op) : 0);
    const cost = key === 'angel2:3' ? Number(/each attack consumes (\d+) ammo/.exec(raw.description)?.[1])
      : key === 'veen:3' ? Number(/(\d+) ammo is spent per stored/.exec(raw.description)?.[1]) : key === 'chen2:3' ? 2 : 1;
    assert.equal(plan.ammo, rounds, label + ' ammunition');
    assert.equal(count, Math.floor(rounds / cost), label + ' volleys');
  } else {
    const span = key === 'silent:2' ? Number(/after (\d+) seconds/.exec(raw.description)?.[1])
      : windows[key] ? fields[windows[key]] : raw.duration > 0 ? raw.duration : fields.projectile_delay_time;
    assert.equal(duration, Math.round(span * 30), label + ' duration');
  }
  if (kind === 'regeneration') return;
  assert(period > 0 && first >= delay, label);
  if (plan.cue) {
    const model = models['operator/' + row.id + '/default/front'];
    const roles = model?.animationRoles;
    const clip = (key === 'glaze:2' ? roles?.attack : roles?.skills?.[row.slot - 1] ?? roles?.attack)?.loop;
    assert(clip && model.hits?.[clip] && model.animations?.[clip], label + ' missing cue');
    const offset = period * Math.round(30 * model.hits[clip][0]) / Math.round(30 * model.animations[clip]);
    assert.equal(first - delay, Math.min(period - 1, Math.round(offset)), label + ' release');
  } else if (key === 'firwhl:2') {
    const period = Math.round(30 * op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.baseAttackTime);
    assert.equal(first, 30 + Math.round(period * 15 / 85), label + ' fire onset');
  } else assert.equal(first, delay, label + ' immediate start');
  if (plan.releases) {
    assert.equal(count, plan.releases.length);
    assert(plan.releases.every((time, i, all) => time < duration && (i ? time > all[i - 1] : time === first)), label);
  } else if (kind !== 'ammo') {
    let n = 0;
    for (let frame = first; frame < duration; frame += period) n++;
    assert.equal(count, n, label + ' count');
  }
}

// Automatically included extra packets at E2 P1, full trust, one target.
// Keep them independent of runtime ATK, module transformations and effect code.
function automatic(key: string, op: Character, raw: Level): number[] {
  const base = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.atk + (op.favorKeyFrames?.at(-1)?.data.atk ?? 0);
  const v = digest(raw);
  const talent = (index = 0) => digest(op.talents[index].candidates.filter(c => !c.requiredPotentialRank).at(-1)!);
  const physical = (amount: number) => Math.max(0.05 * amount, amount - 400);
  // Count from the independent front-model cues at 30 fps. This also
  // checks that burst damage isn't multiplied by subsequent attack count.
  const time = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.baseAttackTime;
  const releases = (cue: number, speed = 0, interval = time, start = 0, seconds = raw.duration) => {
    const period = Math.round(interval * 3000 / (100 + speed) + 1e-9);
    const result = [];
    for (let i = start + Math.round(cue * period); i < 30 * seconds; i += period) result.push(i);
    return result;
  };
  switch (key) {
    case 'huang:3': return [Array.from({ length: 8 }, (_, n) => physical(base * (1 + (n + 1) * v.atk / 9)))
      .reduce((sum, value) => sum + value, 0)];
    case 'amiya2:2': return [releases(13 / 38, 0, time, 92).length * base * (1 + v.talent_scale * talent().atk)];
    case 'etlchi:3': return [(raw.duration - 1) * talent().magic_value * .8];
    case 'leizi2:2': return [base * 3 * talent()['atk_scale[skill_up]'] * .8];
    case 'pasngr:3': return [base * .8 * releases(8 / 36, 0, time, 0, v.duration).length];
    case 'beewax:2': return [base * .8 * releases(4 / 30).length];
    case 'blitz:2': return [physical(base * talent().atk_scale * v.talent_scale) * releases(1 / 3, v.attack_speed).length];
    case 'chen3:2': {
      const atk = base * (1 + talent().atk + v['chen3_s2[respawn_buff].atk']);
      return [Math.max(atk * .8, physical(atk)) * releases(0, talent().attack_speed).length];
    }
    case 'chen3:3': {
      const raw = base * (1 + talent().atk) * v.projectile_min_atk_scale;
      return [raw * .8];
    }
    case 'ethan:1': return [physical(base)];
    case 'ines:3': return [physical(base * (1 + v.atk) + talent().steal_atk) * releases(14 / 30).length];
    case 'kafka:2': return [base * (1 + talent().atk) * .8 * releases(7 / 20, 0, time, 0, v.duration).length];
    case 'pianst:2': return [base * .8 * releases(14 / 48, 0, time, 0, v.interval).length];
    case 'provs:2': return [base * .8 * releases(13 / 30, talent().attack_speed, time + v.base_attack_time).length];
    case 'tachak:1': return [2 * Math.max(base * .05, base - 400 + v.def_penetrate_fixed)
      * releases(26 / 71, 0, time, 0, v.projectile_delay_time).length];
    case 'ascln:1': return [base * talent().atk_ratio * .8 * 2 * talent().debuff_duration];
    case 'ascln:2': case 'ascln:3': {
      const hits = releases(key === 'ascln:2' ? 28 / 50 : 28 / 55, talent(1).attack_speed, time + (v.base_attack_time ?? 0));
      let stacks = 0;
      for (let tick = hits[0] + 30; tick < raw.duration * 30; tick += 30)
        stacks += Math.min(talent().max_stack_cnt, hits.filter(h => h < tick).length);
      return [base * (1 + v.atk) * talent().atk_ratio * .8 * stacks];
    }
    case 'aosta:1': case 'aosta:2': {
      const hits = releases(1 / 3, v.attack_speed, time * (1 + (v.base_attack_time ?? 0)));
      // A short enough interval refreshes one continuous effect. Longer
      // intervals leave a gap and each hit starts a fresh three-second run.
      const ticks = hits[1] - hits[0] <= 30 * talent().duration
        ? Math.floor((raw.duration * 30 - 1 - hits[0]) / 30)
        : hits.reduce((sum, h) => sum + Math.min(talent().duration, Math.floor((raw.duration * 30 - 1 - h) / 30)), 0);
      return [base * (1 + v.atk) * talent().atk_scale * (v.talent_scale ?? 1) * .8 * ticks];
    }
    case 'amiya3:2': case 'mint:2': return [base * v.atk_scale * .8];
    case 'excu2:3': {
      const stacks = Math.min(v['attack@trigger_time'] + executorAmmo(op), v['attack@max_stack_cnt']);
      return [physical(base * (1 + v.atk + stacks * v['attack@atk']) * v['attack@final_atk_scale'])];
    }
    case 'gnosis:3': return [base * v.atk_scale * talent().damage_scale_freeze * .95];
    case 'qanik:2': return [base * v.critical_damage_scale * .8];
    case 'qiubai:2': return [base * v.sword_begin_atk_scale * .8, physical(base * (1 + v.atk) * v.sword_end_atk_scale)];
    case 'snhunt:1': case 'snhunt:2': return [physical(base * talent().atk_scale)];
    case 'texas2:2': return [base * (1 + talent().atk + v.atk) * v.atk_scale * .8];
    case 'texas2:3': return [2 * base * (1 + talent().atk) * v['appear.atk_scale'] * .8,
      physical(base * (1 + talent().atk)) * releases(11 / 28, talent(1).attack_speed).length];
    default: return [];
  }
}
const seen = new Set<string>();
const checkedStages = new Set<string>();
const counts: Record<string, number> = {};
const timing: Record<string, number> = {};
const ranks = [];
const recasts = [['Operator', 'Slot', 'Module', 'Stage', 'Potential', 'Conditions', 'Recovery', 'Cost', 'Initial',
  'SP per second', 'Normal attack SP bonus', 'Refund', 'Starts in first 120 s', 'Conditions and exclusions']];
const csv = [['Operator', 'ID', 'Slot', 'Skill', 'Ranks', 'Coverage', 'Schedule', 'Timing assumption', 'First frame',
  'Period frames', 'Actions', 'Heals', 'Skill damage', 'Total healing', 'Elemental recovery', 'Barrier', 'Damage per action',
  'DPS', 'HPS', 'Injury', 'In total', 'Separate events', 'Healing condition', 'Additional recovery or costs', 'SP clock', 'Module review', 'Scope by module',
  'Other activations', 'Primary value changes', 'Conditional scenarios', 'Current calculation notes']];
const limits: Record<ActionTiming['kind'], string> = {
  cast: 'One use. No assumed cast frequency.', attack: 'Fixed attacks within the active window.',
  ammo: 'Uninterrupted volleys without ammunition saves.', unbounded: 'No fixed end.',
  trigger: 'Per qualifying event. Frequency unknown.', tick: 'Continuous contact from first eligible frame.',
  regeneration: 'Continuous aura during the modeled window.', variable: 'Snapshot only. Activation total withheld.',
};
const add = (key: string, n = 1) => { counts[key] = (counts[key] ?? 0) + n; };
const fmt = (value: number | null | undefined) => value == null ? '' : String(+value.toFixed(5));
const target = { ...initialTarget, def: 400, res: 20 };
for (const row of cohort) {
  const { slot, rank } = row;
  const id = row.id.split('_').at(-1)!;
  const key = id + ':' + slot;
  const skill = row.id + ':' + slot;
  const label = skill + ':' + rank;
  assert(!seen.has(label), 'Duplicate rank ' + label);
  seen.add(label);
  const source = regional[row.region];
  const op = source.characters[row.id];
  assert.equal(op.skills[slot - 1].skillId, row.skillId, label);
  const levels = source.skills[row.skillId].levels;
  const raw = levels[rank - 1];
  assert(raw && (rank === levels.length) === row.highest, label);
  const profile = byId.get(id);
  assert(profile, key);
  const build = normalize({ ...createBuild(profile, 1), stage: 0, skill: slot, rank, potential: 1, trust: 100 });
  assert(build.skill === slot && build.rank === rank && !build.stage, label);
  const result = calculate(build, target);
  const plan = result.timing;
  assert(result.available && plan, label);
  checkPlan(key, row, plan, raw, op);
  if (key === 'veen:3') {
    const cost = Number(/(\d+) ammo per Transposed/.exec(raw.description)?.[1]);
    const transformed = calculate({ ...build, damageCondition: true }, target).timing;
    assert.equal(transformed?.count, Math.floor(digest(raw)['attack@trigger_time'] / cost), label + ' Transposed volleys');
    add('transposedChecks');
  }
  if (key === 'closur:3') {
    const v = digest(raw);
    const group = { ...build, targetCount: v.max_trigger_cnt + 1 };
    let hits = 0;
    for (let remaining = plan.count, n = 1; remaining > 0; remaining -= v.attack_trigger_cnt, n++)
      hits += Math.min(remaining, v.attack_trigger_cnt) * Math.min(n, group.targetCount);
    const damage = damagePerActivation(group, target, calculate(group, target));
    assert(damage && Math.abs(hits * result.primaryDamage - damage) < .00001, label + ' target ramp');
    add('rampChecks');
  }
  const total = damagePerActivation(build, target, result);
  const heal = result.healing && healingMeasures(build, result.healing, 1);
  const extras = result.recoveryEffects.map(e => ({ kind: e.kind, amount: e.amount, note: inEnglish(e.note) }));
  const notes = inEnglish(result.note);
  const effects = result.effects.map(e => ({
    label: inEnglish(e.label), type: e.type, amount: e.amount, condition: inEnglish(e.condition),
    activation: e.activation, included: !!e.activation && e.type !== 'Injury' && total != null,
  }));
  const expected = automatic(key, op, raw);
  if (id === 'excu2') {
    const v = digest(raw);
    const talent = digest(op.talents[0].candidates.filter(c => !c.requiredPotentialRank).at(-1)!);
    const base = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.atk + op.favorKeyFrames.at(-1)!.data.atk;
    const def = Math.max(0, 400 - (v.def_penetrate_fixed ?? 0));
    let damage = expected[0] ?? 0;
    for (let i = 0; i < v['attack@trigger_time'] + executorAmmo(op); i++) {
      const atk = base * (1 + v.atk + Math.min(i, v['attack@max_stack_cnt'] ?? 0) * (v['attack@atk'] ?? 0));
      damage += Math.max(.05 * atk, atk - def) * (1 + Math.min(1, talent.prob + i * talent.prob_add));
    }
    assert(total && Math.abs(total - damage) < .00001, label + ' expected ' + damage + ' vs ' + total);
    add('executorChecks');
  }
  const included = effects.filter(e => e.included);
  assert.equal(included.length, expected.length, label + ' automatic events');
  for (const [index, event] of included.entries()) {
    const amount = event.amount * (event.activation?.count ?? 1) * (event.activation?.targets ?? 1);
    assert(Math.abs(amount - expected[index]) < .00001, label + ' event ' + event.label + ' ' + amount + ' vs ' + expected[index]);
  }
  add('automaticAmounts', expected.length);
  for (const amount of [total, heal?.totalHealing, result.dps, result.hps, result.damage, ...effects.map(e => e.amount)]) {
    assert(amount == null || Number.isFinite(amount) && amount >= 0, label);
  }
  const timeline = damageTimeline(build, target, result, true);
  let hpLoss: number | undefined;
  if (total != null && timeline?.skill && Number.isFinite(timeline.skill.duration)) {
    const maxHp = 1e8;
    const history = simulateEnemyHp({ build, target, maxHp, activation: 0, duration: timeline.skill.duration });
    assert(history, label);
    hpLoss = maxHp - history.points.at(-1)!.hp;
    assert(Math.abs(hpLoss - total) < .0001, label + ' lost ' + hpLoss + ' vs total ' + total);
    add('hpChecks');
  }
  const changed = (['damage', 'hps', 'dps', 'injury'] as const).filter(k => result[k] !== row[k]);
  const conditional = result.healing?.conditional;
  ranks.push({ id: row.id, slot, skillId: row.skillId, rank, coverage: result.coverage, changed,
    damage: result.damage, dps: result.dps, hps: result.hps, injury: result.injury, total, heal,
    plan, healingPlan: result.healingTiming, effects, extras, expected, hpLoss, recovery: timeline?.recovery, notes });
  if (plan.cue) add('cueRanks');
  if (!row.highest) continue;
  const mods = [];
  for (const [index, module] of [profile.module, profile.alternateModule, profile.thirdModule].entries()) {
    if (!module) continue;
    const equipped = { ...build, stage: 3, alternateModule: index === 1, thirdModule: index === 2 };
    const sp = moduleData(equipped)?.groups.some(g => Object.keys(g.values).some(k => /\bsp\b|sp_recover|\.sp_|sp_per_sec|sp_re/.test(k)));
    const checkClock = sp && damageTimeline(equipped, target)?.recovery;
    if (checkClock) add('moduleClocks');
    for (const stage of [1, 2, 3]) {
      const path: string = [key, module.name, stage].join(':');
      const record = gear.get(path);
      assert(record, 'Module report missing ' + path);
      checkedStages.add(path);
      if (stage === 3) mods.push(record);
      if (!checkClock) continue;
      for (const potential of [1, 2, 3, 4, 5, 6]) for (const on of [false, true]) {
        const sample = { ...equipped, stage, potential, moduleActive: on, spCondition: on };
        const enemy = { ...target, tier: on ? 'Boss' as const : 'Grunt' as const };
        const model = damageTimeline(sample, enemy);
        assert(model?.recovery, path);
        const clock = model.recovery;
        const casts = damageCasts(model, 0, 120, true, 2);
        const hp = simulateEnemyHp({ build: sample, target: enemy, maxHp: 1e9, activation: 0, duration: 120, repeat: true, hitInterval: 2 });
        assert.deepEqual(hp?.casts, casts, path + ' recast timeline');
        assert(casts.every((c, i) => Number.isFinite(c.start) && (!i || c.start > casts[i - 1].start)), path);
        assert(Number.isFinite(clock.rate ?? 1), path);
        recasts.push([row.name, 'S' + slot, module.name, String(stage), String(potential),
          on ? 'Boss · enabled' : 'Grunt · disabled', clock.kind, fmt(clock.cost), fmt(clock.initial),
          clock.kind === 'time' ? fmt(clock.rate ?? 1) : '', fmt(clock.attackBonus), fmt(clock.refund),
          casts.map(c => fmt(c.start)).join(' / '), inEnglish(clock.notes ?? [])]);
      }
    }
  }
  const list = (include: boolean) => effects.filter(e => e.included === include)
    .map(e => [e.label, fmt(e.amount), e.type, e.condition].join(' ')).join(' / ');
  const clock = ['attack', 'ammo', 'tick'].includes(plan.kind);
  const assumption = (plan.releases ? 'Changing attack speed. See individual frames in ranks.jsonl.' : limits[plan.kind]) +
    (plan.cue ? ' Animation cue.' : clock && plan.kind !== 'tick' ? ' Immediate release assumed.' : '');
  csv.push([row.name, row.id, 'S' + slot, row.skill, String(rank), result.coverage, plan.kind, assumption,
    clock ? fmt(plan.first) : '', clock && !plan.releases ? fmt(plan.period) : '', fmt(plan.count || null),
    fmt(result.healingTiming?.count || null), fmt(total), fmt(heal?.totalHealing), fmt(heal?.totalElementalRecovery),
    fmt(heal?.injuryBarrier), fmt(result.damage), fmt(result.dps), fmt(result.hps), fmt(result.injury), list(true), list(false),
    conditional ? inEnglish(conditional.label) + ' ' + fmt(conditional.amount) : '',
    extras.map(e => e.note).join(' / '), timeline?.recovery?.kind ?? 'No recast forecast',
    mods.map(m => m.module + ' ' + m.category).join(' / ') || 'No standard module',
    mods.map(m => m.module + ' ' + m.limitation).join(' / '),
    activationOptions(build)?.slice(1).join(' / ') ?? '', changed.join(' / '),
    scenarios[key] ?? scenarios[id] ?? (result.coverage === 'partial' ? 'Other triggers and rotation unverified.' : 'Single landed action only.'), notes]);
  timing[plan.kind] = (timing[plan.kind] ?? 0) + 1;
  add(result.coverage);
  if (total != null) add('damageTotals');
  if (heal?.totalHealing != null) add('healingTotals');
  if (included.length) add('automaticSkills');
  if (effects.length) add('withEvents');
  if (extras.length) add('withRecoveryEvents');
  if (effects.length > included.length) add('separateSkills');
  if (mods.length) add('withModules');
  if (plan.cue) add('cueSkills');
  if (changed.length) add('primaryChanges');
}
add('recastChecks', recasts.length - 1);
assert.equal(checkedStages.size, gear.size);

assert.equal(csv.length - 1, 708);
const out = join(root, 'mechanics');
mkdirSync(out, { recursive: true });
const summary = { skills: csv.length - 1, ranks: ranks.length, stages: checkedStages.size, timing, counts,
  upstream: source.revision, hashes };
const save = (name: string, data: string) => writeFileSync(join(out, name), data + '\n');
save('summary.json', JSON.stringify(summary, null, 2));
save('ranks.jsonl', ranks.map(r => JSON.stringify(r)).join('\n'));
const asCsv = (rows: string[][]) => rows.map(row => row.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\n');
save('coverage.csv', asCsv(csv));
save('recasts.csv', asCsv(recasts));
console.log(summary);
const variable = ranks.filter(r => r.plan.kind === 'variable' && r.rank === 1)
  .map(r => r.id + ' S' + r.slot);
save('README.md', [
  '# Damage and healing mechanics',
  '',
  'The original 708 partial skills span 7,074 ranks. The calculator now marks ' + counts.reviewed +
    ' selected actions as dedicated under this build and keeps ' + counts.partial + ' partial.',
  '',
  'Start with [coverage.csv](coverage.csv). Each row shows the maximum rank at maximum promotion and level, ' +
    'P1, full trust, no module, one target at 400 DEF and 20 RES, and one eligible recipient. ' +
    'Read the conditional scenarios and calculation notes together. No claim of full encounter simulation is implied.',
  '',
  '## What the totals cover',
  '',
  '- ' + counts.damageTotals + ' finite damage totals and ' + counts.healingTotals + ' finite healing totals. Hybrid skills can have both. ' +
    'Blank totals indicate no applicable or supported finite amount. Injury and barriers are reported separately.',
  '- ' + counts.automaticSkills + ' skills include explicit additional damage events. ' +
    counts.separateSkills + ' have separate event values. These sets can overlap. ' +
    'A separate amount can be an alternative outcome or a component already reflected in a rate. Do not add it to the skill total.',
  '- ' + counts.cueSkills + ' skills use a default front animation cue. Other attacks can assume an immediate start. ' +
    'Projectile travel, attack resets, target changes, interruptions and chance effects can change the observed output.',
  '- ' + counts.withModules + ' skills have a standard module choice. The [module ledger](../modules/modules.csv) covers all ' +
    checkedStages.size.toLocaleString('en-US') + ' stage paths at 45 RES. Categories describe mechanics to check. They do not certify an entire module.',
  '- See [recasts.csv](recasts.csv) for ' + counts.moduleClocks + ' repeatable skill and module pairs with SP fields. ' +
    'The attack timeline and the HP trace use matching starts on ' + counts.recastChecks.toLocaleString('en-US') +
    ' builds. Scenarios use one persistent target, 2 s between incoming hits, and SP and module trait toggles off against Grunts or on against Bosses.',
  '- Supplemental healing, costs or barriers appear on ' + counts.withRecoveryEvents + ' skills at this build. ' +
    'Use the listed conditions and recipients. A cost or a shield is not HP restored.',
  '- The primary changes column compares only unmodded per-action damage, DPS, HPS and Injury. It excludes newly available totals, individual events and build options.',
  '',
  '## Schedule by skill',
  '',
  '| Clock | Skills | Interpretation |',
  '| --- | ---: | --- |',
  ...Object.entries(timing).map(([kind, n]) => '| ' + kind + ' | ' + n + ' | ' + limits[kind as ActionTiming['kind']] + ' |'),
  '',
  ...(variable.length ? ['Variable first-rank clocks include ' + variable.join(', ') + '.', ''] : []),
  '## Evidence',
  '',
  'See [ranks.jsonl](ranks.jsonl) for per-rank frames, healing schedules, included and separate effects, source-based expected amounts ' +
    'and single-target HP checks. [summary.json](summary.json) records input hashes and counts.',
  '',
  'Using pinned skill records, the audit checks activation windows, startup delays and ammunition. It checks the first release ' +
    'against the animation cue on ' + counts.cueRanks.toLocaleString('en-US') + ' ranks using the modeled period. ' +
    'These checks establish consistency with a 30 Hz model. They cannot establish the exact in-game attack frame.',
  '',
  'Additional rank checks cover Closure’s expanding target cap, Viy’s Transposed Energy ammo consumption and ' +
    'Executor the Ex Foedere’s ammo bonus, increasing double-hit chance and damage per round.',
  '',
  'The audit independently recomputes ' + counts.automaticAmounts + ' additional damage amounts included in activation totals from character and skill records. ' +
    'It also checks ' + counts.hpChecks.toLocaleString('en-US') + ' finite HP timelines against their single-target totals. ' +
    'The latter is an internal consistency check. Unselected conditions, caller-supplied trigger counts, randomness, ally effects and full rotations remain scenario-dependent.',
].join('\n'));
