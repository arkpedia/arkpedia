import { DAY_MS, getNextDailyReset, parseInstant, serverCalendarTime, type GameServer } from '@/lib/time/servers.mjs';
import { parsePackChoices, paidBannerPulls, type PackChoices } from './paidPacks';
import { planningWindowEnd, planningDeadline } from './planningWindows';
import { type IncomeSettings } from './incomeSettings';
import type { WishingWallMode } from './wishingWall';
import { bannerFreePulls, type UpcomingBanner } from './pulls';

export const PULL_PLAN_KEY = 'arkpedia.pull-plan.v1';
/** Large enough for a plan saved by an older build, which carried every tick in it. */
export const MAX_PLAN_FILE_SIZE = 4_000_000;
export const MAX_GOALS = 40;
/** The most ticks (doneKeys, doneEvents) the past-progress store, or a plan file from before
 *  the ticks moved there, holds. An account import claims thousands of sign-in and mission
 *  rewards, and the game adds events every month, so this is a guard against garbage, not a
 *  budget: the store refused (and silently emptied) a real account's ticks at 5,000, and the
 *  plan that mirrored them refused its own save at 2,000 (2026-10-27). */
export const MAX_PROGRESS_ITEMS = 100_000;
export interface BannerGoal { banner: string; pulls: number; spendOn: string; bannerEndAt?: string; ticketUsed?: boolean; targets?: { name: string; copies: number }[]; includeSpark?: boolean; rateUpRoster?: string[] }
/** A saved Add banner goal carries both the close and its server calendar date.
 * For a live forecast follow those closes only. Keep manual dates, unresolved
 * goals and the saved keys used for editing intact across server switches. */
export function goalsAtBannerEnd(goals: readonly BannerGoal[], banners: readonly UpcomingBanner[], mode: 'all' | 'saved-closes' = 'all'): BannerGoal[] {
  const current = new Map(banners.flatMap(banner => [banner.name, ...(banner.aliases ?? [])].map(name => [name, banner] as const)));
  return goals.map(goal => {
    const banner = current.get(goal.banner);
    if (mode === 'saved-closes') {
      const close = parseInstant(goal.bannerEndAt);
      // Old plans did not save their region. JP and KR share a calendar.
      if (!banner?.endAt || !close || !(['en', 'jp'] as const).some(server =>
        serverCalendarTime(close, server).toISOString().slice(0, 10) === goal.spendOn)) return goal;
      return { ...goal, spendOn: banner.end, bannerEndAt: banner.endAt };
    }
    const { bannerEndAt, ...manual } = goal;
    const deadline = banner?.endAt ?? (!banner || banner.end === goal.spendOn ? bannerEndAt : undefined);
    return { ...manual, banner: banner?.name ?? goal.banner, spendOn: banner?.end ?? goal.spendOn, ...(deadline ? { bannerEndAt: deadline } : {}) };
  });
}

