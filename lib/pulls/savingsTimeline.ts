import { DAY_MS, serverCalendarTime, type GameServer } from '@/lib/time/servers.mjs';
import { planningDayEnd, planningDeadline } from './planningWindows';
import type { BudgetRow } from './plan';
import { pullTiming } from './format';
import type { UpcomingBanner } from './pulls';

interface SavingsInput {
  now: Date;
  target: Date;
  start: number;
  end: number;
  server: GameServer;
  rows: readonly BudgetRow[];
  pollBanners?: readonly UpcomingBanner[];
  totalAt: (date: Date) => { pulls: { pulls: number }; free: number };
}

/** The projection and banner ledger both count ordinary savings. Restricted
 * tickets fund draws directly, so only the ledger's paid amount reduces savings.
 * Multiple banners closing at one instant make one vertical step. */
export function savingsTimeline({ now, target, start, end, rows, pollBanners = [], server, totalAt }: SavingsInput) {
  if (+target < +now) return [];
  const calendarDay = (date: Date) => serverCalendarTime(date, server).toISOString().slice(0, 10);
  const first = Date.parse(calendarDay(now));
  const days = (Date.parse(calendarDay(target)) - first) / DAY_MS;
  const times = new Set([+now, +target]);
  // Limit discretionary samples, never skip a spending instant or the horizon.
  const steps = Math.min(days, 36);
  for (let i = 1; i < steps; i++) {
    const date = new Date(first + Math.round(days * i / steps) * DAY_MS).toISOString().slice(0, 10);
    const time = planningDayEnd(date, server) - 1;
    if (time > +now && time < +target) times.add(time);
  }
  const closing = new Map<number, BudgetRow[]>();
  for (const row of rows) {
    if (row.expired || !row.goal.pulls) continue;
    const { goal, banner } = row;
    const time = +planningDeadline(banner ?? { end: goal.spendOn, endAt: goal.bannerEndAt, server }, goal.spendOn);
    if (!(time >= +now && time <= +target)) continue;
    times.add(time);
    closing.set(time, [...(closing.get(time) ?? []), row]);
  }

  // A skipped banner still has a decision point at its regional close. Match
  // the resolved budget row so saved aliases and fully free pulls count too.
  const markers = new Map<number, { name: string; pulls: number; featured: string[]; timing: ReturnType<typeof pullTiming> }[]>();
  for (const banner of pollBanners) {
    const goal = rows.find(row => !row.expired && row.banner?.name === banner.name)?.goal;
    const time = +planningDeadline(banner, goal?.pulls ? goal.spendOn : banner.end);
    if (!(time >= +now && time <= +target)) continue;
    times.add(time);
    const featured = banner.globalLineupPending ? [] : [...new Set(banner.sixStars)];
    const marker = { name: banner.name, featured, pulls: goal?.pulls ?? 0, timing: pullTiming(banner) };
    markers.set(time, [...(markers.get(time) ?? []), marker]);
  }

  let planned = 0, spent = 0, free = 0, tickets = 0;
  return [...times].sort((a, b) => a - b).map(time => {
    const date = new Date(time);
    const due = closing.get(time) ?? [];
    const snapshot = time === +target || (time === +now && !due.length) ? null : totalAt(date);
    const gross = snapshot ? snapshot.pulls.pulls - snapshot.free : time === +target ? end : start;
    const before = gross - spent;
    for (const row of due) {
      planned += row.goal.pulls;
      spent += row.paid;
      const usedFree = Math.min(row.free, row.goal.pulls);
      free += usedFree;
      tickets += row.goal.pulls - row.paid - usedFree;
    }
    const remaining = gross - spent;
    return {
      time, day: calendarDay(date), gross, before, remaining, planned, spent, free, tickets,
      drop: before - remaining,
      markers: markers.get(time) ?? [],
      banners: due.map(row => row.goal.banner),
    };
  });
}
