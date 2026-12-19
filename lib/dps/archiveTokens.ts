import type { ArchivedAction } from './archivedSkills';
import type { Build } from './calculator';

type Rank = Record<string, number>;

// Pinned character_table: token ATK at levels 1 and max for each promotion.
// Summon levels follow the owner's phase and level, but they do not inherit
// the owner's trust, potential ATK or equipment stats.
interface Actor {
  interval: number;
  phases: [number, number][];
}
const actors: Record<string, Actor> = {
  bstalk: { interval: 1.25, phases: [[162, 232], [240, 321], [331, 404]] },
  blkngt: { interval: 1.25, phases: [[191, 273], [282, 376], [388, 474]] },
  kalts: { interval: 2, phases: [[545, 827], [827, 1149], [1149, 1402]] },
  vigil: { interval: 1.25, phases: [[149, 213], [220, 294], [304, 371]] },
  radian1: { interval: 1.2, phases: [[314, 365], [365, 419], [419, 471]] },
  radian2: { interval: 1.8, phases: [[544, 632], [632, 727], [727, 773]] },
  radian3: { interval: 1.3, phases: [[493, 573], [573, 659], [659, 741]] },
};

// Numeric operands from skill_table. Only retain the owner's SP and cast
// duration. The description's ATK percentage may belong to another actor.
export function compileToken(key: string, index: number, original: Rank): { rank: Rank; action: ArchivedAction } | undefined {
  if (index < 0 || index >= 10) return;
  const { duration, sp, initialSp } = original;
  const entry = (action: ArchivedAction, fields: Rank = {}) => ({
    rank: { duration, sp, initialSp, token_case: 1, ...fields },
    action: { ...action, snapshot: true as const },
  });
  switch (key) {
    case 'bstalk:2':
      return entry({ kind: 'attack', type: 'Physical', targets: 1, scope: 'note.actor.crab' });
    case 'blkngt:1': {
      const rage = [.2, .23, .26, .3, .33, .36, .4, .45, .5, .55][index];
      return entry({ kind: 'attack', type: 'Physical', targets: 1, scope: 'note.actor.rage' },
        { actor_atk: rage, actor_speed: rage });
    }
    case 'blkngt:2':
      return entry({ kind: 'attack', type: 'Arts', targets: 'area', scope: 'note.actor.slumber' },
        { atk_scale: [1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5, 1.7, 1.9, 2.1][index] });
    case 'kalts:1':
      return entry({ kind: 'attack', type: 'Physical', targets: 1, scope: 'recovery.mon3tr' });
    case 'kalts:2':
      return entry({ kind: 'attack', type: 'Physical', targets: 3, scope: 'note.actor.mon3tr' },
        { actor_atk: [.2, .25, .3, .35, .4, .45, .5, .6, .75, .9][index] });
    case 'kalts:3':
      return entry({ kind: 'attack', type: 'True', targets: 1, scope: 'note.actor.decay' },
        { decay: [1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.3, 2.6][index] });
    case 'radian:1':
      return entry({ kind: 'attack', type: 'Physical', targets: 1, scope: 'note.actor.tower' });
    case 'radian:2':
      return entry({ kind: 'attack', type: 'Physical', targets: 3, scope: 'note.actor.lanes' },
        { actor_atk: [.2, .25, .3, .35, .4, .45, .5, .6, .65, .8][index] });
    case 'radian:3':
      return entry({ kind: 'attack', type: 'Arts', targets: 1, scope: 'note.actor.link' },
        { actor_atk: [.5, .6, .7, .8, .9, 1, 1.1, 1.2, 1.3, 1.5][index],
          final_scale: [1.1, 1.1, 1.1, 1.1, 1.2, 1.2, 1.2, 1.2, 1.25, 1.35][index] });
    case 'vigil:1':
      return entry({ kind: 'attack', type: 'Physical', targets: 1, scope: 'note.actor.pack' },
        { followup_hits: 2, followup_scale: 1, followup_original: 1 });
    case 'vigil:2':
      return entry({ kind: 'cast', type: 'Physical', targets: 1, scope: 'note.actor.wolf' },
        { atk_scale: [1.4, 1.45, 1.5, 1.55, 1.6, 1.65, 1.7, 1.8, 1.9, 2][index],
          followup_hits: 1, followup_scale: 1, followup_original: 1 });
    // These packets originate from the deployed operator, even when the
    // selected skill deploys, transforms or upgrades a separate unit.
    case 'toledo:2':
      return entry({ kind: 'attack', type: 'Arts', targets: 1, scope: 'note.actor.legend' },
        { fragile_factor: (11 + index) / 10 });
    case 'makoto:1':
      return entry({ kind: 'attack', type: 'Arts', targets: 1, scope: 'note.actor.orpheus' },
        { atk_scale: [1.1, 1.2, 1.3, 1.5, 1.7, 1.9, 2.1, 2.3, 2.5, 2.8][index] });
    case 'makoto:2':
      return entry({ kind: 'attack', type: 'Arts', targets: index < 6 ? 3 : 4, scope: 'note.actor.thanatos' },
        { atk_scale: [1.2, 1.3, 1.4, 1.6, 1.8, 2, 2.2, 2.3, 2.4, 2.5][index] });
    case 'makoto:3':
      return entry({ kind: 'attack', type: 'Arts', targets: index < 6 ? 3 : 4, scope: 'note.actor.weakness' },
        { atk_scale: (14 + index) / 10, attack_speed: 15 + 5 * index, weakness: 1 });
    case 'necras:3':
      return entry({ kind: 'cast', type: 'Arts', targets: 'area', scope: 'note.actor.volley' },
        { atk_scale: [4.5, 4.8, 5.2, 5.5, 5.8, 6.2, 6.5, 7, 7.5, 8][index], hits: index < 7 ? 2 : 3 });
  }
}

