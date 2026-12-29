import { recruitmentTimeline, type DailyRecruitment } from './recruitmentCertificates';
import { rosterBannerCerts, type CertificatePool } from './rosterCertificates';
import type { BannerOdds } from './probability';
import type { UpcomingBanner } from './pulls';
import { planBudgets, type BannerGoal } from './plan';
import { planningDeadline } from './planningWindows';
import {
  certificateSpending,
  greenCertificateSpending,
  type CertificateCredit,
  type GreenCertOptions,
  type YellowCertMode,
} from './incomeSettings';
import type { GameServer } from '@/lib/time/servers.mjs';

/** At base rarity rates, max-potential four-stars yield one traded token and
 * every five/six-star yields at least a first-hire certificate. Extra featured
 * five-star copies earn 5 (copies 2–6) or 13 (7+, including token exchange).
 * Applying these increasing rewards to mean copies gives a conservative estimate. */
export function expectedBannerCerts(pulls: number, rules?: BannerOdds) {
  let certs = pulls * .6;
  for (const op of rules?.operators ?? []) {
    if (op.rarity !== 5 || op.kind !== 'featured' || rules?.type === 'orienteering') continue;
    const copies = pulls * .08 * op.share;
    certs += 4 * Math.max(0, copies - 1) + 8 * Math.max(0, copies - 6);
  }
  return certs;
}
/** expectedBannerCerts in whole certificates, for one banner shown on its own. */
export function estimatedBannerCerts(pulls: number, rules?: BannerOdds) {
  return Math.floor(expectedBannerCerts(pulls, rules));
}

/** At base rarity rates (40% 3★ × 10 + 50% 4★ × 30) assuming max-potential 3★/4★. */
export function estimatedBannerGreenCerts(pulls: number) {
  return Math.floor(Math.max(0, pulls) * 19 + 1e-9);
}

const isKernelBanner = (banner: UpcomingBanner) => /kernel|classic/i.test(banner.category + ' ' + banner.ruleType + ' ' + banner.poolId);

export function projectCertificateIncome(goals: BannerGoal[], banners: UpcomingBanner[], odds: Record<string, BannerOdds>,
  now: Date, server: GameServer, holdings: number, budgets: Record<string, number>, recruitment: number | DailyRecruitment,
  walletWithoutShop: (when: Date) => number, owned?: ReadonlyMap<string, number> | null, pools: Record<string, CertificatePool> = {}) {
  const recruiting = recruitmentTimeline(now, recruitment, owned);
  const credits: CertificateCredit[] = [];
  const rows = planBudgets(goals, banners, now, () => 0, server);
  for (const { goal, banner, issue, free, packTickets, spentBefore } of rows) {
    if (!banner || issue || !goal.pulls || isKernelBanner(banner)) continue;
    const when = planningDeadline(banner, goal.spendOn);
    const ordinaryPulls = walletWithoutShop(when) - spentBefore;
    const potentials = recruiting.at(+when - +now).potentials;
    let after = potentials;
    const pool = !banner.globalLineupPending && pools[banner.name];
    const credit = { when, amount: 0 };
    credits.push(credit);
    // Each new purchase unlocks at least one of the month's five finite tiers.
    for (let tier = 0; tier <= 5; tier++) {
      const shop = certificateSpending(now, when, holdings, budgets, server, credits, recruiting.cumulative);
      const funded = Math.min(goal.pulls, free + packTickets + Math.max(0, ordinaryPulls + shop.pulls));
      const estimate = owned && pool ? rosterBannerCerts(funded, pool, owned, potentials) : null;
      const amount = estimate?.amount ?? estimatedBannerCerts(funded, odds[banner.name]);
      if (estimate) after = estimate.next;
      if (amount === credit.amount) break;
      credit.amount = amount;
    }
    recruiting.record(when, after);
  }
  return { credits, recruitmentAt: recruiting.cumulative };
}

