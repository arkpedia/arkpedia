import { Fragment, useEffect, useMemo, useState } from 'react';
import { CommunityEvent } from '@/lib/schedule/eventTypes';
import { eventEndTime, getEventStatus } from '@/lib/maps/mapProjection';
import { useShortCountdown } from '@/components/ui/useShortCountdown';
import { formatShortDate } from '@/lib/i18n/dateFormat';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { useCountryLabel } from '@/lib/i18n/useCountryLabel';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { offlineEditorialId } from '@/lib/i18n/recordEditorialText';
import { SCHEDULE_TEXT } from './strings';

const STATUS_PRIORITY: Record<'live' | 'upcoming' | 'ended', number> = { live: 0, upcoming: 1, ended: 2 };

/** "19 Aug 2026 – 2 Sept 2026", or one date where the event is a single day, in the reader's
 *  locale (useSiteLocale: en-GB for English, the order the rest of the site's dates read in).
 *  `timeZone` is the zone the dates are read in: UTC until the page has mounted, the
 *  reader's own after. */
function formatRange(locale: string, startTime: string, endTime: string | undefined, timeZone: 'UTC' | undefined): string {
  const fmt = (d: Date) => formatShortDate(d, locale, { timeZone });
  const a = new Date(startTime);
  // Same default the rest of the schedule uses when an event has no end: a day.
  const b = new Date(eventEndTime(startTime, endTime));
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return '';
  const from = fmt(a);
  const to = fmt(b);
  return from === to ? from : `${from} \u2013 ${to}`;
}

/**
 * `now` is the page's own clock (its getStaticProps). The server's HTML and the browser's
 * first render must be the same text, or React throws that HTML away (errors #418, #423,
 * #425) and every reader outside UTC saw the dates flash: so both render the statuses at
 * the page's clock and the dates in UTC, and the reader's clock and zone take over once
 * the page has mounted.
 */
export default function EventListPanel({ events, now: renderedAt }: { events: CommunityEvent[]; now: number }) {
  const [clock, setClock] = useState<{ now: number; timeZone: 'UTC' | undefined }>({ now: renderedAt, timeZone: 'UTC' });
  const { now, timeZone } = clock;
  const text = useSiteText(SCHEDULE_TEXT);
  const locale = useSiteLocale();
  const countryLabel = useCountryLabel();
  const eventTitle = useRecordEditorialText('record-community-events');
  const countdown = useShortCountdown();

  useEffect(() => {
    const tick = () => setClock({ now: Date.now(), timeZone: undefined });
    tick();
    const interval = setInterval(tick, 60000);
    return () => clearInterval(interval);
  }, []);

  // Live first, then upcoming soonest-first. The archive starts with the latest finish.
  const sorted = useMemo(() => {
    const withStatus = events.map((ev) => ({ ...ev, status: getEventStatus(ev.startTime, ev.endTime, now) }));
    return withStatus.sort((a, b) => {
      if (STATUS_PRIORITY[a.status] !== STATUS_PRIORITY[b.status]) return STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (a.status === 'ended') {
        return eventEndTime(b.startTime, b.endTime) - eventEndTime(a.startTime, a.endTime)
          || Date.parse(b.startTime) - Date.parse(a.startTime);
      }
      return Date.parse(a.startTime) - Date.parse(b.startTime);
    });
  }, [events, now]);

  if (events.length === 0) {
    return (
      <div className="waiting-box">
        <p className="hint">{text('offline.none')}</p>
      </div>
    );
  }

  const firstPast = sorted.find(event => event.status === 'ended');

  /* One column of event links. It does not scroll itself: the panel that holds it
     is the one scroller (a second one inside it left two thumbs on one list). */
  return (
    <div className="community-event-list">
      {sorted.map(ev => {
        const title = eventTitle(offlineEditorialId(ev), 'title', ev.name);
        return <Fragment key={JSON.stringify([ev.name, ev.country, ev.startTime, ev.lat, ev.lng, ev.url])}>
          {ev === firstPast && <h3 className="community-event-divider">{text('offline.past')}</h3>}
          <a href={ev.url || undefined} target="_blank" rel="noreferrer" className="panel community-event-item">
            <span className="community-event-name">
              <span className={`event-status-dot event-status-${ev.status}`} />
              <span lang={title.text !== ev.name ? title.lang : undefined}>{title.text}</span>
            </span>
            <span className="hint">{countryLabel(ev.country)}</span>
            {ev.kind && <span className="label-tag">{text(`offline.kind.${ev.kind}`)}</span>}
            <span className="hint">
              {ev.status === 'live' && text('offline.liveNow')}
              {ev.status === 'upcoming' && text('offline.in', { time: countdown(ev.startTime, now, 'full') })}
              {ev.status === 'ended' && text('offline.ended')}
            </span>
            {/* "Live now" says WHEN in the loosest possible sense. The actual
                window is the thing a reader is planning around. */}
            <span className="hint event-list-range">{formatRange(locale, ev.startTime, ev.endTime, timeZone)}</span>
          </a>
        </Fragment>;
      })}
    </div>
  );
}
