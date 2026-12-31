import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useEffect, useRef, useState } from 'react';
import { getActiveReminders, Reminder } from '@/lib/schedule/opsSchedules';
import type { SssCycle } from '@/lib/schedule/sssCycle';
import { currentMaintenance, maintenanceLine, type RegionalMaintenance } from '@/lib/home/maintenance';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from '@/components/home/strings';
import { COMMON_TEXT } from '@/components/ui/strings';

// useLayoutEffect on the server is a no-op React warns about on every SSR'd page,
// and this component rides _app so that was every page. On the server the swap is
// meaningless (neither runs), in the browser it IS useLayoutEffect -- the pre-paint
// measurement the marquee needs is untouched.

const FIRST_SHOW_DELAY_MS = 15000; // 15s after first entry
const REPEAT_INTERVAL_MS = 120000; // comes back every 2 minutes
const SEPARATOR = '\u00A0\u00A0\u00A0//\u00A0\u00A0\u00A0'; // "   //   " with non-breaking spaces
const PIXELS_PER_SECOND = 90; // scroll speed, tuned for the mono ticker font at 12px
const MIN_DURATION_S = 4;
/* The amber band sweeps in from the right before the text starts, and away to the left
   once the last word has gone (styles/core/motion.css, both 0.7s). */
const TICKER_ENTER_MS = 700;
const TICKER_EXIT_MS = 700;

/** `sssCycle` is the release's SSS cycle (data/sss-cycle.json), which the home page's props
 *  carry (lib/content/tables.mjs). Required: it used to be a date typed into opsSchedules.ts.
 *  `maintenance` is each server's announced maintenance (lib/home/maintenance.ts); the site's
 *  server's leads
 *  the reminders while it is still to come or under way. */
export default function AnnouncementTicker({ sssCycle, maintenance }: { sssCycle: SssCycle; maintenance: RegionalMaintenance }) {
  const { server, schedule } = useRegionalTime();
  const reduced = useReducedMotion();
  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;
  /* Read by the timer below, which is set up once; the ref keeps it on the latest props. */
  const sssCycleRef = useRef(sssCycle);
  sssCycleRef.current = sssCycle;
  const maintenanceRef = useRef(maintenance);
  maintenanceRef.current = maintenance;
  /* The reader's language, read by the same timer: a pass is said in the language of the moment
     it starts. */
  const t = useSiteText(HOME_TEXT), common = useSiteText(COMMON_TEXT);
  const sayRef = useRef({ t, common });
  sayRef.current = { t, common };
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [text, setText] = useState('');
  const [duration, setDuration] = useState(MIN_DURATION_S);
  // Pixel start/end positions for the marquee -- start is the
  // container's width (so the text's left edge begins exactly at the
  // container's right edge, fully off-screen), end is minus the
  // track's own width (so the text's right edge ends exactly at the
  // container's left edge, fully off-screen the other way). Using real
  // measured pixels instead of percentage transforms, since percentage
  // translateX is relative to the element's OWN box, not the
  // container -- which was why the old version never actually entered
  // from off-screen and didn't exit cleanly either.
  const [startPx, setStartPx] = useState(0);
  const [endPx, setEndPx] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Every 2 minutes (first fire at 15s), check what's currently active
  // and, if anything is, start a fresh pass. If nothing's active this
  // cycle, the bar just stays hidden until the next one.
  useEffect(() => {
    function runCycle() {
      const now = new Date();
      const { t: say, common: shared } = sayRef.current;
      const spoken = (reminder: Reminder) => {
        const piece = reminder.say;
        if (!piece) return reminder.text;
        if (piece.kind === 'allResources') return say('ticker.allResources');
        if (piece.kind === 'chips') return say('ticker.chips', { classes: piece.classes.join(', ') });
        if (piece.kind === 'resources') {
          return say('ticker.resources', { resources: piece.resources.map((key) => say(`ticker.resource.${key}`)).join(', ') });
        }
        const left = piece.remaining;
        const time = left.unit === 'underMinute' ? say('ticker.underMinute') : say(`ticker.${left.unit}`, { count: left.count });
        return say(`ticker.${piece.kind}`, { time });
      };
      const reminders: Reminder[] = [
        ...currentMaintenance(maintenanceRef.current[server] ?? [], now.getTime()).map(window => {
          const line = maintenanceLine(window, now.getTime(), server);
          return { id: `maintenance-${window.startAt}`, text: say(line.underway ? 'maintenance.underway' : 'maintenance.planned', { start: line.start, end: line.end, zone: line.zone, server: shared(`server.${server}`) }) };
        }),
        ...getActiveReminders(now, sssCycleRef.current, server, scheduleRef.current).map(reminder => ({ ...reminder, text: spoken(reminder) })),
      ];
      if (reminders.length === 0) {
        setVisible(false);
        return;
      }
      setText(reminders.map((r) => r.text).join(SEPARATOR));
      setLeaving(false);
      setVisible(true);
    }

    setVisible(false);
    const firstTimer = setTimeout(runCycle, FIRST_SHOW_DELAY_MS);
    const interval = setInterval(runCycle, REPEAT_INTERVAL_MS);
    return () => {
      clearTimeout(firstTimer);
      clearInterval(interval);
    };
  }, [server]);

  // Measures the container and text BEFORE the browser paints (see the
  // AnnouncementTicker on-mount-resume patch notes for why
  // useLayoutEffect, not useEffect, matters here too -- same
  // mid-animation-jump issue applies to duration changes between
  // cycles), then locks in the exact pixel travel distance and timing.
  useClientLayoutEffect(() => {
    if (!visible || !trackRef.current) return;
    // Switching motion mode changes a wrapped message into a single line or
    // vice versa. Restart the pass with its new width, even during the exit.
    setLeaving(false);
    const track = trackRef.current;
    const container = track.parentElement;
    const containerWidth = container ? container.clientWidth : 0;
    const trackWidth = track.scrollWidth;

    setStartPx(containerWidth);
    setEndPx(-trackWidth);

    const travelDistance = containerWidth + trackWidth;
    const computedDuration = Math.max(MIN_DURATION_S, travelDistance / PIXELS_PER_SECOND);
    setDuration(computedDuration);

    // The band sweeps in, the text runs through, then the band sweeps out and the bar goes.
    if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    hideTimeoutRef.current = setTimeout(() => {
      setLeaving(true);
      hideTimeoutRef.current = setTimeout(() => { setVisible(false); setLeaving(false); }, TICKER_EXIT_MS);
    }, TICKER_ENTER_MS + computedDuration * 1000);

    return () => {
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    };
  }, [visible, text, reduced]);

  return (
    <div className={`ticker-bar${visible ? ' visible' : ''}${leaving ? ' leaving' : ''}`} aria-live="polite">
      {visible && (
        <div
          className="ticker-track"
          ref={trackRef}
          style={{
            ['--ticker-duration' as string]: `${duration}s`,
            ['--ticker-start' as string]: `${startPx}px`,
            ['--ticker-end' as string]: `${endPx}px`,
            ['--ticker-delay' as string]: `${TICKER_ENTER_MS / 1000}s`,
          }}
        >
          <span className="ticker-text">{text}</span>
        </div>
      )}
    </div>
  );
}