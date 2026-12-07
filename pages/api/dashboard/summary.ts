import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { adminFeed, adminSummary, type TargetNames } from '@/lib/dashboard/summary';
import { videoTargetCatalog } from '@/lib/dashboard/videoPlacementCatalog';

/** The names the feed needs for the ids its tables store. A catalogue that cannot be read
 *  costs the names, not the feed. */
async function targetNames(): Promise<TargetNames> {
  try {
    return new Map((await videoTargetCatalog()).targets.map(target => [target.id, target.label]));
  } catch {
    return new Map();
  }
}

/**
 * What waits in Admin. Without `feed` it reads the account database only: the sidebar asks
 * after every save. With `feed=1` (the overview) it adds the latest changes across sections,
 * which also reads the published catalogue for names.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const { env } = session;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Admin storage is unavailable.' });
  const production = env.ARKPEDIA_DEPLOYMENT_ROLE === 'production';
  try {
    const summary = await adminSummary(db, { production, staged: !!env.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN });
    if (req.query.feed !== '1') return res.json(summary);
    return res.json({ ...summary, feed: await adminFeed(db, await targetNames(), production) });
  } catch {
    return res.status(503).json({ error: 'Admin storage is unavailable.' });
  }
}
