import { DAY_MS, toServerTime, type GameServer } from '@/lib/time/servers.mjs';
import { getAnnihilationNextEnd } from '@/lib/schedule/opsSchedules';
import { CERT_MONTHLY_COST, CERT_MONTHLY_PULLS, ORUNDUM_PER_PULL, type Income } from './pulls';

export type YellowCertMode = 'auto' | 'manual';
export type GreenTier1Pulls = 0 | 1 | 2 | 3;

/** `originite`: whether Originite Prime counts towards pulls (held, monthly card, events, back
 *  catalogue), at 180 Orundum each. On unless the reader turns it off, as a plan saved before the
 *  setting existed has it: someone keeping their OP for outfits or sanity sees the pulls without it. */
export interface IncomeSettings {
  daily: boolean;
  weekly: boolean;
  annihilation: boolean;
  certificates: boolean;
  greenCertificates?: boolean;
  originite?: boolean;
  recruitmentPer30Days?: number;
  recruitmentDaily?: { min: number; max?: number };
  yellowCertMode?: YellowCertMode;
  yellowBoughtThisMonth?: boolean;
  greenBoughtThisMonth?: boolean;
  greenTier1Pulls?: GreenTier1Pulls;
  greenTier2?: boolean;
  greenTier3Pulls?: number;
}
/** Whether a plan's settings count Originite Prime towards pulls (absent means yes). */
export const usesOriginite = (settings: Pick<IncomeSettings, 'originite'>) => settings.originite !== false;
export const DEFAULT_INCOME_SETTINGS: IncomeSettings = { daily: true, weekly: true, annihilation: true, certificates: false, greenCertificates: false };
export function selectedIncome(income: Income, settings: IncomeSettings): Income {
  const daily = settings.daily ? income.daily : 0;
  const weekly = settings.weekly ? income.weekly : 0;
  const annihilation = settings.annihilation ? income.annihilation : 0;
  return { ...income, daily, weekly, annihilation, orundum: daily + weekly + annihilation };
}
/** Explicit monthly budgets buy sequential tiers from the balance already owned.
 * Older callers without a budget retain full-set estimates. Months follow the selected server's 04:00 game-day rollover, as the monthly shops do. */
