import type { RegionalSchedule } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import { isReleaseEstimate, sourcedTiming, type ReleaseTiming } from '@/lib/time/releaseTiming';

// Client-safe: the Farming page renders its countdowns with these, so this module must
// not import game data (the builder that reads it is in materialCountdown.ts).

/** How long until a window opens, or until it closes while open: whole hours under a day,
 *  else whole days. The page words it (FARMING_TEXT `countdown.*`). */
export interface CountdownSpan { unit: 'hour' | 'day'; count: number }

export interface MaterialCountdown {
  status: 'now' | 'countdown';
  /** Until the window opens ('countdown') or closes ('now'). */
  span?: CountdownSpan;
  /** Releases exported before `span` wrote the English itself: "In X days", "X days left". */
  text?: string;
  event?: string; // owning schedule event, retained for links
  stageCode?: string; // the stage this material actually comes from, e.g. "AD-7"
}

/** A Global event window as epoch ms, end exclusive (parseGameWindow). */
export interface CountdownWindow { start: number; end: number; event?: string }

/**
 * What the Farming page needs to work out its countdowns, and nothing decided yet.
 * The content export writes this once; "NOW" or "34 days" depends on the moment of
 * reading, so resolveMaterialCountdowns/resolveEventStoreCountdown run at render.
 * The export used to write the text itself, which then read "34 days" for as long
 * as no new release landed.
 */
export interface FarmingWindows {
  /** Repeatable drops, including lower tiers, separate from the compact guide's picks. */
  stageEvents?: FarmingEvent[];
  /** Per material, the guide's Tier 3 recommendations. */
  materials: Record<string, (CountdownWindow & { stageCode: string })[]>;
  /** Every Side Story, Story Collection, Intermezzo or Rerun window. */
  eventStore: CountdownWindow[];
}

export interface FarmingEvent {
  event: string;
  start: number;
  end: number;
  releaseTiming: ReleaseTiming;
  estimated: boolean;
  stages: { material: string; stageCode: string }[];
}

/** The event page and guide follow the selected server's own window, or visibly
 * fall back to the same Global schedule. Never extend battles to the shop deadline. */
export function regionalFarmingEvent(event: FarmingEvent, schedule: RegionalSchedule | undefined, server: GameServer): FarmingEvent {
  const own = schedule?.events?.[event.event];
  if (own && !(server === 'en' && event.releaseTiming === 'confirmed' && sourcedTiming(own) === 'datamined')) {
    return { ...event, start: Date.parse(own.startAt), end: Date.parse(own.endAt), releaseTiming: sourcedTiming(own), estimated: false };
  }
  return server !== 'en' && !isReleaseEstimate(event.releaseTiming)
    ? { ...event, releaseTiming: 'global-fallback', estimated: true } : event;
}

export function regionalFarmingWindows(windows: FarmingWindows, schedule: RegionalSchedule | undefined, server: GameServer): FarmingWindows {
  const stageEvents = windows.stageEvents?.map(event => regionalFarmingEvent(event, schedule, server));
  if (server === 'en') return { ...windows, stageEvents };
  const project = <T extends CountdownWindow>(rows: T[], shop: boolean) => rows.map(row => {
    const own = row.event && schedule?.events?.[row.event];
    return own ? { ...row, start: Date.parse(own.startAt), end: Date.parse(shop ? own.shopEndAt ?? own.endAt : own.endAt) } : row;
  });
  return {
    stageEvents,
    materials: Object.fromEntries(Object.entries(windows.materials).map(([material, rows]) => [material, project(rows, false)])),
    eventStore: project(windows.eventStore, true),
  };
}

/** All open and future events, ordered after regional projection. */
export function upcomingFarmingEvents(windows: FarmingWindows, now: number): FarmingEvent[] {
  return (windows.stageEvents ?? []).filter(row => row.end > now)
    .sort((a, b) => a.start - b.start || a.event.localeCompare(b.event, 'en'));
}

export function eventHasStore(name: string, hasShopWindow: boolean): boolean {
  return hasShopWindow || /\[(Side Story|Story Collection|Intermezzo|Rerun)/i.test(name);
}

export function countdownSpan(target: number, now: number): CountdownSpan {
  const diffHours = (target - now) / (1000 * 60 * 60);
  if (diffHours < 24) return { unit: 'hour', count: Math.max(1, Math.ceil(diffHours)) };
  return { unit: 'day', count: Math.ceil(diffHours / 24) };
}

/** The most recently opened active event wins, even while an older shop remains
 * open. Otherwise count down to the nearest upcoming event. */
function resolve<W extends CountdownWindow>(windows: readonly W[], now: number): { window: W; status: 'now' | 'countdown' } | null {
  let active: W | null = null;
  let best: W | null = null;
  for (const window of windows) {
    if (window.start <= now && now < window.end) {
      if (!active || window.start > active.start) active = window;
    } else if (now < window.start && (!best || window.start < best.start)) best = window;
  }
  return active ? { window: active, status: 'now' } : best ? { window: best, status: 'countdown' } : null;
}

export function resolveEventStoreCountdown(windows: FarmingWindows, now: number): MaterialCountdown | null {
  const found = resolve(windows.eventStore, now);
  if (!found) return null;
  const event = found.window.event ? { event: found.window.event } : {};
  return { status: found.status, span: countdownSpan(found.status === 'now' ? found.window.end : found.window.start, now), ...event };
}

/** Only the current farming event, or the nearest upcoming farming event.
 * Later events must not advertise a separate countdown for every material. */
export function resolveMaterialCountdowns(windows: FarmingWindows, now: number): Record<string, MaterialCountdown> {
  const result: Record<string, MaterialCountdown> = {};
  const selected = resolve(Object.values(windows.materials).flat(), now);
  if (!selected) return result;
  for (const [material, list] of Object.entries(windows.materials)) {
    const found = resolve(list.filter(window => window.event === selected.window.event
      && window.start === selected.window.start && window.end === selected.window.end), now);
    if (!found) continue;
    const { stageCode, start } = found.window;
    const event = found.window.event ? { event: found.window.event } : {};
    result[material] = { status: found.status, span: countdownSpan(found.status === 'now' ? found.window.end : start, now), stageCode, ...event };
  }
  return result;
}
