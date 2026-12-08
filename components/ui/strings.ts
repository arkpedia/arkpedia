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

  'server.en': 'Global',
  'server.jp': 'Japan',
  'server.kr': 'Korea',

  'rarity.label': '{count}-star',
  'scroll.through': 'Scroll through {label}',
  'scroll.back': 'Scroll back through {label}',
  'scroll.on': 'Scroll on through {label}',
});
