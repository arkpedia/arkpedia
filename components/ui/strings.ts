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
});
