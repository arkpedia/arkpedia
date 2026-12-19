import { secondaryTalent } from './secondaryData';
import type { Build } from './calculator';
import { say, type ModelText } from './strings';

type Rank = Record<string, number>;

// Each operator uses at most one of these switches. Keep eligibility in the
// model so the editor cannot offer a condition with no effect at this rank.
export function damageCondition(b: Build) {
  const source = b.character.skills.find(s => s.slot === b.skill);
  // These utility skills change normal attacks without an archived damage packet.
  if (b.operator === 'slbell' && b.skill === 2) return 'lowHp';
  if (b.operator === 'sophia' && b.skill === 1) return 'selfBlock';
  if (b.operator === 'brownb' && b.skill === 1 && b.elite) return 'fullStacks';
  if (!source?.useArchiveAction || !source.archive?.actions[b.rank - 1]) return;
  const { operator: id, skill, elite } = b;
  if (b.character.subclass === 'Instructor' && id !== 'sophia' && !(id === 'rdoc' && skill === 2)) return 'selfBlock';
  switch (id) {
    case 'savage': if (elite) return 'rangedTiles'; break;
    case 'clemnt': if (elite && skill === 1) return 'lowerDef'; break;
    case 'lessng': if (elite === 2) return 'injured'; break;
    case 'cerber': if (elite === 2) return 'isolated'; break;
    case 'aglna2': if (elite) return 'light'; break;
    case 'halo2': if (elite === 2) return 'linger'; break;
    case 'oblvns': if (elite) return 'notes'; break;
    case 'amoris': return 'fragile';
    case 'crosly': if (elite === 2) return 'untouched'; break;
    case 'pasngr': if (elite) return 'induction'; break;
    case 'wintim': if (elite && skill === 2) return 'uninjured'; break;
    case 'veen': return 'transposed';
    case 'aphris': if (elite) return 'repeater'; break;
    case 'platnm': if (elite) return 'aim'; break;
    case 'mlynar': if (elite) return 'crowd'; break;
    case 'roland': return 'marie';
    case 'rosmon': if (skill === 3) return 'equipment'; break;
    case 'blkkgt': if (skill === 2) return 'blocked'; break;
    case 'indigo': if (skill === 2) return 'bound'; break;
    case 'sbell2': if (skill === 2) return 'snow'; break;
    case 'delphn': if (elite) return 'above80'; break;
    case 'cutter': if (skill === 2) return 'air'; break;
    case 'qanik': if (elite && skill === 1) return 'air'; break;
    case 'shotst': if (elite) return 'air'; break;
    case 'absin': case 'slbell': case 'vodfox':
      if ((elite || id === 'vodfox') && (skill === 1 || id === 'absin')) return 'lowHp';
      break;
    case 'glady': if (elite === 2) return 'light'; break;
    case 'skfire': case 'sesa': if (elite) return 'blocked'; break;
    case 'erato': if (elite && skill === 2) return 'sleep'; break;
    case 'totter': return 'invisible';
    case 'sntlla': if (elite) return 'deployed'; break;
    case 'dusk': case 'brownb': case 'astesi': if (elite) return 'fullStacks'; break;
    case 'ashlok': if (elite) return 'groundTiles'; break;
    case 'noirc2': return 'fullStacks';
    case 'mantic': if (elite && skill === 2) return 'invisibleAttacker'; break;
  }
}

export function usesSolobladeHp(b: Build) {
  return b.character.subclass === 'Soloblade' && b.skill > 0 && !(b.operator === 'utage' && b.skill === 1)
    && !(b.operator === 'helage' && b.skill === 1) && b.operator !== 'noirc2' && !(b.operator === 'zuole' && b.skill === 3);
}

export function solobladeHp(b: Build) {
  // The three S2 activations spend half of current HP. Start at full HP
  // before the cost unless the reader specifies the HP at the strike.
  const cost = b.skill === 2 && ['akafyu', 'utage', 'zuole'].includes(b.operator);
  return Math.min(100, Math.max(1, b.strikeHp ?? (cost ? 50 : 100)));
}

export function damageStackLimit(b: Build) {
  return b.skill !== 2 ? 0 : b.operator === 'delphn' ? 4 : b.operator === 'puzzle' ? 10 : 0;
}

export function damageStacks(b: Build) {
  const limit = damageStackLimit(b);
  return Math.min(limit, Math.max(0, Math.round(b.dotStacks ?? limit)));
}

