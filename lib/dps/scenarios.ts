import { stealStats } from './contactSchedules';
import { capacity } from './branchSchedules';
import type { Build } from './calculator';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { say, type ModelKey, type ModelText } from './strings';

interface ScenarioOption {
  field: 'position' | 'actors' | 'contacts';
  label: ModelText;
  options: ModelText[];
  value: number;
}

type Values = Record<string, number>;
const count = (n: number) => say('scenario.count', { count: n });
const numbers = (n: number, start = 1) => Array.from({ length: n }, (_, i) => count(i + start));
const choices = (...keys: ModelKey[]) => keys.map(key => say(key));

function summonLimit(b: Build) {
  // character_table summon supply and simultaneous deployment limits.
  const extra = b.stage >= 2 && moduleData(b)?.code === 'SUM-Y';
  switch (b.operator) {
    case 'radian': return 3;
    case 'bstalk': return b.skill === 2 ? 5 : 1;
    case 'ling': case 'mgllan': return extra ? 4 : 3;
    case 'deepcl': return 2 + b.elite + (b.stage ? 3 : 0);
    case 'otter': case 'folivo': case 'lasher': return 3 + b.elite;
    default: return 1;
  }
}

const wolves = (b: Build) => b.skill === 1 ? [3, 2, 1] : [2, 1, 3];
export function scenarioOptions(b: Build): ScenarioOption[] {
  const { character, skill, operator: id, elite, stage } = b;
  const source = character.skills.find(s => s.slot === skill);
  const action = source?.useArchiveAction && source.archive?.actions[b.rank - 1];
  if (skill && !action && !source?.token) return [];
  const rank = source?.ranks[b.rank - 1];
  const branch = character.subclass ?? character.branch;
  const controls: ScenarioOption[] = [];
  const add = (field: ScenarioOption['field'], key: ModelKey, options: ModelText[]) => {
    const index = b[field] ?? 0;
    controls.push({ field, label: say(key), options, value: Number.isInteger(index) && options[index] ? index : 0 });
  };
  const position = (a: ModelKey, z: ModelKey, key: ModelKey = 'scenario.position') =>
    add('position', key, choices(a, z));
  if (branch === 'Lord' && (!skill || action && !action.melee)) {
    if (!skill && !character.basicAttack) position('scenario.melee', 'scenario.ranged');
    else position('scenario.ranged', 'scenario.melee');
  }
  if (branch === 'Spreadshooter' && !(id === 'excu' && skill === 1)
      && !(id === 'chen2' && skill && skill !== 2) && (!stage || !skill || moduleData(b)?.code !== 'RPR-X'))
    position('scenario.far', 'scenario.near');
  if (!skill) return controls;
  const key = id + ':' + skill;
  switch (key) {
    case 'firwhl:2': add('contacts', 'packet.affected', choices('packet.burnTile', 'packet.shell')); break;
    case 'vvana:1': case 'billro:3':
      add('contacts', 'packet.charge', choices('packet.plain', 'packet.charged')); break;
    case 'amiya2:2':
      add('contacts', 'packet.slashKills', numbers(4, 0)); break;
    case 'billro:2':
      add('contacts', 'packet.charge', choices('packet.charged', 'packet.plain')); break;
    case 'amgoat:1':
      add('contacts', 'scenario.phase', choices('packet.later', 'packet.first')); break;
    case 'orchd2:1':
      if (rank!.charges > 1) add('contacts', 'scenario.charges', choices('scenario.ordinary', 'packet.power'));
      break;
    case 'oblvns:2':
      add('contacts', 'packet.timbre', choices('packet.piano', 'packet.organ'));
      add('actors', 'packet.fever', choices('module.off', 'module.on')); break;
    case 'catap2:2':
      if (rank!.charges > 1) add('contacts', 'scenario.charges', numbers(rank!.charges)); break;
    case 'marcil:3': {
      const v = secondarySkill(b);
      add('contacts', 'packet.chant', Array.from({ length: 1 + Math.floor((v.mana_max - v.skill_cost_min_sp) / v.sp_cost_extra) },
        (_, i) => count(v.skill_cost_min_sp + i * v.sp_cost_extra)));
      break;
    }
    case 'brigid:1': add('contacts', 'packet.ricochets', numbers(secondarySkill(b).times + 1, 0)); break;
    case 'melnte:2': add('contacts', 'scenario.travel', [say('scenario.oneTile'), ...[2,3,3.4].map(n => say('scenario.tiles', { count: n }))]); break;
    case 'mlynar:2': add('contacts', 'packet.kills', numbers(2, 0)); break;
    case 'mlynar:3': add('contacts', 'packet.kills', numbers(41, 0)); break;
    case 'pianst:2': add('contacts', 'packet.stacks', numbers(secondarySkill(b).max_stack_cnt + 1, 0)); break;
    case 'glaze:2': position('scenario.inRange', 'scenario.outside'); break;
    case 'iana:2': if (elite) add('contacts', 'packet.mark', choices('module.off', 'module.on')); break;
  }
  if (id === 'texas2' && skill === 3 || id === 'tachak' && skill === 1 || id === 'kafka' && skill === 2)
    position('packet.hit', 'packet.out', 'packet.range');
  if (id === 'blitz' && skill === 2) position('packet.susceptible', 'packet.immune', 'packet.swingCondition');
  if (id === 'huang' && skill === 3) position('packet.blaze', 'packet.blazePosition');
  if (id === 'chen3' && skill === 2) add('contacts', 'packet.defeats', numbers(11, 0));
  if (id === 'chen3' && skill === 3) {
    position('packet.hits', 'packet.miss', 'packet.wave');
    if (!b.position) add('contacts', 'packet.waveHp', [say('packet.minDamage'), ...[1,2,3,4,5,6,7,8,9,10]
      .map(n => say('packet.thousands', { count: n * 100 }))]);
  }
  if (id === 'swire2' && skill === 2) add('contacts', 'packet.bomb', choices('packet.young', 'packet.aged'));
  if (id === 'aosta' && elite) add('contacts', 'scenario.block', choices('scenario.notBlocked', 'packet.blocked'));
  if ((id === 'etlchi' || id === 'lava2') && skill === 2) add('contacts', 'packet.fields', numbers(2));
  if (id === 'vigil' && skill <= 2) add('actors', 'scenario.wolves', wolves(b).map(count));
  else if (source?.token || id === 'radian' || id === 'bstalk' && skill === 2)
    add('actors', id === 'bstalk' ? 'scenario.crabs' : 'scenario.summons', numbers(summonLimit(b)));
  if (id === 'leizi2') {
    if (skill === 2) add('contacts', 'contact.thunderStacks', numbers(25));
    if (elite === 2) position('contact.ground', 'contact.missed', 'contact.sweep');
  }
  if (id === 'pasngr' && skill === 3) position('packet.hit', 'packet.out', 'packet.range');
  if (id === 'typhon' && elite) {
    const n = secondaryTalent(b, 0).max_stack_cnt;
    if (skill === 2 && b.activationIndex) add('contacts', 'contact.current', [count(n), ...numbers(n - 1)]);
    else add('contacts', 'contact.arrows', numbers(n + 1, 0));
  }
  if (id === 'narant' && elite) {
    add('contacts', 'contact.steal', numbers(stealStats(b).cap + 1, 0));
    if (skill === 1) add('position', 'packet.ricochets', numbers(4, 0));
    if (skill === 3) position('contact.outside', 'contact.inside', 'contact.around');
  }
  if (b.enemyCurrentHp && id === 'logos' && skill === 1) position('contact.other', 'contact.alone', 'contact.receiver');
  if (b.enemyCurrentHp && id === 'makoto' && skill === 2) position('contact.roll', 'contact.feared', 'contact.fearState');
  if (id === 'ray' && skill === 2)
    add('contacts', 'contact.sandHits', numbers(capacity(b) + 1, 0));
  if (id === 'coldst' || id === 'ray' && skill === 3)
    add('contacts', 'scenario.hunterAmmo', numbers(capacity(b) + 1, 0).reverse());
  if (['delphn', 'hamoni', 'indigo'].includes(id) && !(id === 'indigo' && skill === 2 && b.damageCondition))
    add('contacts', 'scenario.charges', numbers(1 + (moduleData(b)?.trait.times ?? 3), 0));
  if (branch === 'Mech-Accord Caster' && (rank?.drones || skill === 1 || id === 'malist')) {
    const max = (rank?.drones ?? 1) + (id === 'whitw2' && elite && b.talentStacks === 3 ? 1 : 0);
    const min = rank?.drones_only || rank?.aura ? 1 : 0;
    add('actors', 'scenario.drones', numbers(max + 1 - min, min).reverse());
    if (id !== 'gdglow' && controls.at(-1)!.value < max) {
      const trait = moduleData(b)?.trait;
      const initial = trait?.init_atk_scale ?? .2;
      const step = trait?.delta_atk_scale ?? .15;
      const cap = (trait?.max_atk_scale ?? 1.1) * (id === 'whitw2' && b.talentStacks && elite ? 1.1 : 1);
      const levels = Array.from({ length: Math.ceil((cap - initial) / step - 1e-8) }, (_, i) =>
        say('scenario.output', { percent: Math.round((initial + i * step) * 100) }));
      add('contacts', 'scenario.lock', rank?.duration && rank.duration > 0
        ? choices('scenario.droneStart', 'scenario.first', 'scenario.full') : [say('scenario.full'), ...levels]);
    }
  }
  if (id === 'vigil' && skill === 3) {
    position('scenario.reinforcement', 'scenario.noReinforcement');
    if (!b.position) add('actors', 'scenario.wolves', [say('packet.solo'), ...numbers(3)]);
  }
  if (id === 'weedy' && skill === 3) add('actors', 'packet.cannon', choices('packet.solo', 'packet.withCannon'));
  if (id === 'bgsnow') {
    add('actors', 'packet.writer', elite === 2 ? choices('packet.solo', 'packet.withWriter', 'packet.adjacent')
      : choices('packet.solo', 'packet.withWriter'));
    if (skill === 3) position('packet.offAxis', 'packet.axis');
  }
  if (id === 'closur' || id === 'mlyss' || id === 'mitm' && skill === 2)
    position('scenario.noReinforcement', 'scenario.reinforcement');
  if (id === 'ayer' && skill === 2) position('scenario.ordinary', 'scenario.adjacentBlock');
  if (id === 'weedy' && skill === 3)
    add('contacts', 'scenario.movement', numbers(13, 0));
  if (id === 'heyak' && skill === 3) position('scenario.minimum', 'scenario.maximum', 'scenario.travel');
  if (id === 'hdbell' && skill === 2)
    add('contacts', 'scenario.travel', [say('scenario.minimum'), say('scenario.oneTile'), ...[2,3,4].map(n => say('scenario.tiles', { count: n }))]);
  if (id === 'fartth' && skill === 3) position('scenario.inRange', 'scenario.outside');
  if (id === 'prove' && skill === 1) add('contacts', 'scenario.hp', choices('scenario.fullHp', 'scenario.80', 'scenario.60', 'scenario.40', 'scenario.20'));
  if (id === 'nothin' && skill === 2)
    add('contacts', 'scenario.roll', choices('scenario.orange', 'scenario.purple', 'scenario.firstRoll', 'scenario.reroll'));
  if (id === 'chyue' && skill === 1)
    add('contacts', 'scenario.charges', [count(rank!.hits), count(1)]);
  if (id === 'chyue' && skill === 3)
    add('contacts', 'scenario.phase', choices('scenario.before', 'scenario.after'));
  if (!elite) return controls;
  if (id === 'chyue') add('position', 'scenario.mark', skill === 2
    ? choices('scenario.unmarked', 'scenario.slam', 'scenario.markOnly')
    : choices('scenario.unmarked', 'scenario.marked'));
  if (id === 'tiger') position('scenario.regular', 'scenario.evaded', 'scenario.dodge');
  if (id === 'prove' && stage < 2) position('scenario.other', 'talent.oneTile');
  if (id === 'irene' && skill === 1) position('scenario.lifted', 'scenario.grounded', 'scenario.second');
  if (id === 'irene' && skill === 3) add('contacts', 'scenario.bombardment', numbers(1 + (rank?.followup_hits ?? 0), 0));
  if (id === 'acdrop' && stage < 2) position('scenario.other', 'scenario.frontal');
  if (id === 'kjera' && stage < 2) position('scenario.few', 'scenario.many', 'scenario.terrain');
  if (id === 'gvial2') add('position', 'scenario.enemies', numbers(1 + (character.phases[elite].block ?? 3) + (rank?.block ?? 0), 0));
  if (id === 'scave') position('scenario.alone', 'scenario.ally', 'scenario.adjacent');
  if (id === 'talr' || id === 'flint' && skill === 1) position('scenario.otherBlocker', 'scenario.bySelf');
  if (id === 'leizi') position('scenario.notBlocked', 'scenario.byAlly');
  if (['ctable','slchan','firwhl','hdbell'].includes(id)) position('scenario.free', 'scenario.self', 'scenario.block');
  return controls;
}

