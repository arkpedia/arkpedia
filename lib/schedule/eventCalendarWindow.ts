import { eventReleaseTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';
import { parseGameWindow, type GameWindowTimes } from './gameWindow';

type EventDates = GameWindowTimes & { dateRange: string | null; note?: string | null; status?: string; releaseTiming?: ReleaseTiming };

const day = (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '/');

/** The Global window shared by Schedule, event pages and projected outfit shops. A CN-only
 * event is projected gapDays after its CN window: pass PREDICTED_GAP_DAYS
 * (./predictedGap), measured from the event records (lib/schedule/localizationGap). */
export function eventCalendarWindow(global: EventDates | null | undefined, cn: EventDates | null | undefined, gapDays: number) {
  if (global?.dateRange) {
    const window = parseGameWindow(global.dateRange, global);
    return window && { ...window, dateRange: global.dateRange, releaseTiming: eventReleaseTiming(global, !!cn?.dateRange) };
  }
  const window = parseGameWindow(cn?.dateRange);
  if (!window) return null;
  const offset = gapDays * 86_400_000;
  const start = new Date(+window.start + offset);
  const end = new Date(+window.end + offset);
  return { start, end, dateRange: `${day(start)}–${day(end)}`, releaseTiming: 'cn-estimate' as const };
}
