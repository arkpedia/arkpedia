import type { HeadhuntingBanner } from './headhuntingBanners';

export interface BannerOperator {
  name: string;
  rarity: 6 | 5 | 4;
}
const LINEUP_PENDING = 'Lineup to be confirmed.';

/** What a banner whose lineup is pending says in its place: the rate-ups the official CN
 *  announcement names, in its Chinese (an operator not out yet has no record, so no English
 *  name), else that the lineup is to be confirmed. Takes the banner so no display forgets them. */
export function lineupPendingNote(banner: Pick<HeadhuntingBanner, 'announcedLineup' | 'globalLineupPending'>): string {
  const parts = lineupPendingParts(banner);
  if (parts.kind === 'awaitingGlobal') return 'Awaiting Global lineup confirmation.';
  if (parts.kind === 'pending') return LINEUP_PENDING;
  const groups = parts.groups.map(group => `${group.names.join(', ')} (${group.kind === 'six' ? '6★' : group.kind === 'rateUpSix' ? '6★, increased chance' : group.kind === 'four' ? '4★' : '5★'})`);
  return `Announced rate-up: ${groups.join(' · ')}. ${LINEUP_PENDING}`;
}

/** The same note as parts, for a page that words it in the reader's language
 *  (pages/gacha-simulator.tsx): awaiting Global's lineup, to be confirmed, or the announced
 *  rate-ups by group, each group's names as the announcement wrote them. */
export function lineupPendingParts(banner: Pick<HeadhuntingBanner, 'announcedLineup' | 'globalLineupPending'>):
  { kind: 'awaitingGlobal' } | { kind: 'pending' } | { kind: 'announced'; groups: { kind: 'six' | 'rateUpSix' | 'five' | 'four'; names: string[] }[] } {
  if (banner.globalLineupPending) return { kind: 'awaitingGlobal' };
  const announced = banner.announcedLineup;
  if (!announced) return { kind: 'pending' };
  const groups = ([['six', announced.six], ['rateUpSix', announced.rateUpSix], ['five', announced.five], ['four', announced.four ?? []]] as const)
    .filter(([, names]) => names.length).map(([kind, names]) => ({ kind, names: [...names] }));
  return groups.length ? { kind: 'announced', groups } : { kind: 'pending' };
}

/** A banner published before its lineup is known: a pool the game client or a recurring
 * schedule announced, with no wiki row for its window yet, or a banner an official CN
 * announcement named whose operators do not all have records yet (it shows the post's names
 * meanwhile, lineupPendingNote). Pending ends with a wiki row for its window, or, for an
 * announced banner, once those records exist. Its lineup arrays are empty rather than known
 * to be empty, so it says so instead of listing no one. */
export function isLineupPending(banner: Pick<HeadhuntingBanner, 'lineupSource' | 'globalLineupPending'>): boolean {
  return !!banner.globalLineupPending || banner.lineupSource === 'pending';
}

/** The longest lineup the home page draws as portrait tiles; past it (a Kernel Locating pool
 *  lists 36) they are square icons. */
export const TILE_LINEUP_MAX = 12;

/** Secondary rate-ups are returning limited operators, not the banner's
 * featured 6-stars. Keep the data's distinction in every lineup display. */
export function getBannerLineup(banner: Pick<HeadhuntingBanner, 'six_stars' | 'five_stars' | 'four_stars' | 'rate_up_six_stars' | 'pull_type'>): { featured: BannerOperator[]; returning: BannerOperator[] } {
  const featured: BannerOperator[] = [
    ...[...new Set(banner.six_stars || [])].map(name => ({ name, rarity: 6 as const })),
    ...[...new Set(banner.five_stars || [])].map(name => ({ name, rarity: 5 as const })),
    ...[...new Set(banner.four_stars || [])].map(name => ({ name, rarity: 4 as const })),
  ];
  const names = new Set(featured.map(operator => operator.name));
  const returning = banner.pull_type === 'limited'
    ? [...new Set(banner.rate_up_six_stars || [])].filter(name => !names.has(name)).map(name => ({ name, rarity: 6 as const }))
    : [];
  return { featured, returning };
}
