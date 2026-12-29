import type { NextApiRequest, NextApiResponse } from 'next';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { readShippedTable } from '@/lib/content/shippedTable';
import { compilePaidPacks } from '@/lib/pulls/paidPacksServer';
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
    if (!released && process.env.ARKPEDIA_WORKER === '1') return res.status(503).end();
    const packs = released?.paidPacks ?? compilePaidPacks(
      await readShippedTable<EventRewardsFile>('event-rewards.json'),
      released?.scheduledBanners ?? (await import('@/lib/pulls/schedule')).getPullSchedule(),
    );
    const now = Date.now();
    return res.status(200).json({ packs: packs.filter(pack => pack.expires > now) });
  } catch { return res.status(503).end(); }
}