export interface SavedPullPlan {
  version: 1;
  orundum: string; originite: string; permits: string; reservedOP: string;
  until: string; manualEventDate: string; bannerName: string;
  monthlyCardUntil?: string;
  /** Existing Global sign-ins only. Planned purchases live in paidPacks. */
  includeActiveCard?: boolean;
  collectedEventPermits?: Record<string, number>;
  eventPermitOwner?: string;
  selectedOrundumExtras?: string[];
  paidPacks?: PackChoices;
  monthlyCard: boolean; includeBacklog: boolean; annihilationDone: boolean;
  /** Whether the Skin wishlist's OP is held back from the pulls; absent (older plans) means yes. */
  includeSkins?: boolean;
  /** The Past events ticks, which live in their own store now (lib/pulls/pastProgress.ts): empty
   *  in a plan this build saves, filled in one an older build saved or exported. */
  doneEvents: string[]; doneKeys: string[]; clearedReruns: string[];
  future: Record<string, number>;
  goals: BannerGoal[];
  skinIds?: string[];
  wishingWallMode?: WishingWallMode;
  yellowCerts?: string;
  greenCerts?: string;
  followBanners?: boolean;
  certificateSpending?: Record<string, number>;
  incomeSettings?: IncomeSettings;
  /** The account import (its importedAt) the resources were last filled from: a newer import
   *  fills them again, and until then the reader's own edits stand. */
  walletFrom?: string;
  /** The account import the Past events ticks were last set from, the same way: a newer
   *  import ticks them again, and until then they are the reader's. */
  ticksFrom?: string;
}
export function validPlanDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function planNumber(value: string): number {
  return /^\d{1,8}$/.test(value) ? Math.min(10_000_000, Number(value)) : 0;
}
/** Parse only the fields this planner owns. Never merge imported objects into state. */
export function parsePullPlan(raw: string): SavedPullPlan {
  if (raw.length > MAX_PLAN_FILE_SIZE) throw new Error('This file is too large for a pull plan.');
  let p: unknown;
  try { p = JSON.parse(raw); } catch { throw new Error('This is not a valid JSON pull plan.'); }
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Choose an Arkpedia pull plan file.');
  const data = p as Record<string, unknown>;
  if (data.version !== 1) throw new Error('This pull plan version is not supported.');
  const text = (key: string, max = 200): string => {
    const value = data[key];
    if (typeof value !== 'string' || value.length > max) throw new Error(`Invalid ${key} in this plan.`);
    return value;
  };
  const amount = (key: string) => {
    const value = text(key, 8);
    if (value !== '' && (!/^\d+$/.test(value) || Number(value) > 10_000_000)) throw new Error(`Invalid ${key} amount.`);
    return value;
  };
  const date = (key: string) => {
    const value = text(key, 10);
    if (value && !validPlanDate(value)) throw new Error(`Invalid ${key} date.`);
    return value;
  };
  const flag = (key: string) => {
    if (typeof data[key] !== 'boolean') throw new Error(`Invalid ${key} setting.`);
    return data[key] as boolean;
  };
  const list = (key: string, max = 2000): string[] => {
    const value = data[key];
    if (!Array.isArray(value) || value.length > max || value.some(v => typeof v !== 'string' || v.length > 200)) throw new Error(`Invalid ${key} list.`);
    return [...new Set(value)];
  };
  if (!data.future || typeof data.future !== 'object' || Array.isArray(data.future)) throw new Error('Invalid future events.');
  const future: Record<string, number> = {};
  for (const [key, count] of Object.entries(data.future)) {
    if (!['sidestory', 'ministory', 'special', 'branchline'].includes(key) || !Number.isInteger(count) || (count as number) < 0 || (count as number) > 100) throw new Error('Invalid future event count.');
    future[key] = count as number;
  }
  if (!Array.isArray(data.goals) || data.goals.length > MAX_GOALS) throw new Error('A plan supports up to 40 banners.');
  const goals = data.goals.map((goal: unknown): BannerGoal => {
    if (!goal || typeof goal !== 'object') throw new Error('Invalid banner goal.');
    const g = goal as Record<string, unknown>;
    if (typeof g.banner !== 'string' || !g.banner || g.banner.length > 200 || !validPlanDate(g.spendOn) || !Number.isInteger(g.pulls) || (g.pulls as number) < 0 || (g.pulls as number) > 100_000) throw new Error('Invalid banner goal.');
    if (g.bannerEndAt !== undefined && (typeof g.bannerEndAt !== 'string' || !parseInstant(g.bannerEndAt))) throw new Error('Invalid banner deadline.');
    if (g.ticketUsed !== undefined && typeof g.ticketUsed !== 'boolean') throw new Error('Invalid banner ticket setting.');
    if (g.includeSpark !== undefined && typeof g.includeSpark !== 'boolean') throw new Error('Invalid spark setting.');
    let targets: BannerGoal['targets'];
    if (g.targets !== undefined) {
      if (!Array.isArray(g.targets) || g.targets.length > 20) throw new Error('Invalid operator goals.');
      targets = g.targets.map((target: unknown) => {
        if (!target || typeof target !== 'object') throw new Error('Invalid operator goal.');
        const t = target as Record<string, unknown>;
        if (typeof t.name !== 'string' || !t.name || t.name.length > 200 || !Number.isInteger(t.copies) || (t.copies as number) < 1 || (t.copies as number) > 6) throw new Error('Invalid operator goal.');
        return { name: t.name, copies: t.copies as number };
      });
      if (new Set(targets.map(t => t.name)).size !== targets.length) throw new Error('Duplicate operator goals.');
    }
    if (g.rateUpRoster !== undefined && (!Array.isArray(g.rateUpRoster) || g.rateUpRoster.length > 6 || g.rateUpRoster.some(n => typeof n !== 'string' || !n || n.length > 200) || new Set(g.rateUpRoster).size !== g.rateUpRoster.length)) throw new Error('Invalid rate-up roster.');
    return { ...(g.bannerEndAt === undefined ? {} : { bannerEndAt: g.bannerEndAt as string }), ...(targets ? { targets } : {}), ...(g.includeSpark === undefined ? {} : { includeSpark: g.includeSpark }), ...(g.rateUpRoster === undefined ? {} : { rateUpRoster: g.rateUpRoster as string[] }), banner: g.banner, spendOn: g.spendOn, pulls: g.pulls as number, ticketUsed: g.ticketUsed === true };
  });
  if (new Set(goals.map(g => g.banner)).size !== goals.length) throw new Error('A banner is listed more than once.');
  if (data.wishingWallMode !== undefined && !['minimum', 'average', 'lucky'].includes(data.wishingWallMode as string)) throw new Error('Invalid Wishing Wall setting.');
  let incomeSettings: IncomeSettings | undefined;
  if (data.incomeSettings !== undefined) {
    const value = data.incomeSettings as Record<string, unknown>;
    if (!value || typeof value !== 'object' || ['daily', 'weekly', 'annihilation', 'certificates'].some(key => typeof value[key] !== 'boolean')) throw new Error('Invalid income settings.');
    if (value.greenCertificates !== undefined && typeof value.greenCertificates !== 'boolean') throw new Error('Invalid green certificate setting.');
    if (value.originite !== undefined && typeof value.originite !== 'boolean') throw new Error('Invalid Originite Prime setting.');
    const recruitment = value.recruitmentPer30Days;
    if (recruitment !== undefined && (typeof recruitment !== 'number' || !Number.isInteger(recruitment) || recruitment < 0 || recruitment > 999)) throw new Error('Invalid recruitment cert estimate.');
    let recruitmentDaily: IncomeSettings['recruitmentDaily'];
    if (value.recruitmentDaily !== undefined) {
      const daily = value.recruitmentDaily as Record<string, unknown>;
      const validRate = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100_000;
      if (!daily || !validRate(daily.min) || (daily.max !== undefined && (!validRate(daily.max) || daily.max < daily.min))) throw new Error('Invalid daily recruitment rate.');
      recruitmentDaily = { min: daily.min, ...(typeof daily.max === 'number' ? { max: daily.max } : {}) };
    }
    if (value.yellowCertMode !== undefined && value.yellowCertMode !== 'auto' && value.yellowCertMode !== 'manual') throw new Error('Invalid yellow certificate mode.');
    if (value.yellowBoughtThisMonth !== undefined && typeof value.yellowBoughtThisMonth !== 'boolean') throw new Error('Invalid yellow certificate setting.');
    if (value.greenBoughtThisMonth !== undefined && typeof value.greenBoughtThisMonth !== 'boolean') throw new Error('Invalid green certificate setting.');
    if (value.greenTier1Pulls !== undefined && (!Number.isInteger(value.greenTier1Pulls) || (value.greenTier1Pulls as number) < 0 || (value.greenTier1Pulls as number) > 3)) throw new Error('Invalid green certificate tier 1 pulls.');
    if (value.greenTier2 !== undefined && typeof value.greenTier2 !== 'boolean') throw new Error('Invalid green certificate tier 2 setting.');
    if (value.greenTier3Pulls !== undefined && (!Number.isInteger(value.greenTier3Pulls) || (value.greenTier3Pulls as number) < 0 || (value.greenTier3Pulls as number) > 999)) throw new Error('Invalid green certificate tier 3 pulls.');
    incomeSettings = {
      ...(recruitmentDaily ? { recruitmentDaily } : {}),
      ...(typeof recruitment === 'number' ? { recruitmentPer30Days: recruitment } : {}),
      ...(value.greenCertificates === undefined ? {} : { greenCertificates: value.greenCertificates as boolean }),
      ...(value.originite === undefined ? {} : { originite: value.originite as boolean }),
      ...(value.yellowCertMode === undefined ? {} : { yellowCertMode: value.yellowCertMode as IncomeSettings['yellowCertMode'] }),
      ...(value.yellowBoughtThisMonth === undefined ? {} : { yellowBoughtThisMonth: value.yellowBoughtThisMonth as boolean }),
      ...(value.greenBoughtThisMonth === undefined ? {} : { greenBoughtThisMonth: value.greenBoughtThisMonth as boolean }),
      ...(value.greenTier1Pulls === undefined ? {} : { greenTier1Pulls: value.greenTier1Pulls as IncomeSettings['greenTier1Pulls'] }),
      ...(value.greenTier2 === undefined ? {} : { greenTier2: value.greenTier2 as boolean }),
      ...(value.greenTier3Pulls === undefined ? {} : { greenTier3Pulls: value.greenTier3Pulls as number }),
      daily: value.daily as boolean,
      weekly: value.weekly as boolean,
      annihilation: value.annihilation as boolean,
      certificates: value.certificates as boolean,
    };
  }
  if (data.monthlyCardUntil !== undefined && (typeof data.monthlyCardUntil !== 'string' || !parseInstant(data.monthlyCardUntil))) throw new Error('Invalid monthly card expiry.');
  let collectedEventPermits: Record<string, number> | undefined;
  if (data.collectedEventPermits !== undefined) {
    const value = data.collectedEventPermits;
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 500) throw new Error('Invalid event permit claims.');
    collectedEventPermits = Object.fromEntries(Object.entries(value).map(([key, amount]) => {
      if (!key || key.length > 200 || !Number.isInteger(amount) || Number(amount) < 0 || Number(amount) > 1000) throw new Error('Invalid event permit claims.');
      return [key, Number(amount)];
    }));
  }
  let certificateSpending: Record<string, number> | undefined;
  if (data.certificateSpending !== undefined) {
    const value = data.certificateSpending;
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 120) throw new Error('Invalid certificate spending.');
    certificateSpending = {};
    for (const [month, amount] of Object.entries(value)) {
      if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || !Number.isInteger(amount) || Number(amount) < 0 || Number(amount) > 258) throw new Error('Invalid certificate spending.');
      certificateSpending[month] = Number(amount);
    }
  }
  return { ...(data.includeActiveCard === undefined ? {} : { includeActiveCard: flag('includeActiveCard') }),
    ...(data.paidPacks === undefined ? {} : { paidPacks: parsePackChoices(data.paidPacks) }), ...(data.followBanners === undefined ? {} : { followBanners: flag('followBanners') }), ...(data.selectedOrundumExtras === undefined ? {} : { selectedOrundumExtras: list('selectedOrundumExtras') }), ...(data.eventPermitOwner === undefined ? {} : { eventPermitOwner: text('eventPermitOwner', 200) }), ...(data.monthlyCardUntil === undefined ? {} : { monthlyCardUntil: data.monthlyCardUntil as string }), ...(collectedEventPermits ? { collectedEventPermits } : {}), ...(certificateSpending ? { certificateSpending } : {}), ...(incomeSettings ? { incomeSettings } : {}), ...(data.yellowCerts === undefined ? {} : { yellowCerts: amount('yellowCerts') }), ...(data.greenCerts === undefined ? {} : { greenCerts: amount('greenCerts') }), ...(data.walletFrom === undefined ? {} : { walletFrom: text('walletFrom', 40) }), ...(data.ticksFrom === undefined ? {} : { ticksFrom: text('ticksFrom', 40) }), version: 1, orundum: amount('orundum'), originite: amount('originite'), permits: amount('permits'), reservedOP: amount('reservedOP'), until: date('until'), manualEventDate: date('manualEventDate'), bannerName: text('bannerName'), monthlyCard: flag('monthlyCard'), includeBacklog: flag('includeBacklog'), annihilationDone: flag('annihilationDone'), doneEvents: list('doneEvents', MAX_PROGRESS_ITEMS), doneKeys: list('doneKeys', MAX_PROGRESS_ITEMS), clearedReruns: list('clearedReruns'), future, goals, ...(data.skinIds === undefined ? {} : { skinIds: list('skinIds') }), ...(data.wishingWallMode === undefined ? {} : { wishingWallMode: data.wishingWallMode as WishingWallMode }), ...(data.includeSkins === undefined ? {} : { includeSkins: flag('includeSkins') }) };
}

