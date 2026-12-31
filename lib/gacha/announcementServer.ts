import { readReleaseSource } from '@/lib/content/release';
import { announcedFeaturedBanner } from './announcedBanner';
import type { HeadhuntingBanner } from './headhuntingBanners';

/** The previous compiler exported only the CN names. Read the same release's
 * checksum-verified source, cached by its digest. Never borrow a newer lineup. */
export async function publishedAnnouncement(name: string, event: string | null) {
  try {
    const records = await readReleaseSource('headhunting_banners.json', 2_000_000);
    if (!Array.isArray(records)) throw new Error('Missing published banner records');
    const raw = (records as HeadhuntingBanner[]).find(row =>
      row.name === name && row.linked_event === event && row.lineupSource === 'pending');
    if (!raw) return;
    const banner = announcedFeaturedBanner(raw);
    if (banner.lineupSource === 'announcement') return banner;
  } catch (error) {
    console.warn('[gacha] Keeping the published lineup pending:', error instanceof Error ? error.message : error);
  }
}

export async function withPublishedAnnouncements(banners: HeadhuntingBanner[], lookup = publishedAnnouncement) {
  const missing = banners.filter(b => b.lineupSource === 'pending' && b.pull_type === 'featured'
    && b.announcedLineup && !b.announcedOperators && !b.announcedRates && !b.globalLineupPending
    && !b.six_stars.length && !b.five_stars.length && !b.four_stars?.length);
  if (!missing.length) return banners;
  const replacements = new Map<HeadhuntingBanner, HeadhuntingBanner>();
  for (const b of missing) {
    const source = await lookup(b.name, b.linked_event);
    if (!source || b.cn_date !== source.cn_date || b.cn_window?.timingSource !== source.cn_window?.timingSource) continue;
    // Keep the release's forecast, regional masks, names and artwork.
    const view = announcedFeaturedBanner({ ...b, announcedOperators: source.announcedOperators,
      announcedRates: source.announcedRates,
      ...(source.announcedBannerName && { announcedBannerName: source.announcedBannerName }),
      ...(source.announcedEventName && { announcedEventName: source.announcedEventName }) });
    if (view.lineupSource === 'announcement') {
      replacements.set(b, { ...view, announcedOperators: view.announcedOperators?.filter(op => op.acquisition === 'featured') });
    }
  }
  return replacements.size ? banners.map(b => replacements.get(b) ?? b) : banners;
}
