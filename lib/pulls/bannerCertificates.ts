import { recruitmentTimeline, type DailyRecruitment } from './recruitmentCertificates';
import { rosterBannerCerts, type CertificatePool } from './rosterCertificates';
import type { BannerOdds } from './probability';
import type { UpcomingBanner } from './pulls';
import { planBudgets, type BannerGoal } from './plan';
import { planningDeadline } from './planningWindows';
import { certificateSpending, type CertificateCredit } from './incomeSettings';
import type { GameServer } from '@/lib/time/servers.mjs';

/** At base rarity rates, max-potential four-stars yield one traded token and
 * every five/six-star yields at least a first-hire certificate. Extra featured
 * five-star copies earn 5 (copies 2–6) or 13 (7+, including token exchange).
 * Applying these increasing rewards to mean copies gives a conservative estimate. */
export function estimatedBannerCerts(pulls: number, rules?: BannerOdds) {
  let certs = pulls * .6;
  for (const op of rules?.operators ?? []) {
    if (op.rarity !== 5 || op.kind !== 'featured' || rules?.type === 'orienteering') continue;
    const copies = pulls * .08 * op.share;
    certs += 4 * Math.max(0, copies - 1) + 8 * Math.max(0, copies - 6);
  }
  return Math.floor(certs);
}

export function projectCertificateIncome(goals: BannerGoal[], banners: UpcomingBanner[], odds: Record<string, BannerOdds>,
  now: Date, server: GameServer, holdings: number, budgets: Record<string, number>, recruitment: number | DailyRecruitment,
  walletWithoutShop: (when: Date) => number, owned?: ReadonlyMap<string, number> | null, pools: Record<string, CertificatePool> = {}) {
  const recruiting = recruitmentTimeline(now, recruitment, owned);
  const credits: CertificateCredit[] = [];
  const rows = planBudgets(goals, banners, now, () => 0, server);
  for (const { goal, banner, issue, free, spentBefore } of rows) {
    if (!banner || issue || !goal.pulls || /kernel|classic/i.test(banner.category + ' ' + banner.ruleType + ' ' + banner.poolId)) continue;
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
      const funded = Math.min(goal.pulls, free + Math.max(0, ordinaryPulls + shop.pulls));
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
