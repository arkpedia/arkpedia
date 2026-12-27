import { projectCell, type Floor2Layout } from '@/lib/is-planner/floorDraft';

export const coord = (id: number, width = 5) => String.fromCharCode(65 + id % width) + (1 + Math.floor(id / width));

export const cells = (width: number, height: number) => Array.from({ length: width * height },
  (_, i) => i % width + (height - 1 - Math.floor(i / width)) * width);

// Layout 8 on Floor 5 is narrower than its neighbours. Match the visible
// coordinate in the starting grid, never the raw index across different widths.
export function startCell(layout: Floor2Layout, width: number) {
  return projectCell(layout.start, layout.width ?? 5, width);
}

export function targets(layout: Floor2Layout) {
  const boss = layout.bosses?.length;
  return (boss ? FLOOR.boss : FLOOR.exits) + ' ' + (boss ? layout.bosses! : layout.exits).map(id => coord(id, layout.width)).join(' / ');
}

export function layoutText(layout: Floor2Layout) {
  return FLOOR.layout + ' ' + layout.id + ' · ' + FLOOR.start + ' ' + coord(layout.start, layout.width) + ' · ' + targets(layout);
}

export const FLOOR = {
  setPosition: 'Set position', currentTile: 'Current tile', changeStart: 'Change start',
  original: 'Choose your original starting tile. A1 is at the bottom left.',
  locate: 'Select the tile under your player marker. Keep the white corners visible.',
  marker: 'Show the white corners around your player marker and an exit, boss or familiar tile.',
  retryPosition: 'Choose another tile',
  view: 'Floor view', stages: 'Stage list', map: 'Floor map', back: 'Back to map',
  recognized: 'Tiles read', setup: 'Where did you start?', select: 'Choose your starting tile. Check the destination against your game.',
  floor: 'Floor', boss: 'Boss', toBoss: 'Direct to boss', bossMatch: 'Which boss tile do you see?',
  start: 'Start', exit: 'Exit', exits: 'Exits', position: 'You', unknown: 'Unknown', next: 'Next',
  match: 'Which exits do you see?', startAt: 'Start at', use: 'Use layout', layout: 'Layout',
  custom: 'Custom map', draw: 'Draw manually', change: 'New map', restart: 'Start over',
  replace: 'This clears the map and move history for this floor. Other floors and your checklist stay as they are.',
  setupHint: 'Layouts supply connections and destinations. Tap a tile to record what you see.',
  layoutHint: 'Check against your screen. These layouts come from community screenshots.',
  source: 'Layout source and license', credits: 'Original project', observations: 'Starting positions',
  example: 'Try example', preview: 'Example', mine: 'My map', reset: 'Reset example',
  demo: 'Example nodes and Energy. Changes here stay separate from your map.',
  run: 'Saved in this tab. Tap any tile to edit it.', energy: 'Energy',
  scan: 'Scan inventory', found: 'found', mode: 'Movement strategy', save: 'Save', spend: 'Spend', strategy: 'Starting Energy needed · Save keeps reusable charges when possible.', clearItem: 'Clear item',
  confirmItems: 'Confirm uses', check: 'A jump was detected. Check remaining uses before planning with items.',
  unknownItems: 'Unknown uses are excluded. Check Movement items.', carried: 'Movement items carried from Floor',
  checkNext: 'Next step', routeBlocked: 'Conflicts with', checklist: 'Ending checklist',
  enter: 'Enter your current Energy.', parts: 'Movement items', itemHelp: 'Set remaining uses. Routes can use up to two charges and update after each move. Random destinations are excluded. The camera never deducts charges.',
  itemCount: 'Uses left', undo: 'Undo move', move: 'Confirm move', walk: 'Walk', clear: 'Mark resolved', resolved: 'Resolved',
  resolve: 'Finish this tile in the game, then update Energy if it changed.', unmark: 'Mark unresolved', other: 'Other moves',
  edit: 'Edit tile', cells: 'grid', links: 'Connections',
  mark: 'I’m here', markBoss: 'Set boss', removeBoss: 'Remove boss', markExit: 'Set exit', removeExit: 'Remove exit', remove: 'Clear type',
  linkHelp: 'Toggle a link to a neighbor. Tracking keeps manual links. Changing exits or position clears move history.',
  kind: 'Tile type', routeVia: 'Route via here', skip: 'Remove stop', editHint: 'Set the tile type or edit connections.',
  unknownHelp: 'Check this tile in the game before moving. An unknown tile could be a fight.',
  choices: 'Event choices', stage: 'Find stage', stageHint: 'Choose the operation you see in the game.',
  compare: 'Compare routes', via: 'Via', direct: 'Direct exit', safe: 'Fewer fights', reward: 'More stops',
  hunt: 'Running out of Energy before the exit risks a Hunt. Hunt costs are not included.',
  bossWarning: 'Running out of Energy can trigger the boss before you reach its tile.',
  bossArrival: 'You reached the boss tile.', noBoss: 'No route to the boss. Check your position and tile connections.',
  missingBoss: 'Select the boss tile, then choose Set boss.',
  bossHelp: 'The boss tile is a route target. Energy depletion can also trigger the fight.',
  left: 'left', short: 'short', fights: (n: number) => n === 1 ? '1 fight' : n + ' fights',
  hidden: 'unknown', minimum: 'needed', costs: 'Each walking step costs 1 Energy. Resolve new tiles before moving on. Event effects and free passages are excluded.',
  noTarget: 'Mark the tile when you see it to compare a detour.',
  issues: {
    position: 'Select a tile and set your position.',
    exit: 'Select an exit tile, then choose Set exit.',
    arrived: 'You reached an exit. Update your map if you took a different path.',
    unreachable: 'No connected exit. Check your position and tile connections.',
  },
  unreachable: 'No connected route through this stop.', done: 'Done',
};
