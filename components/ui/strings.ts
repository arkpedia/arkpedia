import { defineText } from '@/lib/i18n/siteText';

/** Labels said on every page: the countdown under an event or a banner, the game servers'
 *  names, a rarity read aloud, and a scrolling row's rail. */
export const COMMON_TEXT = defineText('common', 'Shared labels', {
  'countdown.startsIn': 'Starts in',
  'countdown.endsIn': 'Ends in',
  'countdown.ended': 'Ended',
  'countdown.labelled': '{label}: {time}',
  'countdown.days': '{days}d {hours}h {minutes}m',
  'countdown.hours': '{hours}h {minutes}m {seconds}s',
  'countdown.minutes': '{minutes}m {seconds}s',
  'countdown.short.days': '{days}d {hours}h',
  'countdown.short.hours': '{hours}h {minutes}m',
  'countdown.short.daysOnly': '{days}d',
  'countdown.short.hoursOnly': '{hours}h',
  'countdown.short.minutes': '{minutes}m',
  'countdown.short.now': 'Starting now',

  // How sure a date is: shown beside an event's, a banner's or an outfit's dates.
  'timing.confirmed': 'Confirmed',
  'timing.estimatedCn': 'Estimated (CN)',
  'timing.estimatedGlobal': 'Estimated (Global dates)',
  'timing.datamined': 'Datamined',
  'timing.cn-estimate': 'CN-based estimate',
  'timing.estimated': 'Estimated',
  'timing.global-fallback': 'Global dates',

  'server.en': 'Global',
  'server.jp': 'Japan',
  'server.kr': 'Korea',

  'rarity.label': '{count}-star',
  'scroll.through': 'Scroll through {label}',
  'scroll.back': 'Scroll back through {label}',
  'scroll.on': 'Scroll on through {label}',

  'back.title': 'Back (or to {label})',
  'back.label': 'Back',
  'beta': 'Beta',

  // A content card with nothing behind it, and the Story Collection mark.
  'content.noMap': 'No map data for this content',
  'content.noMapNote': 'no map data',
  'content.ministory': 'Story Collection: a small event with no new enemies or mechanics, and no re-run',
  'picker.find': 'Find event',
  'picker.findPlaceholder': 'Find event by name or code...',
  'picker.none': 'No matching events',
  // The kinds of content a stage belongs to (lib/enemies/enemyTypes.ts ContentKind).
  'contentKind.story': 'Main Story',
  'contentKind.event': 'Events',
  'contentKind.integrated_strategies': 'Integrated Strategies',
  'contentKind.annihilation': 'Annihilation',
  'contentKind.contingency_contract': 'Contingency Contract',
  'contentKind.reclamation': 'Reclamation Algorithm',
  'contentKind.sss': 'Stationary Security Service',
  'contentKind.supply': 'Supply',

  // The phone's filter bar and sheet.
  'filters.open': 'Filters',
  'filters.on': 'Filters on',
  'filters.remove': 'Remove filter: {label}',
  'filters.title': 'Filters',
  'filters.close': 'Close filters',
  'filters.noReset': 'No filter to reset',
  'filters.reset': 'Reset',
  'filters.done': 'Done',

  // The site information pages' side menu.
  'info.nav': 'Site information',
  'info.about': 'About Arkpedia',
  'info.privacy': 'Privacy notice',
  'info.choices': 'Privacy choices',
  'info.contents': 'On this page',

  // The padlock beside a section an import fills in. {what} names the section ("Operators");
  // {whatLower} is the same, lower case.
  'lock.lockedTitle': '{what} are locked: press to edit them',
  'lock.unlockedTitle': 'Lock {whatLower} so they are not changed by accident',
  'lock.locked': 'Locked',
  'lock.unlocked': 'Unlocked',

  'dialog.close': 'Close {label}',
  'popover.closeSource': 'Close source preview',
  // {label} is the search box's own label, lower case.
  'search.clear': 'Clear {label}',
  'tabs.deleteHint': 'Press Delete to remove it.',

  // Dragging a row of a list to reorder it.
  'reorder.releaseCancel': 'Release to cancel',
  'reorder.releaseMove': 'Release to move',
  'reorder.moved': 'Moved {title} to position {position}.',
  'reorder.cancelled': 'Reordering {title} cancelled.',
  'reorder.moving': 'Moving {title}. Release outside the list or press Escape to cancel.',
});