export function certificatePulls(from: Date, to: Date, certificates: number, enabled: boolean, spending?: Readonly<Record<string, number>>, server: GameServer = 'en'): number {
  if (spending) return enabled ? certificateSpending(from, to, certificates, spending, server).pulls : 0;
  if (!enabled || !(to >= from) || !Number.isFinite(certificates) || certificates < CERT_MONTHLY_COST) return 0;
  const start = toServerTime(from, server), end = toServerTime(to, server);
  const shops = 1 + (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  return Math.min(shops, Math.floor(certificates / CERT_MONTHLY_COST)) * CERT_MONTHLY_PULLS;
}

/** Future monthly shop refreshes; current-month purchases belong in holdings.
 * Tier 1: 600 Orundum and 2 permits; tier 2: 2 permits.
 * https://arknights.wiki.gg/wiki/Store/Certificate */
export function greenCertificateIncome(from: Date, to: Date, enabled: boolean, server: GameServer = 'en') {
  if (!enabled || !(to >= from) || !Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return { months: 0, orundum: 0, permits: 0 };
  const start = toServerTime(from, server);
  const end = toServerTime(to, server);
  const months = Math.max(0, (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth());
  return { months, orundum: months * 600, permits: months * 4 };
}

/** Commendation (green) certificate shop costs and rewards.
 *  https://arknights.wiki.gg/wiki/Store/Certificate */
export const GREEN_TIER1_ORUNDUM = 600;
export const GREEN_TIER1_ORUNDUM_COST = 240;
export const GREEN_TIER1_PERMIT_COST = 240;
export const GREEN_TIER1_PULLS_COST = GREEN_TIER1_ORUNDUM_COST + GREEN_TIER1_PERMIT_COST * 2; // 720
export const GREEN_TIER1_CLEAR_COST = 1490;
export const GREEN_TIER1_NON_PULL_COST = GREEN_TIER1_CLEAR_COST - GREEN_TIER1_PULLS_COST; // 770
export const GREEN_TIER2_PERMIT_COST = 450;
export const GREEN_TIER2_CLEAR_COST = 7700;
export const GREEN_TIER2_NON_PULL_COST = GREEN_TIER2_CLEAR_COST - GREEN_TIER2_PERMIT_COST * 2; // 6800
export const GREEN_TIER3_PULL_COST = 1000; // 20 × 50 certs for 20 × 30 = 600 Orundum
export const WEEKLY_GREEN_CERTS = 20;

export interface GreenCertOptions {
  tier1Pulls?: GreenTier1Pulls;
  tier2?: boolean;
  tier3Pulls?: number;
  boughtThisMonth?: boolean;
  includeWeekly?: boolean;
}

/** Buy green cert shop pulls for one monthly reset in sequential tier order, never spending
 *  non-pull buyout certs unless at least one pull in the unlocked tier is affordable. */
export function greenCertShopPurchase(balance: number, options: Pick<GreenCertOptions, 'tier1Pulls' | 'tier2' | 'tier3Pulls'> = {}) {
  const tier1Pulls = options.tier1Pulls ?? 3;
  const tier2 = tier1Pulls === 3 && (options.tier2 ?? true);
  const tier3Pulls = tier2 ? Math.max(0, Math.min(999, Math.floor(options.tier3Pulls ?? 0))) : 0;
  let rem = Math.max(0, Number.isFinite(balance) ? balance : 0);
  let spent = 0, orundum = 0, permits = 0;

  if (tier1Pulls >= 1 && rem >= GREEN_TIER1_ORUNDUM_COST) {
    rem -= GREEN_TIER1_ORUNDUM_COST; spent += GREEN_TIER1_ORUNDUM_COST; orundum += GREEN_TIER1_ORUNDUM;
    if (tier1Pulls >= 2 && rem >= GREEN_TIER1_PERMIT_COST) {
      rem -= GREEN_TIER1_PERMIT_COST; spent += GREEN_TIER1_PERMIT_COST; permits += 1;
      if (tier1Pulls >= 3 && rem >= GREEN_TIER1_PERMIT_COST) {
        rem -= GREEN_TIER1_PERMIT_COST; spent += GREEN_TIER1_PERMIT_COST; permits += 1;
        if (tier2 && rem >= GREEN_TIER1_NON_PULL_COST + GREEN_TIER2_PERMIT_COST) {
          rem -= GREEN_TIER1_NON_PULL_COST; spent += GREEN_TIER1_NON_PULL_COST;
          rem -= GREEN_TIER2_PERMIT_COST; spent += GREEN_TIER2_PERMIT_COST; permits += 1;
          if (rem >= GREEN_TIER2_PERMIT_COST) {
            rem -= GREEN_TIER2_PERMIT_COST; spent += GREEN_TIER2_PERMIT_COST; permits += 1;
            if (tier3Pulls > 0 && rem >= GREEN_TIER2_NON_PULL_COST + GREEN_TIER3_PULL_COST) {
              rem -= GREEN_TIER2_NON_PULL_COST; spent += GREEN_TIER2_NON_PULL_COST;
              const t3Bought = Math.min(tier3Pulls, Math.floor(rem / GREEN_TIER3_PULL_COST));
              rem -= t3Bought * GREEN_TIER3_PULL_COST;
              spent += t3Bought * GREEN_TIER3_PULL_COST;
              orundum += t3Bought * ORUNDUM_PER_PULL;
            }
          }
        }
      }
    }
  }
  return { spent, orundum, permits, pulls: orundum / ORUNDUM_PER_PULL + permits };
}

/**
 * Banner credits as whole certificates per month, rounding the RUNNING TOTAL rather than each
 * credit: credits are expected values (projectCertShops), and flooring each one separately
 * dropped up to a certificate per banner -- enough to cost a whole 258-cert purchase at the edge,
 * and the lost fraction moved between banners as pulls moved between them.
 */
function wholeMonthlyCredits(credits: readonly CertificateCredit[], from: Date, to: Date, server: GameServer) {
  const exactByMonth = new Map<string, number>();
  for (const credit of credits) {
    if (credit.when < from || credit.when > to) continue;
    const month = toServerTime(credit.when, server).toISOString().slice(0, 7);
    exactByMonth.set(month, (exactByMonth.get(month) ?? 0) + credit.amount);
  }
  const byMonth = new Map<string, number>();
  let exact = 0, whole = 0;
  for (const month of [...exactByMonth.keys()].sort()) {
    exact += exactByMonth.get(month)!;
    const total = Math.floor(exact + 1e-9);
    byMonth.set(month, total - whole);
    whole = total;
  }
  return byMonth;
}

export function greenCertificateSpending(
  from: Date,
  to: Date,
  holdings: number,
  options: GreenCertOptions = {},
  server: GameServer = 'en',
  credits: readonly CertificateCredit[] = [],
  recruitmentGreen: number | ((elapsedMs: number) => number) = 0,
) {
  let previousRecruitment = 0;
  const start = toServerTime(from, server).getTime(), end = toServerTime(to, server).getTime();
  let left = Math.max(0, Number.isFinite(holdings) ? holdings : 0);
  let spent = 0, orundum = 0, permits = 0, earnedTotal = 0, recruitedTotal = 0, weeklyTotal = 0;

  const earnedByMonth = wholeMonthlyCredits(credits, from, to, server);

  const weeklyByMonth = new Map<string, number>();
  if (options.includeWeekly && to > from) {
    let weeks = 0;
    for (let t = getAnnihilationNextEnd(from, server); t <= to && weeks < 600; t = getAnnihilationNextEnd(t, server)) {
      weeks += 1;
      const month = toServerTime(t, server).toISOString().slice(0, 7);
      weeklyByMonth.set(month, (weeklyByMonth.get(month) ?? 0) + WEEKLY_GREEN_CERTS);
    }
  }

  const rows = certificateMonths(from, to, server).map((month, index) => {
    const [year, monthNumber] = month.split('-').map(Number);
    const elapsed = Math.min(end, Date.UTC(year, monthNumber, 1)) - start;
    const recruitmentTotal = typeof recruitmentGreen === 'number'
      ? Math.floor(recruitmentGreen * elapsed / (30 * DAY_MS))
      : recruitmentGreen(elapsed);
    const recruited = recruitmentTotal - previousRecruitment;
    previousRecruitment = recruitmentTotal;
    const earned = earnedByMonth.get(month) ?? 0;
    const weekly = weeklyByMonth.get(month) ?? 0;
    earnedTotal += earned;
    recruitedTotal += recruited;
    weeklyTotal += weekly;
    left += earned + recruited + weekly;
    const skipped = index === 0 && !!options.boughtThisMonth;
    const bought = skipped ? { spent: 0, orundum: 0, permits: 0, pulls: 0 } : greenCertShopPurchase(left, options);
    left -= bought.spent;
    spent += bought.spent;
    orundum += bought.orundum;
    permits += bought.permits;
    return { month, earned, recruited, weekly, skipped, ...bought };
  });

  return {
    rows,
    months: rows.filter(row => !row.skipped).length,
    spent,
    orundum,
    permits,
    pulls: orundum / ORUNDUM_PER_PULL + permits,
    left,
    earnedTotal,
    recruitedTotal,
    weeklyTotal,
  };
}

/** Distinction shop's five sequential tiers. A budget can buy only complete tiers. */
export const YELLOW_CERT_TIERS = [{ cost: 10, pulls: 1 }, { cost: 18, pulls: 2 }, { cost: 40, pulls: 5 }, { cost: 70, pulls: 10 }, { cost: 120, pulls: 20 }] as const;
export function certShopPurchase(budget: number) {
  let spent = 0, pulls = 0;
  for (const tier of YELLOW_CERT_TIERS) {
    if (spent + tier.cost > budget) break;
    spent += tier.cost; pulls += tier.pulls;
  }
  return { spent, pulls };
}
export function certificateMonths(from: Date, to: Date, server: GameServer = 'en'): string[] {
  if (!(to >= from)) return [];
  const start = toServerTime(from, server), end = toServerTime(to, server);
  const months: string[] = [];
  for (let year = start.getUTCFullYear(), month = start.getUTCMonth(); year < end.getUTCFullYear() || (year === end.getUTCFullYear() && month <= end.getUTCMonth());) {
    months.push(`${year}-${String(month + 1).padStart(2, '0')}`);
    if (months.length >= 120) break;
    month++; if (month === 12) { month = 0; year++; }
  }
  return months;
}
export interface CertificateCredit { when: Date; amount: number }
export interface YellowCertOptions {
  mode?: YellowCertMode;
  boughtThisMonth?: boolean;
}
export function certificateSpending(
  from: Date,
  to: Date,
  holdings: number,
  spending: Readonly<Record<string, number>>,
  server: GameServer = 'en',
  credits: readonly CertificateCredit[] = [],
  recruitmentPer30Days: number | ((elapsedMs: number) => number) = 0,
  options: YellowCertOptions = {},
) {
  let previousRecruitment = 0;
  const start = toServerTime(from, server).getTime(), end = toServerTime(to, server).getTime();
  let left = Math.max(0, Number.isFinite(holdings) ? holdings : 0), pulls = 0, spent = 0, earnedTotal = 0, recruitedTotal = 0;
  const earnedByMonth = wholeMonthlyCredits(credits, from, to, server);
  const auto = options.mode === 'auto';
  const rows = certificateMonths(from, to, server).map((month, index) => {
    const [year, monthNumber] = month.split('-').map(Number);
    const elapsed = Math.min(end, Date.UTC(year, monthNumber, 1)) - start;
    const recruitmentTotal = typeof recruitmentPer30Days === 'number' ? Math.floor(recruitmentPer30Days * elapsed / (30 * DAY_MS)) : recruitmentPer30Days(elapsed);
    const recruited = recruitmentTotal - previousRecruitment;
    previousRecruitment = recruitmentTotal;
    const earned = earnedByMonth.get(month) ?? 0;
    earnedTotal += earned;
    recruitedTotal += recruited;
    left += earned + recruited;
    const skipped = index === 0 && !!options.boughtThisMonth;
    if (auto) {
      const bought = !skipped && left >= CERT_MONTHLY_COST ? { spent: CERT_MONTHLY_COST, pulls: CERT_MONTHLY_PULLS } : { spent: 0, pulls: 0 };
      left -= bought.spent; spent += bought.spent; pulls += bought.pulls;
      return { month, budget: skipped ? 0 : CERT_MONTHLY_COST, earned, recruited, ...bought, short: 0 };
    }
    const budget = skipped ? 0 : Math.max(0, Number.isFinite(spending[month]) ? spending[month] : 0);
    const bought = certShopPurchase(Math.min(budget, left));
    left -= bought.spent; spent += bought.spent; pulls += bought.pulls;
    return { month, budget, earned, recruited, ...bought, short: Math.max(0, certShopPurchase(budget).spent - bought.spent - left) };
  });
  return { rows, spent, pulls, left, earnedTotal, recruitedTotal };
}
