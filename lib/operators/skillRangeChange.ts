import type { CroppedRange } from './operatorTypes';

/** One skill's effect on the range, from data/skill-ranges.json. */
export interface SkillRangeChange {
  skillName: string | null;
  baseRangeId: string | null;
  baseRange: CroppedRange | null;
  /** One rangeId per skill level, indexed by the level's own position: 0-6 are levels
   *  1-7 and 7-9 are M1-M3. Always the full array, so it is read the same way whether
   *  or not the skill's range actually changes. */
  levelRangeIds: string[];
  /** The distinct grids those ids name -- one for all but four skills. Every id in
   *  levelRangeIds has an entry here; the build script fails rather than leave a hole. */
  grids: Record<string, CroppedRange>;
  /** Levels where the range differs from the level below ("M1", "Level 7"). Empty for
   *  a skill that holds one range throughout, which is all but four of them. */
  changesAt: string[];
}
