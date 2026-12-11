import { ENEMIES_TEXT } from '@/components/enemies/strings';

type EnemyKey = keyof typeof ENEMIES_TEXT.messages;

/** The enemy record's own words (data/enemies: rank, attack_position, damage_type, movement), each
    with its message. A word the record adds later shows as written until it gets one here. */
const WORDS: Record<string, EnemyKey> = {
  Melee: 'attack.melee', Ranged: 'attack.ranged', 'Melee and Ranged': 'attack.both',
  Physical: 'damage.physical', Arts: 'damage.arts', Healing: 'damage.healing', 'No Damage': 'damage.none',
  Ground: 'movement.ground', Flying: 'movement.flying',
};
const RANKS: Record<string, EnemyKey> = { Normal: 'tag.Normal', Elite: 'tag.Elite', Boss: 'tag.Boss' };

/** Words one record value in the reader's language, given the page's ENEMIES_TEXT reader. */
export function enemyWord(t: (key: EnemyKey) => string, value: string): string {
  return Object.hasOwn(WORDS, value) ? t(WORDS[value]) : value;
}

/** One of the nine statuses (ENEMY_STATUSES), in the reader's language; any other value as written. */
export function enemyStatusWord(t: (key: EnemyKey) => string, status: string): string {
  const key = `statusName.${status}`;
  return Object.hasOwn(ENEMIES_TEXT.messages, key) ? t(key as EnemyKey) : status;
}

export function enemyRankWord(t: (key: EnemyKey) => string, rank: string): string {
  return Object.hasOwn(RANKS, rank) ? t(RANKS[rank]) : rank;
}