// Called on the per-calculation rank copy, never the shared profile.
export function adjustToken(build: Build, rank: Rank) {
  const { operator, elite, potential, skill } = build;
  if (operator === 'vigil' && elite === 2) rank.def_ignore = potential >= 5 ? 200 : 175;
  if (operator === 'toledo') {
    const fragile = (elite === 2 ? .16 : .08) + (potential >= 5 ? .02 : 0);
    rank.final_scale = 1 + fragile * rank.fragile_factor;
  }
  if (operator === 'makoto') {
    rank.atk = [.4, .6, .8][elite] + (potential >= 5 ? .05 : 0);
    rank.base_attack_time = .4;
    if (skill === 3) rank.heal_targets = build.rank < 7 ? 3 : 4;
  }
}

export function tokenStats(build: Build, rank: Rank, base: number): { atk: number; interval: number } | undefined {
  if (!rank.token_case) return;
  const { operator, elite, level, character, potential, skill } = build;
  const actor = actors[operator === 'radian' ? operator + skill : operator];
  if (!actor) return;
  const [min, max] = actor.phases[elite];
  const raw = Math.round(min + (max - min) * (level - 1) / Math.max(1, character.phases[elite].maxLevel - 1));
  const interval = Math.round(30 * actor.interval / (1 + (rank.actor_speed ?? 0))) / 30;
  let atk = raw * (1 + (rank.actor_atk ?? 0));
  if (operator === 'radian' && elite === 2) {
    const ownerAtk = base * (1 + (rank.actor_atk ?? 0));
    atk += ownerAtk * (potential >= 5 ? .15 : .12);
  }
  if (rank.decay && rank.duration > 0) {
    // The modifier samples remaining duration each second. With an opening
    // swing in second zero, samples are 0, 2, 4 ... strictly before expiry.
    const count = Math.ceil(rank.duration / interval);
    // PRTS 凯尔希, skill 3. Under PHY-Y the release interval is
    // fractional, while the ATK buff still changes once a second.
    let seconds = 0;
    for (let i = 0; i < count; i++) seconds += Math.floor(i * Math.round(interval * 30) / 30);
    atk *= 1 + rank.decay * (1 - seconds / count / rank.duration);
  }
  return { atk, interval };
}
