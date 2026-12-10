import { supplyOpen, type RegionalSchedule } from '@/lib/time/regional';
import { nextSssEnd, type SssCycle } from './sssCycle';

import { DAY_MS, getNextWeeklyReset, toServerTime, type GameServer } from '@/lib/time/servers.mjs';
export { getNextDailyReset } from '@/lib/time/servers.mjs';

const WEEKDAY = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 } as const;

type ResourceSupplyKey = 'lmd' | 'exp' | 'buildingMaterials' | 'skillSummaries' | 'purchaseCertificates';

export interface Reminder {
  id: string;
  /** The reminder in English. */
  text: string;
  /** The same in pieces, for the ticker to say in the reader's language
   *  (components/home/strings.ts, `ticker.*`). */
  say?:
    | { kind: 'annihilation' | 'sss' | 'sssSeason'; remaining: Remaining }
    | { kind: 'chips'; classes: string[] }
    | { kind: 'resources'; resources: ResourceSupplyKey[] }
    | { kind: 'allResources' };
}
/** A time left in the one unit the ticker names it in. */
export type Remaining = { unit: 'days' | 'hours' | 'minutes'; count: number } | { unit: 'underMinute' };

/**
 * A gap in milliseconds as "7h 46m", rounded UP to the next whole minute.
 *
 * Up, not down, because the seconds are not shown. Truncating meant "0h 00m" sat on
 * screen for the whole final minute before anything happened, so the one number a
 * reader waits on was the one that lied. Rounding up, the last minute reads "0h 01m"
 * and "0h 00m" is the reset itself.
 *
 * This is a ceiling and not a flat +1: at exactly 7h 46m 00s left it still reads
 * 7h 46m, where adding a minute unconditionally would have said 7h 47m. Only a
 * part-minute gets rounded away.
 *
 * The widest this ever renders is "24h 00m" -- seven characters, the same as
 * "23h 59m" -- which shows for the first minute after a reset, when the gap to the
 * next one is a shade under a full day. .site-nav-clock-reset is sized for it.
 *
 * Floored at zero rather than allowed to run negative, in case a clock that is a
 * second or two fast crosses the target early.
 */
