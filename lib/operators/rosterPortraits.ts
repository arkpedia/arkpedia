import { communityOperators } from '@/lib/community/catalogues';
import { portraitPath } from '@/lib/account/portraits';

/** Amiya's other forms exist only promoted, so their portraits are filed as Elite 2's. */
const PROMOTED_ONLY = new Set(['char_1001_amiya2', 'char_1037_amiya3']);

/**
 * Each operator's 180x360 portrait, by name, for the roster's cards. From the catalogue the app
 * ships, so no data release has to carry them; an operator whose portrait is not published yet
 * is left out, and its card draws the square icon instead (components/operators/OperatorCard.tsx).
 */
export async function rosterPortraits(): Promise<Record<string, string>> {
  return Object.fromEntries((await communityOperators()).flatMap((operator): [string, string][] => {
    const id = operator.charIds[0];
    if (!id) return [];
    if (PROMOTED_ONLY.has(id)) return [[operator.name, portraitPath(`${id}#2`)]];
    return operator.noPortrait ? [] : [[operator.name, portraitPath(`${id}#1`)]];
  }));
}
