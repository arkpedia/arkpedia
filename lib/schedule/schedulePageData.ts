import type { HeadhuntingBanner } from '@/lib/gacha/headhuntingBanners';
import type { Skin } from '@/lib/skins/skinTypes';
import type { EventRow, EventRowView, PullBannerWindows } from './eventRows';
import type { ScheduleEvent } from './scheduleTypes';

interface ScheduleData {
  events: readonly ScheduleEvent[];
  eventRows: readonly (EventRow | EventRowView)[];
  pullBanners?: PullBannerWindows;
  __contentTables?: Record<string, unknown>;
}

/** Run after attaching the release's tables. Keep every possible drawer match
 * in catalogue order. Even two competing same-day matches must both survive:
 * getBannerForEvent deliberately declines an ambiguous match. Regional dates
 * can change that decision, so select by identity and kind across all servers. */
export function scheduleBannerSelection<P extends ScheduleData>(props: P): { props: P; banners?: string[] } {
  const tables = props.__contentTables;
  const catalogue = tables?.headhunting_banners as HeadhuntingBanner[] | undefined;
  if (!catalogue) return { props };

  const names = new Set<string>();
  for (const event of props.events) if (event.bannerName) names.add(event.bannerName);
  for (const row of props.eventRows) {
    if (row.bannerName) names.add(row.bannerName);
    // A row's planner link can close separately from its event. Earlier
    // releases stored the name directly, without the banner window.
    const pull = 'pullBanner' in row ? row.pullBanner?.name : row.pullBannerName;
    if (pull) names.add(pull);
  }
  for (const banner of catalogue) {
    if (banner.linked_event || banner.pull_type === 'featured' || banner.pull_type === 'limited') names.add(banner.name);
  }

  const banners = [...names];
  const pullKeys = new Set(banners.map(name => name.toLowerCase()));
  return {
    banners,
    props: {
      ...props,
      __contentTables: { ...tables, headhunting_banners: catalogue.filter(banner => names.has(banner.name)) },
      ...(props.pullBanners ? { pullBanners: Object.fromEntries(Object.entries(props.pullBanners).filter(([key]) => pullKeys.has(key))) } : {}),
    },
  };
}

/** The event shelf and dialog need the outfit's release text, Fashion Review
 * date, translation ID and artwork. Neither uses the search index, regional
 * release instants or series logo. Resolve legacy artwork first. */
export function scheduleSkin({
  searchAliases: _aliases, sourceRegion: _source, cnReleaseAt: _cn, globalReleaseAt: _global,
  seriesImage: _logo, dynamic, alternate, ...skin
}: Skin): Skin {
  return { ...skin, seriesImage: null, ...(dynamic ? { dynamic } : {}), ...(alternate ? { alternate } : {}) };
}
