import { useEffect, useState } from 'react';
import { formatCountdown } from '@/lib/schedule/opsSchedules';
import { applySiteServerAttribute, cycleSiteServer, nextServer, useSiteServer } from '@/lib/time/siteServer';
import { serverClockAt, serverOffsetLabel, SERVER_TIME } from '@/lib/time/servers.mjs';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { replayClockSync } from '@/lib/ui/clockSync';
import { COMMON_TEXT } from '@/components/ui/strings';
import { CHROME_TEXT } from './strings';

/**
 * The server's wall clock and the time left until the daily reset.
 *
 * Both follow the site's server (lib/time/siteServer.ts) through lib/time/servers.mjs. The
 * reset's label is the switch: clicking it steps the whole site to the next server, and
 * the strip blinks back on (lib/ui/clockSync.ts) to say its times are the new server's.
 * Regional resets use fixed offsets rather than the reader's device timezone.
 *
 * Nothing renders a real time on the server. A clock is by definition different on
 * every render, so prerendering one guarantees a hydration mismatch; the placeholders
 * below are what both the server and the first client render produce, and they are
 * the same width as a real value so the bar is settled before the first tick lands.
 * That matters more than it looks: the nav's spacer is sized from a ResizeObserver,
 * so a bar that changed size a second after load would move the whole document.
 */

/**
 * Which of the two places this is being drawn in. Required, not an optional flag with
 * a default: the two differ because of a measured width budget, not a preference, and
 * a default would hand a future third caller one of them by accident.
 *
 * 'bar' is the desktop nav, where the strip has to fit in about 135px -- the space
 * left over once the brand, the six nav entries at their natural 625px and the theme
 * toggle have taken theirs out of the bar's 1040px. That budget is what makes this two
 * rows rather than the one row the design was drawn as. Overrunning it does not
 * overflow the bar and shows no scrollbar -- it silently squeezes .site-nav-links,
 * whose entries clip their own text at 200px each, so the cost lands on the nav labels
 * where nothing points at it.
 *
 * 'drawer' is the mobile drawer's header, a column that takes the strip on one line.
 *
 * 'mobile' is the phone's own bar, at the end of the row the brand starts. Two rows
 * like the desktop bar and for the same reason, but on a tighter budget still: the
 * brand, the theme toggle and a 44px menu button leave about 105px of a 375px phone,
 * and a 320px one has none. So the labels go to SVR and RST -- three characters each,
 * about 16px of column against "Server Time"'s 71, which is what makes the whole strip
 * fit the narrowest phone rather than the second narrowest. They are abbreviations a
 * reader meets once; what they label is a clock and a countdown, and the shape of the
 * two values says which is which before the labels do.
 */
export type ServerClockVariant = 'bar' | 'drawer' | 'mobile';



const CLOCK_PLACEHOLDER = '--:--';
const RESET_PLACEHOLDER = '--h --m';

interface Display {
  clock: string;
  reset: string;
}

export default function ServerClock({ variant }: { variant: ServerClockVariant }) {
  const server = useSiteServer();
  const t = useSiteText(CHROME_TEXT);
  const common = useSiteText(COMMON_TEXT);
  // The nav is on every page, so it is what keeps the boot script's attribute current.
  useEffect(() => applySiteServerAttribute(server), [server]);
  const [display, setDisplay] = useState<Display | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = Date.now();
      const d = new Date(t);
      /* Both values are recomputed from the current instant, never decremented from the
         last ones: a decremented countdown accumulates drift, and it is wrong by however
         long the tab spent asleep in a background window. */
      const regional = serverClockAt(d, server);
      const next: Display = {
        clock: regional.clock,
        reset: formatCountdown(regional.reset - t),
      };
      /* Returning the previous object unchanged makes React skip the render. Neither
         field shows seconds, so both change once a minute, and this component sits in
         the nav on every page -- without the comparison it would re-render 59 times a
         minute, site-wide, to draw exactly the same two strings. The timer still runs
         every second so the change lands within a second of the minute turning over. */
      setDisplay((prev) => (prev && prev.clock === next.clock && prev.reset === next.reset ? prev : next));
      /* Re-aimed at the next whole second instead of a flat 1000ms interval, which
         drifts a few milliseconds a tick and eventually skips one. */
      timer = setTimeout(tick, 1000 - (t % 1000));
    };
    tick();
    return () => clearTimeout(timer);
  }, [server]);

  const clock = display ? display.clock : CLOCK_PLACEHOLDER;
  const reset = display ? display.reset : RESET_PLACEHOLDER;

  return (
    /* Deliberately not an aria-live region. It changes every second, and a live region
       would make a screen reader read the bar out once a second. It is plain text,
       announced when the reader moves through it, and the title says which reset the
       countdown is counting to. */
    <div
      className={`site-nav-clock site-nav-clock-${variant}`}
      title={t('clock.resetTitle', { server: server.toUpperCase(), hour: String(SERVER_TIME[server].resetHour).padStart(2, '0'), offset: serverOffsetLabel(server) })}
    >
      <span className="site-nav-clock-label">{variant === 'mobile' ? t('clock.labelShort') : t('clock.label')}</span>
      <span className="site-nav-clock-time">{clock}</span>
      <span className="site-nav-clock-sep" aria-hidden="true" />
      {/* The button is the label alone, so the strip keeps its measured width; the three server
          codes are all two letters. */}
      <button
        type="button"
        className="btn-bare site-nav-clock-label site-nav-clock-server"
        onClick={() => { cycleSiteServer(); replayClockSync(); }}
        aria-label={t('clock.switch', { server: common(`server.${server}`), next: common(`server.${nextServer(server)}`) })}
        title={t('clock.switchTitle', { server: common(`server.${server}`), next: common(`server.${nextServer(server)}`) })}
      >
        {t(variant === 'mobile' ? 'clock.resetShort' : 'clock.reset', { server: server.toUpperCase() })}
      </button>
      <span className="site-nav-clock-reset">{reset}</span>
    </div>
  );
}
