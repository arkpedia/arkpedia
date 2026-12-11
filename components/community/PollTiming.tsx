import type { PublicPoll } from '@/lib/polls/settings';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { POLLS_TEXT } from './strings';

export default function PollTiming({poll}: {poll: PublicPoll}) {
  const text = useSiteText(POLLS_TEXT);
  // English keeps the device's own date and time order, as before; another site language writes its own.
  const locale = useSiteLocale();
  if (poll.closesAt === null) return null;
  const date = new Date(poll.closesAt);
  const time = <time dateTime={date.toISOString()}>{date.toLocaleString(locale === 'en-GB' ? undefined : locale, {year:'numeric', month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short'})}</time>;
  return <p className="hint">{withNodes(params => text(poll.open ? 'timing.closes' : 'timing.closed', params), { time })}
    {poll.resultsAfterClose && <><br/>{text('timing.resultsAfter')}</>}
  </p>;
}