/** Past daily freebies cannot be saved. An unused banner ticket can be kept
 * during that banner's run, so the player explicitly marks it when spent. */
export function availableBannerFreePulls(banner: UpcomingBanner, when: Date, now: Date, ticketUsed = false): number {
  if (when < now || now.getTime() >= planningWindowEnd(banner)) return 0;
  const dayBeforeNow = banner.startAt === undefined
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 1)
    : new Date(getNextDailyReset(now, banner.server ?? 'en').getTime() - DAY_MS - 1);
  // Remove only expired daily rolls; login/mail permits can be retained.
  const dailyOnly = { ...banner, freeTicket: 0, freeTicketSchedule: [] };
  const pastDaily = bannerFreePulls(dailyOnly, dayBeforeNow);
  const usedTickets = ticketUsed ? bannerFreePulls(banner, now) - bannerFreePulls(dailyOnly, now) : 0;
  return Math.max(0, bannerFreePulls(banner, when) - pastDaily - usedTickets);
}

export type BudgetIssue = 'expired' | 'missing' | 'outside';
export interface BudgetRow {
  goal: BannerGoal;
  banner: UpcomingBanner | null;
  /** Why the row cannot be budgeted, as a kind the page words: the spending date has passed,
   *  the banner left the schedule, or the date falls outside the banner's run. */
  issue: BudgetIssue | null;
  expired: boolean;
  available: number;
  free: number;
  packTickets: number;
  paid: number;
  shortfall: number;
  remaining: number;
  spentBefore: number;
}
/** walletAt is cumulative ordinary savings, including fractional currency before
 * rounding to whole pulls. Banner-only free pulls never enter that wallet.
 * Negative balances remain negative: later rows must not forgive earlier debt. */
