import type { GuideRosterRow } from './operatorGuide';

type Ordered = Pick<GuideRosterRow, 'name' | 'rarity' | 'released'>;

/** The picker's order: the newest release first, since that is the operator an editor most
 *  often comes to write about. A record with no date goes last, by rarity then name. */
export function byNewestRelease(a: Ordered, b: Ordered): number {
  if (a.released !== b.released) {
    if (a.released === undefined) return 1;
    if (b.released === undefined) return -1;
    return b.released - a.released;
  }
  return (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name);
}
