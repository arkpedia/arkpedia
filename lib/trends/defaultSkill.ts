import type { RosterRanking } from '@/lib/community/rankings';

/**
 * The skill an operator uses on Trends when the reader has not chosen one.
 *
 * 4★ to 6★: the skill most often raised to Mastery 3 among opted-in community accounts
 * (RosterRanking.m3 counts E2 builds with M3 per skill slot). 3★ operators have one skill.
 * 1★ and 2★ have none. When the community sample is missing or too small, the operator's
 * last unlocked skill stands in, and the reason says so. An imported account's own in-game
 * default skill comes first for that account's operators.
 */
export interface DefaultSkill {
  /** 1 to 3, or 0 for an operator with no unlocked skill. */
  slot: number;
  reason: 'account' | 'community' | 'only' | 'fallback' | 'none';
  /** For a community default: the share of E2 builds with this skill at M3, 0 to 100. */
  share?: number;
}

/** Fewer M3 masteries than this across an operator's skills is too small a sample to rank them. */
export const DEFAULT_SKILL_MIN_MASTERIES = 5;

export function defaultSkill(unlocked: readonly number[], rarity: number | null | undefined,
  row?: Pick<RosterRanking, 'm3' | 'e2'>, inGame?: number): DefaultSkill {
  if (!unlocked.length) return { slot: 0, reason: 'none' };
  if (unlocked.length === 1) return { slot: unlocked[0], reason: 'only' };
  // The skill the player set as default in game, when the import recorded one that is unlocked.
  if (inGame !== undefined && unlocked.includes(inGame)) return { slot: inGame, reason: 'account' };
  const counts = unlocked.map(slot => row?.m3?.[slot - 1] ?? 0);
  const masteries = counts.reduce((sum, count) => sum + count, 0);
  if ((rarity ?? 0) >= 4 && row?.m3 && masteries >= DEFAULT_SKILL_MIN_MASTERIES) {
    // A tie goes to the later skill, as the fallback would.
    const most = Math.max(...counts);
    const slot = unlocked[counts.lastIndexOf(most)];
    return { slot, reason: 'community', ...(row.e2 > 0 && { share: Math.min(100, most * 100 / row.e2) }) };
  }
  return { slot: Math.max(...unlocked), reason: 'fallback' };
}

/** "Most mastered: M3 on 64% of E2 builds", for the skill picker. */
export function defaultSkillReason(choice: DefaultSkill) {
  switch (choice.reason) {
    case 'community': return choice.share === undefined ? 'Most mastered in community accounts'
      : `Most mastered: M3 on ${Math.round(choice.share)}% of E2 builds`;
    case 'account': return 'Your in-game default';
    case 'only': return 'Only skill';
    case 'fallback': return 'Last skill: not enough community data yet';
    case 'none': return 'No skill';
  }
}
