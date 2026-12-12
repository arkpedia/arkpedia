import type { StartWords } from '@/lib/home/eventStartTimes';
import type { SiteText } from '@/lib/i18n/useSiteText';
import type { SCHEDULE_TEXT } from './strings';

type Say = SiteText<typeof SCHEDULE_TEXT.messages>;

/** The start-times dialog's words, worded by `text` (English, or the reader's language) and
 *  dated in `locale` (useSiteLocale). */
export function eventStartWords(text: Say, locale: string): StartWords {
  return {
    locale,
    schedule: schedule => schedule.kind === 'event'
      ? text('start.schedule.event', { server: text(`start.server.${schedule.server}`) })
      : text('start.schedule.broadcast', { game: text(`start.game.${schedule.game}`), region: text(`start.server.${schedule.region === 'global' ? 'en' : schedule.region}`) }),
    timing: timing => text(timing === 'confirmed' ? 'start.timing.confirmed' : timing === 'datamined' ? 'start.timing.datamined' : timing === 'cn-estimate' ? 'start.timing.cnEstimate' : 'start.timing.estimated'),
    half: (time, half) => text(half === 'am' ? 'start.am' : 'start.pm', { time }),
    place: zone => text(`place.${zone}`),
    caption: parts => text('start.caption', parts),
  };
}
