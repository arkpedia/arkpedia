import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { shopReviewSnapshot, updateShopReview } from '@/lib/skin-shop-review/server';
import { evictEdgePageCache, publicPageOrigin, revalidatePublicPath } from '@/lib/dashboard/pageMaintenance';
import { PLANNERS, queuePlannerRefresh, refreshStorage, regeneratePages } from '@/lib/cloudflare/pageRefresh';
import { validReviewId } from '@/lib/skin-shop-review/model';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const db = dashboardDatabase(session.env);
  if (!db || session.env.ARKPEDIA_DEPLOYMENT_ROLE !== 'production') return res.status(503).json({ error: 'Skin Planner review is unavailable.' });
  try {
    if (req.method === 'GET') return res.json(await shopReviewSnapshot(db));
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
    if (!acceptDashboardWrite(session.env, req, res)) return;
    const { action, id } = req.body ?? {};
    if (!validReviewId(id) || (action !== 'hold' && action !== 'resume' && action !== 'publish')) {
      return res.status(400).json({ error: 'Choose a valid Skin Planner release action.' });
    }
    // Reserve a retry before changing the live snapshot. If this request
    // ends after D1 commits, the regular cron still refreshes both readers.
    const origin = publicPageOrigin(session.env.ARKPEDIA_DEPLOYMENT_ROLE, session.env.ARKPEDIA_AUTH_URL);
    const store = action === 'publish' ? refreshStorage(origin) : undefined;
    const planner = store && await queuePlannerRefresh(store);
    const result = await updateShopReview(db, action, id);
    if (!result) return res.status(409).json({ error: 'This candidate changed. Refresh to see the current release.' });
    if (store && origin && planner) {
      const batch = await regeneratePages(PLANNERS, path => revalidatePublicPath(path, origin, req, res.revalidate),
        { store, planner }).catch(() => undefined);
      for (const path of batch?.succeeded ?? []) await evictEdgePageCache(path, origin);
      // D1 is already committed. Retrying the publication would report a
      // conflict. Keep the receipt pending and return the actual live state.
      if (!batch || batch.failed.length) return res.json({ ...result, refreshPending: true });
    }
    return res.json(result);
  } catch {
    return res.status(503).json({ error: 'Skin Planner review is unavailable.' });
  }
}
