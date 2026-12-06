import { DAY_MS, toServerTime, type GameServer } from '@/lib/time/servers.mjs';
import { CERT_MONTHLY_COST, CERT_MONTHLY_PULLS, type Income } from './pulls';

/** `originite`: whether Originite Prime counts towards pulls (held, monthly card, events, back
 *  catalogue), at 180 Orundum each. On unless the reader turns it off, as a plan saved before the
 *  setting existed has it: someone keeping their OP for outfits or sanity sees the pulls without it. */
export interface IncomeSettings { daily: boolean; weekly: boolean; annihilation: boolean; certificates: boolean; greenCertificates?: boolean; originite?: boolean; recruitmentPer30Days?: number; recruitmentDaily?: { min: number; max?: number } }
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
export function certificateSpending(from: Date, to: Date, holdings: number, spending: Readonly<Record<string, number>>, server: GameServer = 'en', credits: readonly CertificateCredit[] = [], recruitmentPer30Days: number | ((elapsedMs: number) => number) = 0) {
  let previousRecruitment = 0;
  const start = toServerTime(from, server).getTime(), end = toServerTime(to, server).getTime();
  let left = Math.max(0, Number.isFinite(holdings) ? holdings : 0), pulls = 0, spent = 0;
  const earnedByMonth = new Map<string, number>();
  for (const credit of credits) {
    if (credit.when < from || credit.when > to) continue;
    const month = toServerTime(credit.when, server).toISOString().slice(0, 7);
    earnedByMonth.set(month, (earnedByMonth.get(month) ?? 0) + credit.amount);
  }
  const rows = certificateMonths(from, to, server).map(month => {
    const [year, monthNumber] = month.split('-').map(Number);
    const elapsed = Math.min(end, Date.UTC(year, monthNumber, 1)) - start;
    const recruitmentTotal = typeof recruitmentPer30Days === 'number' ? Math.floor(recruitmentPer30Days * elapsed / (30 * DAY_MS)) : recruitmentPer30Days(elapsed);
    const recruited = recruitmentTotal - previousRecruitment;
    previousRecruitment = recruitmentTotal;
    const earned = earnedByMonth.get(month) ?? 0;
    left += earned + recruited;
    const budget = Math.max(0, Number.isFinite(spending[month]) ? spending[month] : 0);
    const bought = certShopPurchase(Math.min(budget, left));
    left -= bought.spent; spent += bought.spent; pulls += bought.pulls;
    return { month, budget, earned, recruited, ...bought, short: Math.max(0, certShopPurchase(budget).spent - bought.spent - left) };
  });
  return { rows, spent, pulls, left };
}
