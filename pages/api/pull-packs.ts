import type { NextApiRequest, NextApiResponse } from 'next';
import { readPublishedContentPageProps } from '@/lib/content/release';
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
    const released = await readPublishedContentPageProps<Catalog>('/pulls');
    let packs = released?.paidPacks;
    if (!packs && process.env.ARKPEDIA_WORKER === '1') {
      // Older content exports lack the field. Read the deployment's own compact
      // fallback without compiling the schedule and art tables into the API layer.
      packs = await readShippedFile<PaidPack[]>('public/_tables/pull-packs.json', '_tables/pull-packs.json');
    }
    if (!packs && process.env.ARKPEDIA_WORKER !== '1') {
      const { compilePaidPacks } = await import('@/lib/pulls/paidPacksServer');
      packs = compilePaidPacks(await readShippedTable<EventRewardsFile>('event-rewards.json'),
        released?.scheduledBanners ?? (await import('@/lib/pulls/schedule')).getPullSchedule());
    }
    if (!packs) return res.status(503).end();
    const now = Date.now();
    return res.status(200).json({ packs: packs.filter(pack => pack.expires > now) });
  } catch { return res.status(503).end(); }
}
