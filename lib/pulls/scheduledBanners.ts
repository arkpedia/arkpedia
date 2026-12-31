import { bannerDates } from '@/lib/schedule/canonical';
import { waitsForGlobal, globalBannerPreview } from '@/lib/gacha/bannerSchedule';
import type { UpcomingBanner } from './pulls';

export const pullBannerKey = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Rewards are generated separately, but their snapshot must not pin old banner
 * dates after the site's schedule is corrected. Resolve dates at page build/ISR.
 * Unknown windows are omitted instead of reviving a stale estimated date. */
type CurrentPullBanner = { pull_type?: string; globalPoolId?: string; globalLineupPending?: boolean; name: string; aliases?: string[]; global_date: string | null; global_date_estimated?: boolean;
  cn_date?: string | null; globalScheduleStatus?: 'announced' | 'datamined';
  global_window?: { startAt?: string; endAt?: string; timingSource?: string | null }; category?: string; six_stars?: string[]; rate_up_six_stars?: string[];
  announcedEventName?: string; announcedBannerName?: string; banner_image?: string | null; linked_event?: string | null; cnPoolId?: string;
};
export function resolvePullSchedule(rewards: readonly UpcomingBanner[], current: readonly CurrentPullBanner[]): UpcomingBanner[] {
  const byName = new Map(rewards.flatMap(b => [b.name, ...(b.aliases ?? [])].map(name => [pullBannerKey(name), b] as const)));
  return current.map(globalBannerPreview).flatMap(latest => {
    const banner = [latest.name, ...(latest.aliases ?? [])].map(name => byName.get(pullBannerKey(name))).find(Boolean);
    const dates = bannerDates(latest);
    if (!dates) return [];
    const featured = latest.six_stars ?? banner?.sixStars ?? [];
    return [{
      rerun: false,
      op: 0, opSource: 'none' as const, cnAct: null, inBacklog: false, ruleType: null,
      freeDaily: 0, freeTicket: 0, freePulls: 0, wishActId: null, wishDays: 0, wishOrundum: 0, hasShop: false,
      ...banner,
      name: latest.name, aliases: latest.aliases ?? [], ...dates,
      category: latest.category ?? banner?.category ?? 'standard',
      sixStars: featured,
      ...(waitsForGlobal(latest) ? { globalLineupPending: true, ruleType: null, freeDaily: 0, freeTicket: 0, freePulls: 0 } : {}),
      alsoRatedUp: (latest.rate_up_six_stars ?? banner?.alsoRatedUp ?? []).filter(name => !featured.includes(name)),
      image: latest.banner_image === undefined ? banner?.image ?? null : latest.banner_image,
      ...(latest.announcedBannerName && { announcedBannerName: latest.announcedBannerName }),
      ...(latest.announcedEventName && { announcedEventName: latest.announcedEventName }),
      event: latest.linked_event === undefined ? banner?.event ?? null : latest.linked_event,
      poolId: waitsForGlobal(latest) ? null : latest.cnPoolId ?? banner?.poolId ?? null,
    }];
  });
}
