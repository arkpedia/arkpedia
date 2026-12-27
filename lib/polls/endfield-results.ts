import type { PollBanner, PollBannerResult } from './pull-poll';

/** Keep close vote shares distinguishable without changing the ranking. */
export function endfieldPercent(count: number, answers: number) {
  return answers ? Math.round(count / answers * 1000) / 10 : 0;
}

/** Rank the revealed artwork by the fraction who would pull among its own
 * respondents. True ties share a place and keep reveal order. */
export function endfieldResults(banners: PollBanner[], results: PollBannerResult[]) {
  const byId = new Map(results.map(row => [row.id, row]));
  const rows = banners.map(banner => {
    const row = byId.get(banner.id);
    return { banner, row, rate: row?.answers ? row.pull / row.answers : -1 };
  }).sort((a, b) => b.rate - a.rate);
  let rank = 0;
  return rows.map(({ banner, row, rate }, index) => {
    if (rows[index - 1]?.rate !== rate) rank = index + 1;
    return { banner, row, rank: row?.answers ? rank : null };
  });
}