export function damageConditionLabel(b: Build, condition: NonNullable<ReturnType<typeof damageCondition>>) {
  return condition === 'linger' ? say('condition.branch.linger', { seconds: secondaryTalent(b, 1)['halo2_t_1[weak].interval'] })
    : say(`condition.branch.${condition}`);
}

export function branchConditions(b: Build): ModelText[] {
  const labels: ModelText[] = [];
  const condition = damageCondition(b);
  if (condition && b.damageCondition) labels.push(damageConditionLabel(b, condition));
  if (usesSolobladeHp(b)) labels.push(say('condition.strikeHp', { hp: solobladeHp(b) }));
  if (damageStackLimit(b)) labels.push(say('condition.dotStacks', { count: damageStacks(b) }));
  if (b.operator === 'rosmon' && b.elite === 2)
    labels.push(say(b.casterDeployed !== false ? 'condition.caster' : 'condition.noCaster'));
  if (b.operator === 'pallas' && b.elite && b.skill) {
    if (b.belowVigor) labels.push(say('condition.belowVigor'));
    if (b.skill === 3 && b.meleeAhead) labels.push(say('condition.meleeAhead'));
  }
  return labels;
}

const pallasVigor = [.3, .3, .3, .35, .35, .35, .4, .45, .45, .5];
const shamareAmplification = [1.3, 1.3, 1.3, 1.4, 1.4, 1.4, 1.5, 1.6, 1.7, 1.8];