export interface ProjectCertShopsInput {
  goals: readonly BannerGoal[];
  banners: readonly UpcomingBanner[];
  odds: Record<string, BannerOdds>;
  now: Date;
  server: GameServer;
  yellow: {
    enabled: boolean;
    holdings: number;
    mode: YellowCertMode;
    budgets: Readonly<Record<string, number>>;
    boughtThisMonth: boolean;
  };
  green: GreenCertOptions & {
    enabled: boolean;
    holdings: number;
  };
  recruitment: number | DailyRecruitment;
  /** Ordinary savings (excluding banner-only free pulls) at `when` when adding shop permits & Orundum. */
  walletAtWithShop: (when: Date, extraPermits: number, extraOrundum: number) => number;
  owned?: ReadonlyMap<string, number> | null;
  pools?: Record<string, CertificatePool>;
}

/** Jointly project Yellow and Green cert shop credits via a bounded fixed-point loop so
 *  shop pulls increase funded banner pulls, which in turn earn more Yellow and Green certs.
 *  Credit amounts are expected values, not whole certificates: pass them to certificateSpending
 *  or greenCertificateSpending, which round the running total. */
export function projectCertShops({
  goals, banners, odds, now, server, yellow, green, recruitment, walletAtWithShop, owned, pools = {},
}: ProjectCertShopsInput) {
  const rows = planBudgets(goals, banners, now, () => 0, server)
    .filter(row => !!row.banner && !row.issue && row.goal.pulls > 0)
    .map(row => ({
      ...row,
      banner: row.banner!,
      when: planningDeadline(row.banner!, row.goal.spendOn),
      kernel: isKernelBanner(row.banner!),
    }));

  const yellowCredits: CertificateCredit[] = rows.map(row => ({ when: row.when, amount: 0 }));
  const greenCredits: CertificateCredit[] = rows.map(row => ({ when: row.when, amount: 0 }));

  let recruiting = recruitmentTimeline(now, recruitment, owned);
  for (let pass = 0; pass < 6; pass++) {
    recruiting = recruitmentTimeline(now, recruitment, owned);
    let changed = false;
    for (let i = 0; i < rows.length; i++) {
      const { goal, banner, free, packTickets, spentBefore, when, kernel } = rows[i];
      const yShop = yellow.enabled
        ? certificateSpending(now, when, yellow.holdings, yellow.budgets, server, yellowCredits, recruiting.cumulative, {
            mode: yellow.mode,
            boughtThisMonth: yellow.boughtThisMonth,
          })
        : null;
      const gShop = green.enabled
        ? greenCertificateSpending(now, when, green.holdings, green, server, greenCredits, recruiting.cumulativeGreen)
        : null;
      const extraPermits = (yShop?.pulls ?? 0) + (gShop?.permits ?? 0);
      const extraOrundum = gShop?.orundum ?? 0;
      const ordinaryPulls = walletAtWithShop(when, extraPermits, extraOrundum) - spentBefore;
      const funded = Math.min(goal.pulls, free + packTickets + Math.max(0, ordinaryPulls));

      const potentials = recruiting.at(+when - +now).potentials;
      const pool = !kernel && !banner.globalLineupPending && pools[banner.name];
      const estimate = owned && pool ? rosterBannerCerts(funded, pool, owned, potentials) : null;
      /* Unrounded: the shop ledger rounds the running total once (certificateSpending). Rounding
         each banner down instead loses up to a certificate per banner, and which banner loses it
         moves with every pull, so a plan at the edge of a 258 purchase flipped in and out of it. */
      const nextYellow = kernel ? 0 : (estimate?.expected ?? expectedBannerCerts(funded, odds[banner.name]));
      const nextGreen = estimate ? estimate.greenExpected : estimatedBannerGreenCerts(funded);
      if (estimate) recruiting.record(when, estimate.next);

      if (nextYellow !== yellowCredits[i].amount || nextGreen !== greenCredits[i].amount) {
        yellowCredits[i].amount = nextYellow;
        greenCredits[i].amount = nextGreen;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return {
    yellowCredits: yellowCredits.filter(c => c.amount > 0),
    greenCredits: greenCredits.filter(c => c.amount > 0),
    recruitmentYellowAt: recruiting.cumulative,
    recruitmentGreenAt: recruiting.cumulativeGreen,
  };
}