export function formatCountdown(ms: number): string {
  const totalMinutes = Math.ceil(Math.max(0, ms) / 60_000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function getAnnihilationNextEnd(now: Date, server: GameServer = 'en'): Date {
  return getNextWeeklyReset(now, server);
}

/** When the current SSS cycle ends. The cycle is the release's (data/sss-cycle.json), handed
 *  in by the caller: required, so nothing falls back on a date compiled into the bundle. */
export function getSSSNextEnd(now: Date, cycle: SssCycle): Date {
  return nextSssEnd(now, cycle);
}

const REMINDER_WINDOW_MS = 3 * DAY_MS;

/** "3 days" / "1 hour" / "45 minutes" -- unit steps down once the
 * remaining time drops below the previous unit's threshold, per spec:
 * days while >=24h, hours while under a day, minutes once under an hour. */
export function formatRemaining(ms: number): string {
  const left = remaining(ms);
  if (left.unit === 'underMinute') return 'under a minute';
  return `${left.count} ${left.unit.slice(0, -1)}${left.count === 1 ? '' : 's'}`;
}
export function remaining(ms: number): Remaining {
  if (ms >= DAY_MS) return { unit: 'days', count: Math.ceil(ms / DAY_MS) };
  if (ms >= 60 * 1000) {
    const hours = ms / (60 * 60 * 1000);
    return hours >= 1 ? { unit: 'hours', count: Math.ceil(hours) } : { unit: 'minutes', count: Math.max(1, Math.ceil(ms / (60 * 1000))) };
  }
  return { unit: 'underMinute' };
}

// --- Chip shop schedule -----------------------------------------------
// Each pair lists the game weekdays whose 04:00-to-04:00 window it is
// available in. Canonical class order below is used to keep the
// combined "available right now" message stable regardless of which
// pairs happen to be active.
const CHIP_SCHEDULE: { classes: [string, string]; days: number[] }[] = [
  { classes: ['Medic', 'Defender'], days: [WEEKDAY.MON, WEEKDAY.THU, WEEKDAY.FRI, WEEKDAY.SUN] },
  { classes: ['Caster', 'Sniper'], days: [WEEKDAY.MON, WEEKDAY.TUE, WEEKDAY.FRI, WEEKDAY.SAT] },
  { classes: ['Vanguard', 'Supporter'], days: [WEEKDAY.WED, WEEKDAY.THU, WEEKDAY.SAT, WEEKDAY.SUN] },
  { classes: ['Guard', 'Specialist'], days: [WEEKDAY.TUE, WEEKDAY.WED, WEEKDAY.SAT, WEEKDAY.SUN] },
];

const CANONICAL_CLASS_ORDER = [
  'Medic',
  'Defender',
  'Caster',
  'Sniper',
  'Vanguard',
  'Supporter',
  'Guard',
  'Specialist',
];

const RESOURCE_SCHEDULE: { id: string; key: ResourceSupplyKey; label: string; days: number[] }[] = [
  { id: 'weekly_9', key: 'lmd', label: 'LMD', days: [WEEKDAY.TUE, WEEKDAY.THU, WEEKDAY.SAT, WEEKDAY.SUN] },
  { id: 'weekly_7', key: 'exp', label: 'EXP', days: [WEEKDAY.SUN, WEEKDAY.MON, WEEKDAY.TUE, WEEKDAY.WED, WEEKDAY.THU, WEEKDAY.FRI, WEEKDAY.SAT] },
  { id: 'weekly_8', key: 'buildingMaterials', label: 'Building Materials', days: [WEEKDAY.MON, WEEKDAY.WED, WEEKDAY.FRI, WEEKDAY.SAT] },
  { id: 'weekly_6', key: 'skillSummaries', label: 'Skill Summaries', days: [WEEKDAY.TUE, WEEKDAY.WED, WEEKDAY.FRI, WEEKDAY.SUN] },
  { id: 'weekly_5', key: 'purchaseCertificates', label: 'Purchase Certificates', days: [WEEKDAY.MON, WEEKDAY.THU, WEEKDAY.SAT, WEEKDAY.SUN] },
];

/** The selected server's daily-reset weekday, independent of the host clock. */
export function getCurrentResetWindowWeekday(now: Date, server: GameServer = 'en'): number {
  return toServerTime(now, server).getUTCDay();
}

export function getCurrentlyAvailableChipClasses(now: Date, server: GameServer = 'en', schedule?: RegionalSchedule): string[] {
  if (schedule) return CHIP_SCHEDULE.flatMap((pair, index) => supplyOpen(`weekly_${index + 1}`, now.getTime(), schedule, server) ? pair.classes : []);
  const windowDay = getCurrentResetWindowWeekday(now, server);
  const active = new Set<string>();
  for (const pair of CHIP_SCHEDULE) {
    if (pair.days.includes(windowDay)) {
      pair.classes.forEach((c) => active.add(c));
    }
  }
  return CANONICAL_CLASS_ORDER.filter((c) => active.has(c));
}

export function getCurrentlyAvailableResources(
  now: Date,
  server: GameServer = 'en',
  schedule?: RegionalSchedule,
): { id: string; key: ResourceSupplyKey; label: string }[] {
  const windowDay = getCurrentResetWindowWeekday(now, server);
  const nowMs = now.getTime();
  return RESOURCE_SCHEDULE.filter((entry) => {
    const hasScheduleData = Boolean(schedule?.weekly?.[entry.id])
      || Boolean(schedule?.forceOpen?.some((w) => w.contentIds.includes(entry.id) && Date.parse(w.startAt) <= nowMs && nowMs < Date.parse(w.endAt)));
    return hasScheduleData ? supplyOpen(entry.id, nowMs, schedule, server) : entry.days.includes(windowDay);
  }).map(({ id, key, label }) => ({ id, key, label }));
}

/** What the ticker says at `now`, counting SSS down to the release's cycle. */
export function getActiveReminders(now: Date, sssCycle: SssCycle, server: GameServer = 'en', schedule?: RegionalSchedule): Reminder[] {
  const reminders: Reminder[] = [];

  const annihilationEnd = getAnnihilationNextEnd(now, server);
  const annihilationDiff = annihilationEnd.getTime() - now.getTime();
  if (annihilationDiff > 0 && annihilationDiff <= REMINDER_WINDOW_MS) {
    reminders.push({ id: 'annihilation', text: `Annihilation ends in ${formatRemaining(annihilationDiff)}`, say: { kind: 'annihilation', remaining: remaining(annihilationDiff) } });
  }

  const season = schedule?.sss?.find(season => season.start * 1000 <= now.getTime() && now.getTime() < season.end * 1000);
  const sssEnd = season ? season.end * 1000 : server === 'en' && !schedule ? getSSSNextEnd(now, sssCycle).getTime() : NaN;
  const sssDiff = sssEnd - now.getTime();
  if (sssDiff > 0 && sssDiff <= REMINDER_WINDOW_MS) {
    reminders.push({ id: 'sss', text: `${season ? 'SSS season' : 'SSS'} ends in ${formatRemaining(sssDiff)}`, say: { kind: season ? 'sssSeason' : 'sss', remaining: remaining(sssDiff) } });
  }

  const availableClasses = getCurrentlyAvailableChipClasses(now, server, schedule);
  const availableResources = getCurrentlyAvailableResources(now, server, schedule);
  if (availableClasses.length === CANONICAL_CLASS_ORDER.length && availableResources.length === RESOURCE_SCHEDULE.length) {
    reminders.push({ id: 'allResources', text: 'All Resource stages are open', say: { kind: 'allResources' } });
  } else {
    if (availableClasses.length > 0) {
      reminders.push({ id: 'chips', text: `Chips Available: ${availableClasses.join(', ')}`, say: { kind: 'chips', classes: availableClasses } });
    }
    if (availableResources.length > 0) {
      reminders.push({ id: 'resources', text: `Resources Available: ${availableResources.map((r) => r.label).join(', ')}`, say: { kind: 'resources', resources: availableResources.map((r) => r.key) } });
    }
  }

  return reminders;
}