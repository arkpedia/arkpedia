import type { HeadhuntingBanner } from './headhuntingBanners';
import { sourcedTiming, type ReleaseTiming, type TimingEvidence } from '@/lib/time/releaseTiming';

export function bannerReleaseTiming(banner: Partial<Pick<HeadhuntingBanner, 'cn_date' | 'global_date_estimated' | 'globalScheduleStatus'>> & { global_window?: TimingEvidence | null }): ReleaseTiming {
  if (banner.globalScheduleStatus === 'announced') return 'confirmed';
  if (sourcedTiming({ ...banner.global_window, status: banner.globalScheduleStatus }) === 'datamined') return 'datamined';
  if (banner.global_date_estimated) return banner.cn_date ? 'cn-estimate' : 'estimated';
  return 'confirmed';
}

/** A banner's date line as parts a page words in the reader's language
 *  (components/gacha/strings.ts `date.*`): the Global forecast withdrawn, or how sure the date
 *  is and the date as the record writes it (null when it has none). `server` is the datamined
 *  date's client, when the record names one. */
export type BannerTimingParts = { kind: 'withdrawn' } | {
  kind: 'cn-estimate' | 'estimated' | 'datamined' | 'confirmed' | 'cn';
  date: string | null;
  server?: string;
};

export function bannerTimingParts(banner: HeadhuntingBanner): BannerTimingParts {
  if (banner.globalForecastWithdrawn) return { kind: 'withdrawn' };
  if (!banner.global_date && (banner.timingServer === 'jp' || banner.timingServer === 'kr')) return { kind: 'confirmed', date: null };
  const timing = bannerReleaseTiming(banner);
  const date = banner.global_date || banner.cn_date || null;
  if (timing === 'cn-estimate' || timing === 'estimated') return { kind: timing, date };
  if (timing === 'datamined') return { kind: 'datamined', date, ...(banner.timingServer ? { server: banner.timingServer.toUpperCase() } : {}) };
  return { kind: banner.global_date ? 'confirmed' : 'cn', date };
}

/** The same line in English, where no reader's language applies. */
export function bannerTimingLabel(banner: HeadhuntingBanner): string {
  const parts = bannerTimingParts(banner);
  if (parts.kind === 'withdrawn') return 'Global date unannounced';
  const prefix = parts.kind === 'cn-estimate' ? 'Estimated Global (CN-based) · ' : parts.kind === 'estimated' ? 'Estimated Global · '
    : parts.kind === 'datamined' ? `Datamined ${parts.server ?? 'Global'} · `
    : parts.kind === 'confirmed' ? '' : 'CN · ';
  return `${prefix}${parts.date ?? 'date unknown'}`;
}
