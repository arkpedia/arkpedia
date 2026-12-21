// First playable appearance of each stage in config/ccb-archive.json. Keep the
// contract archive out of the browser bundle. The archive parity test covers
// reruns and the 01-04 map that only appears in season 2.
const battleplans = [
  ['01-01', '01-02', '01-03', '01-05', '01-07'],
  ['02-01', '02-02', '02-03', '01-04_b'],
  ['03-01', '03-02', '03-03'],
  ['04-01', '04-03', '04-05'],
  ['05-01', '05-03', '05-05'],
];
const battleplanLinks = new Map<string, string>(battleplans.flatMap((maps, i) => maps.map(map => [
  `level_crisis_v2_${map.replace(/_b$/, '')}`,
  `/game-modes/ccb?season=crisis_v2_season_${i + 1}_1&map=crisis_v2_${map}#ccb-stage`,
] as const)));

// Keep direct /stages/browse URLs usable, including the planner's Stage details link.
export function stageToolHref(slug: string, isListed: boolean): string | undefined {
  if (slug.startsWith('level_crisis_v2_')) return battleplanLinks.get(slug);
  if (!isListed) return;
  // The game numbers Phantom as ro1. Keep the entire slug for DLC and alternate forms.
  const topic = slug === 'level_rogue4_b-9' ? '4'
    : /^isw-(?:no|df|sp|du)_level_obt_roguelike_ro([1-9])(?:_levelreplacers|_dlc[12])?_level_rogue\1_[a-z0-9_-]+$/.exec(slug)?.[1];
  if (topic) return `/game-modes/is?season=${Number(topic) + 1}&stage=${encodeURIComponent(slug)}`;
}

const browseHref = (slug: string) => `/stages/browse?s=${encodeURIComponent(slug)}`;

export function stageHref(slug: string, isListed: boolean) {
  return stageToolHref(slug, isListed) ?? browseHref(slug);
}

// Only preserve the detail panel's scroll position for switches within the browser.
export function stageBrowserLink(slug: string, isListed: boolean, shallow = false) {
  const href = stageToolHref(slug, isListed);
  return href ? { href } : { href: browseHref(slug), shallow, scroll: false };
}