export function adjustBranchDamage(b: Build, s: Rank, notes: ModelText[]) {
  const { operator: id, elite, skill, rank, potential } = b;
  const e2 = elite === 2, pot = potential >= 5;
  const attack = (value: number) => { s.atk = (s.atk ?? 0) + value; };
  const speed = (value: number) => { s.attack_speed = (s.attack_speed ?? 0) + value; };
  const scale = (value: number) => { s.atk_scale = (s.atk_scale ?? 1) * value; };
  if (usesSolobladeHp(b)) {
    const hp = solobladeHp(b);
    const maximum = (id === 'zuole' ? [30, 40, 50] : [50, 75, 100])[elite];
    if (id === 'zuole' && skill === 1) {
      s.hits = hp < 50 ? 3 : hp < 80 ? 2 : 1;
      s.skip_scope = 1;
    } else {
      speed(maximum * Math.min(1, (100 - hp) / [50, 60, 70][elite]));
    }
    notes.push(say('note.branch.strikeHp', { hp }));
  }
  if (id === 'sophia' && skill === 2) {
    // At three Block, Whislash receives her own amplified melee aura.
    speed(([2, 4, 6][elite] + (pot ? 2 : 0)) * (1 + rank / 10));
    notes.push(say('note.branch.whislash'));
  }
  if (id === 'pallas' && elite) {
    const self = skill === 3 && !b.meleeAhead;
    if (!b.belowVigor) attack(self ? pallasVigor[rank - 1] : e2 ? .25 : .15);
    notes.push(say(b.belowVigor ? 'note.branch.noVigor' : self ? 'note.branch.skillVigor' : 'note.branch.vigor'));
  }
  if (id === 'lionhd' && elite) {
    const count = Math.min(pot ? 6 : 5, b.targetCount ?? 1);
    attack(count * (e2 ? .04 : .03));
    notes.push(say('note.branch.leonhardt', { count }));
  }
  if (id === 'broca' && elite) {
    if ((b.targetCount ?? 1) >= 2) attack((e2 ? .12 : .06) + (pot ? .02 : 0));
    notes.push(say('note.branch.broca'));
  }
  if (id === 'tmslot' && elite) attack((e2 ? .08 : .04) + (pot ? .03 : 0));
  if (damageStackLimit(b)) {
    const count = damageStacks(b);
    s.arts_dot = count * (id === 'delphn' ? .06 : [.06, .07, .08, .09, .10, .11, .12, .13, .14, .15][rank - 1]);
    s.skip_scope = 1;
    notes.push(say(id === 'delphn' ? 'note.branch.delphine' : 'note.branch.puzzle', { count }));
  }
  if (id === 'hodrer' && skill === 3) {
    s.true_dot = 200;
    s.skip_scope = 1;
    notes.push(say('note.branch.engaged'));
  }
  const active = !!b.damageCondition;
  switch (damageCondition(b)) {
    case 'equipment':
      // The Tactical Equipment description specifies a flat −160 at all ten ranks.
      if (active) s.def_delta = -160;
      s.skip_scope = 1;
      notes.push(say(active ? 'note.packet.equipment' : 'note.packet.otherBlocker'));
      break;
    case 'bound':
      if (active) {
        // Indigo cannot target a Bound enemy with her ordinary attacks.
        s.atk_scale = [.10, .10, .10, .12, .12, .12, .15, .17, .17, .2][rank - 1];
        s.bound_tick = .5;
        s.skip_scope = 1;
      }
      notes.push(say(active ? 'note.branch.bound' : 'note.branch.free'));
      break;
    case 'snow':
      if (active) s.arts_dot = .2;
      s.skip_scope = 1;
      notes.push(say(active ? 'note.branch.snow' : 'note.branch.bare'));
      break;
    case 'above80':
      if (active) s.final_scale = (e2 ? 1.18 : 1.10) + (pot ? .02 : 0);
      notes.push(say(active ? 'note.branch.above80' : 'note.branch.below80'));
      break;
    case 'selfBlock':
      if (!active) scale(1.2);
      notes.push(say(active ? 'note.branch.selfBlock' : 'note.branch.instructor'));
      break;
    case 'air':
      if (active) {
        if (id === 'cutter') scale(2);
        if (id === 'shotst') scale((e2 ? 1.35 : 1.2) + (pot ? .05 : 0));
        if (id === 'qanik') s.final_scale = (e2 ? 1.2 : 1.1) + (pot ? .02 : 0);
      }
      notes.push(say(active ? 'condition.aerialTarget' : 'condition.groundEnemy'));
      break;
    case 'lowHp':
      if (active) {
        const bonus = id === 'absin' ? (e2 ? .24 : .12) + (pot ? .06 : 0)
          : id === 'slbell' ? (e2 ? .30 : .15) + (pot ? .03 : 0)
          : ([.10, .20, .30][elite] + (pot ? .03 : 0)) * shamareAmplification[rank - 1];
        s.final_scale = 1 + bonus;
      }
      notes.push(say(active ? 'note.branch.lowHp' : 'note.branch.highHp'));
      break;
    case 'light':
      if (id === 'aglna2') break;
      if (active) scale(pot ? 1.36 : 1.3);
      notes.push(say(active ? 'note.branch.light' : 'note.branch.heavy'));
      break;
    case 'blocked':
      if (id === 'blkkgt') {
        s.skip_scope = 1;
        s.hits = active ? 3 : 2;
      } else if (active) s.final_scale = id === 'skfire' ? (e2 ? 1.15 : 1.07) + (pot ? .03 : 0)
        : (e2 ? 1.14 : 1.07) + (pot ? .02 : 0);
      notes.push(say(active ? 'condition.targetBlocked' : 'note.branch.notBlocked'));
      break;
    case 'sleep':
      if (active) s.def_penetrate = e2 ? .5 : .4;
      notes.push(say(active ? 'note.branch.asleep' : 'note.branch.awake'));
      break;
    case 'invisible':
      if (active) attack([.04, .10, .17][elite] + (pot ? .03 : 0));
      notes.push(say(active ? 'note.branch.invisible' : 'note.branch.visible'));
      break;
    case 'deployed':
      if (active) attack((e2 ? .15 : .1) + (pot ? .03 : 0));
      notes.push(say(active ? 'note.branch.deployed' : 'note.branch.early'));
      break;
    case 'fullStacks':
      if (active) {
        if (id === 'dusk') attack(.02 * (e2 ? (pot ? 18 : 15) : (pot ? 13 : 10)));
        if (id === 'brownb') attack(5 * ((e2 ? .05 : .03) + (pot ? .01 : 0)));
        if (id === 'astesi') speed(5 * (e2 ? 5 : 3));
        if (id === 'noirc2') attack(3 * [.03, .05, .07][elite]);
      }
      notes.push(say(active ? 'note.branch.stacked' : 'note.branch.empty'));
      break;
    case 'groundTiles':
      if (active) attack(e2 ? .08 : .04);
      notes.push(say(active ? 'note.branch.ground' : 'note.branch.otherTiles'));
      break;
    case 'invisibleAttacker':
      if (active) attack((e2 ? .5 : .25) + (pot ? .04 : 0));
      notes.push(say(active ? 'note.branch.hidden' : 'note.branch.revealed'));
      break;
  }
}
