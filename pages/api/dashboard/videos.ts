import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { evictEdgePageCache, publicPageOrigin, revalidatePublicPath } from '@/lib/dashboard/pageMaintenance';
import { findVideoTarget, publicTarget, videoDocument, videoTargetCatalog } from '@/lib/dashboard/videoPlacementCatalog';
import { placementChanges, placementOrderChange, placementResetOrderChange, placementRevertChange, VideoChangeError } from '@/lib/dashboard/videoPlacementChange';
import { deleteVideoEdit, deleteVideoOrder, saveVideoEdits, saveVideoOrder } from '@/lib/dashboard/videoPlacementStore';

export const config = { api: { bodyParser: { sizeLimit: '32kb' } } };

async function refreshPublicVideoRoutes(
  targets: Array<{ scope: string; path: string; stage?: unknown }>,
  env: { ARKPEDIA_DEPLOYMENT_ROLE?: string; ARKPEDIA_AUTH_URL?: string },
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<string[]> {
  const origin = publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL);
  const pending: string[] = [];
  const routes = new Set(targets.flatMap(t => t.scope === 'community' ? [t.path, '/community', '/']
    : t.stage ? [] : [t.path]));
  if (origin) {
    if (routes.has('/community')) await evictEdgePageCache('/api/search-feeds', origin);
    for (const route of routes) {
      try {
        await revalidatePublicPath(route, origin, req, res.revalidate);
        await evictEdgePageCache(route, origin);
      } catch { pending.push(route); }
    }
  }
  return pending;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  const { env, actor } = session;
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Video storage is unavailable.' });
  try {
    if (req.method === 'GET' && req.query.target === undefined) {
      const { targets, unavailable } = await videoTargetCatalog();
      return res.json({ targets: targets.map(publicTarget), unavailable });
    }
    const body = req.body ?? {};
    const targetId = req.method === 'GET' ? req.query.target : body.target;
    const target = await findVideoTarget(targetId);
    if (!target) return res.status(400).json({ error: 'Choose a published destination.' });
    const doc = await videoDocument(target, db);
    if (req.method === 'GET') return res.json(doc);
    if (body.action === 'reorder') {
      const order = placementOrderChange(body, doc);
      if (!await saveVideoOrder(db, target.id, order.videoIds, order.revision, actor)) {
        return res.status(409).json({ error: 'Another editor reordered these videos. Reload and try again.' });
      }
      const pending = await refreshPublicVideoRoutes([target], env, req, res);
      return res.json({ saved: true, orderRevision: order.revision + 1, pending });
    }
    if (body.action === 'reset-order') {
      const reset = placementResetOrderChange(body, doc);
      if (!await deleteVideoOrder(db, target.id, reset.revision)) {
        return res.status(409).json({ error: 'Another editor changed the video order. Reload and try again.' });
      }
      const pending = await refreshPublicVideoRoutes([target], env, req, res);
      return res.json({ saved: true, orderRevision: 0, pending });
    }
    if (body.action === 'revert') {
      const revert = placementRevertChange(body, doc);
      if (!await deleteVideoEdit(db, target.id, revert.videoId, revert.revision)) {
        return res.status(409).json({ error: 'Another editor changed this placement. Reload and try again.' });
      }
      const pending = await refreshPublicVideoRoutes([target], env, req, res);
      return res.json({ saved: true, pending });
    }
    const destination = body.action === 'move' ? await findVideoTarget(body.destination) : target;
    if (!destination) return res.status(400).json({ error: 'Choose a published destination for the video.' });
    const destDoc = destination === target ? doc : await videoDocument(destination, db);
    const changes = placementChanges(body, doc, destDoc);
    if (!await saveVideoEdits(db, changes, actor)) return res.status(409).json({ error: 'Another editor changed this placement. Reload and try again.' });
    const pending = await refreshPublicVideoRoutes([target, destination], env, req, res);
    return res.json({ saved: true, pending });
  } catch (error) {
    if (error instanceof VideoChangeError) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: 'Video storage or the source catalogue is unavailable. Reload to check the latest placements.' });
  }
}
