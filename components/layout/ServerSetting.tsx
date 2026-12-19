import { useContext } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { SERVER_IDS } from '@/lib/account-import/records';
import { formatCountdown } from '@/lib/schedule/opsSchedules';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { useReaderClock } from '@/lib/time/readerClock';
import { replayClockSync } from '@/lib/ui/clockSync';
import { SERVER_TIME, serverClockAt, serverOffsetLabel } from '@/lib/time/servers.mjs';
import { chooseSiteServer, useSiteServer } from '@/lib/time/siteServer';
import { COMMON_TEXT } from '@/components/ui/strings';
import { CHROME_TEXT } from './strings';

/**
 * The game server the site follows, at the head of Settings: its clock and daily reset, and
 * when events, banners and maintenance start and end. It is the same choice the reset label in
 * the header steps through, said in words, with each server's UTC offset under its name and
 * the chosen one's times beneath (the Endfield site's Settings, which the owner preferred:
 * 2026-12-14).
 *
 * Its own setting, apart from the language: a reader can read Japanese and play on Global.
 * Only servers the site holds a calendar for are offered (lib/account-import/records SERVER_IDS).
 *
 * The times are blank on the server's render and the first client one, like the header clock
 * (ServerClock.tsx): a clock prerendered is a hydration mismatch.
 */
export default function ServerSetting() {
  const t = useSiteText(CHROME_TEXT);
  const common = useSiteText(COMMON_TEXT);
  const { lang } = useContext(SiteTextContext);
  const server = useSiteServer();
  const now = useReaderClock(0, { tickMs: 1000, onFocus: true });
  const time = now ? serverClockAt(new Date(now), server) : null;
  const hour = String(SERVER_TIME[server].resetHour).padStart(2, '0') + ':00';
  const options = SERVER_IDS.map(id => ({
    value: id,
    ariaLabel: common(`server.${id}`),
    title: t('clock.resetTitle', { server: common(`server.${id}`), hour: String(SERVER_TIME[id].resetHour).padStart(2, '0'), offset: serverOffsetLabel(id) }),
    label: <span className="site-server-option">{common(`server.${id}`)}<span className="site-server-zone">{serverOffsetLabel(id)}</span></span>,
  }));
  // The reader's own choice blinks the times back on, here and in the header (lib/ui/clockSync.ts).
  const choose = (next: typeof server) => {
    chooseSiteServer(next);
    replayClockSync();
  };
  return <>
    <p className="label-tag">{t('settings.server')}</p>
    <SegmentedControl label={t('settings.server')} className="site-server-options" options={options} value={server} onChange={choose} />
    <dl className="site-server-times">
      <dt>{t('settings.serverTime')}</dt><dd>{time && `${time.clock} ${serverOffsetLabel(server)}`}</dd>
      <dt>{t('settings.dailyReset')}</dt><dd>{time && `${hour} (${formatCountdown(time.reset - now)})`}</dd>
      <dt>{t('settings.localReset')}</dt><dd>{time && <time dateTime={new Date(time.reset).toISOString()}>{localReset(time.reset, lang)}</time>}</dd>
    </dl>
  </>;
}

/** The next reset in the reader's own time zone; the device applies daylight saving for that instant. */
function localReset(reset: number, lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(reset);
  } catch {
    return new Date(reset).toLocaleString();
  }
}
