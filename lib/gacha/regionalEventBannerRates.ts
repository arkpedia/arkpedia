import type { RegionalBannerWindow } from '@/lib/time/regional';
import { getFeaturedOperatorRates } from './eventBannerRates';
import type { HeadhuntingBanner } from './headhuntingBanners';

// Event releases predating bannerType already carry the local client's rule.
// NORMAL is also used for other pools. Only a single-lead event has this split.
function localEventType(rule: string | undefined, sixStars: number): HeadhuntingBanner['pull_type'] {
  if (rule === 'LIMITED' || rule === 'LINKAGE') return 'limited';
  if (rule === 'SINGLE' || (rule === 'NORMAL' && sixStars === 1)) return 'featured';
  return 'unknown';
}

export function regionalEventBannerRates(name: string, window?: RegionalBannerWindow, type?: HeadhuntingBanner['pull_type']) {
  const lineup = window?.lineup;
  if (!lineup) return [];
  return getFeaturedOperatorRates({
    name, pull_type: type ?? localEventType(window.ruleType, lineup.six_stars.length),
    category: '', linked_event: null, year: 0, global_date: null, cn_date: null,
    six_stars: lineup.six_stars, five_stars: lineup.five_stars,
    four_stars: lineup.four_stars, rate_up_six_stars: lineup.rate_up_six_stars,
  });
}
