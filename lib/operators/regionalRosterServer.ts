import { loadRelease, readPageProps } from '@/lib/content/release';
import type { ContentRelease } from '@/lib/content/types';
import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import { getLimitedBannerInfoLookup } from '@/lib/gacha/limitedBannerType';
import { regionalBanners, type RegionalSchedules } from '@/lib/time/regional';
import { parseInstant } from '@/lib/time/servers.mjs';
import { regionalTable } from '@/lib/time/regionalServer';
import type { RegionalRosters } from './regionalRoster';

/** Use the catalogue for banner identity only. A window without a lineup,
 * or a provisional date, supplies neither a debut nor an announced return. */
export function regionalRosters(banners: readonly HeadhuntingBanner[], table?: RegionalSchedules): RegionalRosters {
  const roster = (server: 'jp' | 'kr') => {
    const schedule = table?.servers[server];
    const confirmed = banners.filter(b => {
      if (b.pull_type !== 'featured' && b.pull_type !== 'limited') return false;
      const window = schedule?.banners?.[b.name];
      if (!window?.lineup || window.status !== 'announced' || window.approximate) return false;
      const start = parseInstant(window.startAt), end = parseInstant(window.endAt);
      return start && end && end > start;
    });
    const local = regionalBanners(confirmed, schedule, server);
    const debuts: Record<string, [number, number]> = {};
    for (const banner of local) {
      if (!banner.global_window?.startAt || !banner.global_window.endAt || /\brerun\b/i.test(banner.name)) continue;
      const start = Date.parse(banner.global_window.startAt);
      const end = Date.parse(banner.global_window.endAt);
      // Returning rate-ups are appearances only, never debuts.
      for (const name of [...banner.six_stars, ...banner.five_stars, ...(banner.four_stars ?? [])]) {
        if (!debuts[name] || start < debuts[name][0]) debuts[name] = [start, end];
      }
    }
    return { debuts, limitedBannerInfo: getLimitedBannerInfoLookup(local) };
  };
  return { jp: roster('jp'), kr: roster('kr') };
}

export async function buildRegionalRosters(banners: readonly HeadhuntingBanner[]) {
  return regionalRosters(banners, await regionalTable('/gacha'));
}

/** Older exports have the regional lineups on /gacha only. Read that exact
 * release, never the deployment's schedule or another channel revision. */
export async function withRegionalRosters<P extends { regionalRosters?: RegionalRosters }>(props: P): Promise<P> {
  if (props.regionalRosters) return props;
  const release = (props as P & { __contentRelease?: ContentRelease }).__contentRelease?.release;
  const loaded = release && await loadRelease();
  const gacha = loaded && loaded.context.release === release ? await readPageProps(loaded, '/gacha') : null;
  const tables = gacha?.__contentTables as Record<string, RegionalSchedules> | undefined;
  return { ...props, regionalRosters: regionalRosters((gacha?.banners as HeadhuntingBanner[] | undefined) ?? [], tables?.['regional-schedules']) };
}
