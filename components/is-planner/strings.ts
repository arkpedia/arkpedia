const numbers = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 3 });

export function formatRunStat(value: number | null) {
  // Swiss grouping, with a straight apostrophe in the planner's monospace figures.
  return value == null ? '—' : numbers.format(value).replaceAll('’', "'");
}

export const TEXT = {
  title: 'Integrated Strategies',
  themeName: (id: number, name: string) => `IS${id} · ${name}`,
  themeNumber: (id: number) => `IS${id}`,
  variants: (n: number) => `${n} variants`,
  floorEffect: (hp: number, atk: number) => `HP +${hp}% · ATK +${atk}%`,
  playbackMissing: 'No fixed enemy routes for this selection. See possible spawns below.',
  playbackPartial: (timed: number, total: number) => `Playback covers ${timed} of ${total} guaranteed enemies. Other routes are unavailable.`,
  playbackFixed: 'Playback shows guaranteed waves. Possible reinforcements are listed below.',
  description: 'Explore stages by floor and compare enemies and squad stats under the rules of your run.',
  eyebrow: 'Expedition planner', back: 'Game modes',
  seasons: 'Integrated Strategies themes', loading: 'Loading expedition…',
  unavailable: 'This expedition could not be loaded.', retry: 'Try again',
  none: 'None', easy: 'Easy', difficulty: 'Difficulty', setting: 'Run settings', depth: 'Floor depth', compactDepth: 'Depth',
  guide: 'Ending guide', guideLoading: 'Loading ending guide…', archive: 'Archive', backToRun: 'Back to run',
  ingots: 'Ingots', opening: 'First 20s', perFloor: 'Each floor',
  artifacts: 'Artifacts', squad: 'Squad', reset: 'Reset', resetRun: 'Reset run', confirm: 'Reset this run?',
  resetDetail: 'Clear this theme’s operators, artifacts, run settings and ending progress.',
  cancel: 'Cancel', apply: 'Done', bonus: 'Starting squad', noSquad: 'No squad bonus',
  mechanics: 'Theme rules', selected: 'Selected', search: 'Search by name or effect', clear: 'Clear all',
  noResults: 'No matches. Try another name or effect.', floor: 'Floor', stages: 'Stages',
  backToStages: 'All stages', emergency: 'Emergency', variant: 'Variant', stagePage: 'Stage details',
  enemies: 'Enemies', enemy: 'Enemy', effects: 'Modifiers', calculated: 'Applied to stats', rules: 'Rules and conditions',
  difficultyRules: 'Difficulty rules', fullArchive: 'Stage archive', endingSource: 'Guide source',
  base: 'Base', current: 'Current', quantity: 'Count', possible: 'Possible', unknown: 'No enemy data for this variant.',
  mapUnavailable: 'Map unavailable', noImages: 'Open stage details', inspect: 'Inspect stats',
  emptyTeam: 'Add operators to see how your artifacts and run settings change their stats.',
  about: 'Melee and ranged bonuses use the operator’s deployment type, including permanent changes from equipped modules. Conditional placements, skills, talents and other module combat effects are excluded.',
  note: 'Effects that depend on battle conditions are listed separately. An empty value means the stat is unknown.',
  guideNote: 'Open an ending to reveal its route. Check off each step and select an item to see where to find it and what it does.',
  howToGet: 'How to get it', itemEffect: 'Effect', avoid: 'Avoid', optional: 'Optional', routeItem: 'Route item',
  themeArt: (theme: string) => `Theme artwork · ${theme}`,
  viewArt: (name: string) => `View artwork · ${name}`,
  partial: 'Conditional or uncalculated effects',
  stageSearch: 'Search all stages', emptyFloor: 'No stages for this floor and difficulty. Try a different depth or difficulty.',
};

const art = '/content-art/integrated-strategies/';
// Global IS numbers start with Fungimist. The game's permanent topic IDs start with Phantom.
export const seasons = [
  { id: 2, name: 'Phantom & Crimson Solitaire', short: 'Phantom', art: art + 'cg/24_rl01.webp', focus: '41%' },
  { id: 3, name: 'Mizuki & Caerula Arbor', short: 'Mizuki', art: art + 'cg/pic_rogue_2_50.webp', focus: '53%' },
  { id: 4, name: 'Expeditioner’s Jǫklumarkar', short: 'Sami', art: art + 'cg/pic_rogue_3_33.webp', focus: '39%' },
  { id: 5, name: 'Sarkaz’s Furnaceside Fables', short: 'Sarkaz', art: art + 'cg/pic_rogue_4_34.webp', focus: '49%' },
  { id: 6, name: 'Sui’s Garden of Grotesqueries', short: 'Sui', art: art + 'cg/pic_rogue_5_48.webp', focus: '50%' },
];
