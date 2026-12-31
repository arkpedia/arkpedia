import type { NextApiRequest, NextApiResponse } from 'next';
import { loadRelease, readPageProps } from '@/lib/content/release';
import { readShippedFile, readShippedTable } from '@/lib/content/shippedTable';
import type { PaidPack } from '@/lib/pulls/paidPacks';
import type { UpcomingBanner } from '@/lib/pulls/pulls';
import type { EventRewardsFile } from '@/lib/events/tableRewards';

type Catalog = { paidPacks?: PaidPack[]; scheduledBanners: UpcomingBanner[] };

/** Public offers only. Keep future openings for the reader clock and closed
 * sales whose already-planned tickets can still be spent on a live banner. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).end(); }
  try {
    const release = await loadRelease();
    const released = release && await readPageProps(release, '/pulls') as Catalog | null;
    // Local previews may use an older content export. Recompile from the
    // working data so projected prices and sale windows move together.
    let packs = process.env.NODE_ENV === 'development' ? undefined : released?.paidPacks;
    if (!packs && process.env.ARKPEDIA_WORKER === '1') {
      // Older content exports lack the field. Read the deployment's own compact
      // fallback without compiling the schedule and art tables into the API layer.
      packs = await readShippedFile<PaidPack[]>('public/_tables/pull-packs.json', '_tables/pull-packs.json');
    }
    if (!packs && process.env.ARKPEDIA_WORKER !== '1') {
      const { compilePaidPacks } = await import('@/lib/pulls/paidPacksServer');
      const { readReleasedSchedule } = await import('@/lib/schedule/releasedServer');
      const { publishedEventWindows } = await import('@/lib/events/releasedEventWindows');
      const schedule = release && released && await readReleasedSchedule(released, release);
      packs = compilePaidPacks(await readShippedTable<EventRewardsFile>('event-rewards.json'),
        schedule?.scheduledBanners ?? (await import('@/lib/pulls/schedule')).getPullSchedule(),
        schedule ? publishedEventWindows(schedule.events, schedule.eventRows) : (await import('@/lib/schedule/canonicalServer')).getCanonicalSchedule().events);
    }
    if (!packs) return res.status(503).end();
    const now = Date.now();
    return res.status(200).json({ packs: packs.filter(pack => pack.expires > now) });
  } catch { return res.status(503).end(); }
}