export function scenarioLabels(b: Build) {
  return scenarioOptions(b).filter(o => o.value || !['delphn', 'hamoni', 'indigo'].includes(b.operator)).map(o => say('scenario.mode', { label: o.label, choice: o.options[o.value] }));
}

export function normalizeScenarios(b: Build) {
  if (b.position === undefined && b.actors === undefined && b.contacts === undefined) return;
  const controls = scenarioOptions(b);
  for (const field of ['position', 'actors', 'contacts'] as const) {
    if (b[field] !== undefined) b[field] = controls.find(option => option.field === field)?.value;
  }
}

// Operate on the per-calculation copy only. Position replaces a previously
// assumed talent state, after any stage-specific talent substitution.
export function applyScenario(b: Build, s: Values, notes: ModelText[]) {
  const { operator: id, skill, elite, potential, position: selected } = b;
  const gear = moduleData(b);
  const a = gear?.talents[0] ?? {};
  const drop = (key: ModelKey) => {
    const i = notes.findIndex(note => 'key' in note && note.key === key);
    if (i !== -1) notes.splice(i, 1);
  };
  const attack = (value: number) => { s.atk = (s.atk ?? 0) + value; };
  const boost = (elite1: number, elite2: number) => a.atk ?? ((elite === 2 ? elite2 : elite1) + (potential >= 5 ? .02 : 0));
  if (id === 'skadi' && gear?.code === 'DRE-X' && b.traitActive)
    s.atk_scale = (s.atk_scale ?? 1) * gear.trait.atk_scale;
  if (selected) {
    if (b.character.subclass === 'Spreadshooter') {
      if (id === 'aosta') s.atk_scale = 1.5;
      else s.module_scale = 1.5;
    }
    switch (id) {
      case 'tiger': {
        const bonus = a['charge_on_evade.atk'] ?? (elite === 2 ? 1 : .8);
        if (skill === 1) attack(bonus);
        else s.dodge_bonus = bonus;
        break;
      }
      case 'chyue':
        s.final_scale = secondaryTalent(b, 0).damage_scale;
        notes.push(say('scenario.markNote'));
        if (skill === 2 && selected === 1) {
          s.followup_hits = 1;
          s.followup_scale = secondarySkill(b).atk_scale_down;
          s.skip_scope = 1;
        }
        break;
      case 'prove':
        s.proc_chance = .5;
        drop('note.talent.expected');
        notes.push(say('note.talent.expected', { chance: 50 }));
        break;
      case 'acdrop': s.floor_scale = elite === 2 ? .4 : .3; drop('note.talent.acdrop'); break;
      case 'kjera': attack(.06); break;
      case 'scave': attack(-boost(.05, .11)); drop('note.talent.alone'); break;
      case 'gvial2': attack(selected * (a.atk_add ?? ((elite === 2 ? .04 : .03) + (potential >= 3 ? .01 : 0)))); break;
      case 'flint': case 'talr': delete s.final_scale; break;
      case 'leizi': delete s.atk_scale; break;
      case 'ctable':
        s.attack_speed -= a.attack_speed ?? ((elite === 2 ? 12 : 6) + (potential >= 5 ? 2 : 0));
        attack(boost(.06,.12));
        break;
      case 'slchan': case 'firwhl': attack(-boost(.06,.12)); break;
      case 'hdbell': attack(-boost(.08,.10)); break;
      case 'fartth': s.final_scale = [1.2,1.2,1.2,1.25,1.25,1.25,1.3,1.3,1.3,1.4][b.rank-1]; break;
      case 'ayer':
        s.followup_hits = 1;
        s.followup_scale = s.adjacent;
        delete s.adjacent;
        s.skip_scope = 1;
        break;
      case 'heyak':
        s.atk_scale *= secondarySkill(b)['attack@max_atk_scale'] / b.character.skills.find(x => x.slot === skill)!.ranks[b.rank-1].atk_scale;
        s.skip_scope = 1;
        break;
      case 'closur': case 'mlyss': case 'mitm': s.module_scale = gear?.trait.atk_scale ?? 1.5; break;
      case 'vigil':
        delete s.module_scale;
        delete s.def_ignore;
        delete s.def_delta;
        s.followup_hits = 0;
        s.skip_scope = 1;
        break;
    }
    drop('note.talent.unblocked');
  }
  if (elite && (id === 'talr' || id === 'flint' || id === 'leizi') && !selected) {
    drop('note.talent.unblocked');
    notes.push(say(id === 'leizi' ? 'scenario.notBlocked' : 'scenario.otherBlocker'));
  }
  if (id === 'vigil' && skill === 3 && !selected) {
    // The reinforcement trait scales his physical attack. The separate
    // Arts hit is specified as a percentage of Vigil's own ATK.
    s.atk_scale = gear?.trait.atk_scale ?? 1.5;
    delete s.module_scale;
  }
  if (id === 'chyue' && b.contacts) {
    s.hits = skill === 3 ? 2 : 1;
    s.skip_scope = 1;
  }
  // https://prts.wiki/w/乌有 — the previous effect is excluded on reroll.
  // Equal weights are an explicit scenario assumption, never an inferred
  // probability from the Physical Dodge stat in the purple outcome.
  if (id === 'nothin' && skill === 2 && b.contacts) {
    s.skip_scope = 1;
    if (b.contacts === 1) s.attack_speed = 0;
    else {
      s.roll_outcomes = b.contacts === 2 ? 3 : 2;
      notes.push(say('average.nothing', { n: s.roll_outcomes }));
    }
  }
  if (id === 'prove' && skill === 1 && b.contacts) {
    s.atk = b.contacts * [.08,.09,.10,.12,.13,.14,.16,.19,.22,.25][b.rank - 1];
    s.skip_scope = 1;
  }
  // The ground hit precedes Levitate. S3 timing depends on weight and
  // immunity, so use the number of airborne contacts actually observed.
  if (id === 'irene' && elite && (skill === 1 && !selected || skill === 3 && b.contacts)) {
    s.airborne_hits = skill === 1 ? 1 : b.contacts!;
    drop('note.talent.irene');
    notes.push(say('scenario.penetration', { n: s.airborne_hits }));
  }
  // sktok_swire2_gdtrap uses the same ATK scale for the second hit.
  if (id === 'swire2' && skill === 2 && b.contacts) {
    s.hits = 2;
    s.skip_scope = 1;
    notes.push(say('packet.agedBomb'));
  }
  if (id === 'pianst' && skill === 2 && s.module_hit) {
    s.swing_module = s.module_hit;
    delete s.module_hit;
  }
  if (id === 'oblvns' && skill === 2) {
    if (b.contacts) {
      s.atk -= secondarySkill(b)['attack@atk'];
      s.attack_speed = (s.attack_speed ?? 0) + secondarySkill(b)['attack@attack_speed'];
      s.skip_scope = 1;
    }
    if (b.actors) {
      s.skip_scope = 1;
      s.hits = 2;
      notes.push(say('packet.feverNote'));
    }
  }
  if (b.contacts) switch (id + ':' + skill) {
    case 'chen3:2':
      s.hits += b.contacts;
      notes.push(say('packet.retarg', { count: s.hits, seconds: Number((s.hits * .4).toFixed(1)) }));
      break;
    case 'vvana:1':
      s.hits = 3;
      s.skip_scope = 1;
      notes.push(say('note.packet.charged'));
      break;
    case 'billro:2': case 'amgoat:1':
      attack(-b.character.skills.find(item => item.slot === skill)!.ranks[b.rank - 1].atk);
      s.skip_scope = 1;
      notes.push(say(id === 'billro' ? 'note.packet.uncharged' : 'packet.first'));
      break;
    case 'billro:3':
      s.skip_scope = 1;
      notes.push(say('packet.carnelian'));
      break;
    case 'orchd2:1':
      s.followup_hits = 5;
      s.followup_scale = secondarySkill(b).atk_scale_2;
      s.skip_scope = 1;
      notes.push(say('packet.powerNote'));
      break;
    case 'catap2:2':
      s.followup_hits = 1 + b.contacts;
      s.skip_scope = 1;
      notes.push(say('packet.alter', { count: s.followup_hits }));
      break;
    case 'marcil:3':
      s.hits = 1 + b.contacts;
      s.skip_scope = 1;
      notes.push(say('packet.chants', { count: s.hits, seconds: secondarySkill(b).extra_chant_duration }));
      break;
    case 'melnte:2':
      // https://prts.wiki/w/玫拉 — 10 tiles/s, linear decay from 0.10 to 0.34 s.
      s.atk_scale += (secondarySkill(b).scale - s.atk_scale) * Math.min(1, b.contacts / 2.4);
      s.skip_scope = 1;
      notes.push(say('packet.falloff'));
      break;
    case 'mlynar:3':
      attack(Math.max(-2 * s.trait_bonus, b.contacts * secondarySkill(b).per_kill_reduce));
      drop('note.talent.mlynar');
      notes.push(say('packet.decay', { count: b.contacts }));
      break;
    case 'pianst:2': attack(b.contacts * secondarySkill(b).atk); break;
  }
  if (id === 'bgsnow' && skill === 3 && b.position) {
    s.atk_scale = secondarySkill(b)['bgsnow_s_3[atk_up].atk_scale'];
    s.skip_scope = 1;
  }
  if (id === 'weedy' && b.contacts) {
    s.displacement = secondarySkill(b).value * b.contacts;
    notes.push(say('scenario.displaced', { n: b.contacts, duration: secondarySkill(b).duration }));
  }
  if (id === 'hdbell' && b.contacts) {
    s.atk_scale = 1 + .12 * b.contacts;
    s.skip_scope = 1;
  }
  if (id === 'vigil' && skill <= 2 && b.actors) {
    const n = wolves(b)[b.actors];
    s.followup_hits = n - 1;
    s.skip_scope = 1;
    notes.push(say('scenario.wolfCount', { count: n }));
  }
  if ((id === 'radian' || id === 'bstalk') && b.actors) {
    s.hits = 1 + b.actors;
    s.skip_scope = 1;
    notes.push(say(id === 'bstalk' ? 'scenario.crabCount' : 'scenario.join', { count: s.hits }));
  }
  if (s.drones && (b.actors || b.contacts)) {
    s.drones -= b.actors ?? 0;
    s.skip_scope = 1;
    drop('extra.drone');
    if (!s.drones) drop('scenario.doubleDrone');
    const snapshot = id === 'malist' && skill === 2 || id === 'whitw2' && skill === 1;
    if (b.contacts === 1 || snapshot && b.contacts || !s.drones) drop('module.fullyCharged');
    drop('talent.lock');
    notes.push(s.drones === 1 ? say('scenario.oneDrone') : say('scenario.droneCount', { count: s.drones }));
    if (b.contacts && snapshot) {
      s.module_drone = (gear?.trait.init_atk_scale ?? .2) + (b.contacts - 1) * (gear?.trait.delta_atk_scale ?? .15);
    } else if (b.contacts === 1) {
      s.module_drone = gear?.trait.init_atk_scale ?? .2;
      notes.push(say('scenario.fresh'));
    }
  }
}