export function planBudgets(goals: readonly BannerGoal[], banners: readonly UpcomingBanner[], now: Date, walletAt: (date: Date) => number, server: GameServer = 'en'): BudgetRow[] {
  let spent = 0;
  return goals.map((goal, index) => {
    const banner = banners.find(b => b.name === goal.banner || b.aliases?.includes(goal.banner)) ?? null;
    const when = planningDeadline(banner ?? { end: goal.spendOn, endAt: goal.bannerEndAt, server }, goal.spendOn);
    return { goal, index, banner, when };
  }).sort((a, b) => a.when.getTime() - b.when.getTime() || a.goal.spendOn.localeCompare(b.goal.spendOn) || a.index - b.index).map(({ goal, banner, when }) => {
    const expired = when < now;
    const issue: BudgetIssue | null = expired ? 'expired' : !banner ? 'missing' : goal.spendOn < banner.start || goal.spendOn > banner.end ? 'outside' : null;
    // Past goals are not deducted again from today's updated holdings. Unknown
    // or rescheduled future goals retain their budget, but gain no free pulls.
    const free = !issue && banner ? availableBannerFreePulls(banner, when, now, goal.ticketUsed) : 0;
    const packTickets = !issue && banner ? paidBannerPulls(banner, when) : 0;
    const paid = expired ? 0 : Math.max(0, goal.pulls - free - packTickets);
    const spentBefore = spent;
    const wallet = expired ? 0 : walletAt(when);
    const available = expired ? 0 : wallet - spentBefore + free + packTickets;
    spent += paid;
    return { goal, banner, issue, expired, available, free, packTickets, paid, shortfall: expired ? 0 : Math.max(0, goal.pulls - available), remaining: expired ? 0 : wallet - spent, spentBefore };
  });
}

/** For a planned banner, use the same preceding paid budgets as its plan card.
 * Reserve them at both ends of its forecast range, even when banner runs overlap.
 * A standalone date forecast deducts only budgets scheduled through that date. */
export function priorForecastSpending(rows: readonly BudgetRow[], banner: string, until: string): number {
  const active = rows.find(row => row.goal.banner === banner);
  if (active) return active.spentBefore;
  return rows.filter(row => row.goal.spendOn <= until).reduce((sum, row) => sum + row.paid, 0);
}

/** How far the banner plan reaches: the last spending date among its goals, and never before
 *  today (a plan whose dates have all passed is judged as of today), or null for no goals. The
 *  plan's footer reports its budgets and savings through this date, whatever date the Pull
 *  calculation is set to. */
export function planHorizon(goals: readonly BannerGoal[], today: string): string | null {
  if (!goals.length) return null;
  const last = goals.reduce((latest, goal) => (goal.spendOn > latest ? goal.spendOn : latest), '');
  return last > today ? last : today;
}

/** Ordinary savings at the forecast date, after only the budgets due by then.
 * Banner-only freebies reduce each row's paid cost; they never become savings. */
export function savingsAfterPlanAt(wallet: number, rows: readonly BudgetRow[], until: string): number {
  return wallet - rows.filter(row => row.goal.spendOn <= until).reduce((sum, row) => sum + row.paid, 0);
}
