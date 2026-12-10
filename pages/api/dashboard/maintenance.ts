import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardRequest } from '@/lib/dashboard/access';
import {
  maintenanceStatus,
  publicPageOrigin,
  refreshPublicPage,
  refreshRouteBatch,
  RELEASE_SWEEP_ROUTES,
} from '@/lib/dashboard/pageMaintenance';
import { normalizeRefreshPath } from '@/lib/dashboard/refreshPages';

export default async function maintenance(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env } = session;
  const origin = publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL);
  if (!origin) return void res.status(503).json({ error: 'The public site is unavailable.' });
  if (req.method === 'GET') {
    try {
      return void res.json(await maintenanceStatus(origin, env.NEXT_INC_CACHE_R2_BUCKET));
    } catch {
      return void res.status(503).json({ error: 'Could not read maintenance status. Reload to check.' });
    }
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return void res.status(405).end();
  }
  if (!acceptDashboardWrite(env, req, res)) return;
  if (!env.NEXT_INC_CACHE_R2_BUCKET) return void res.status(503).json({ error: 'Refresh storage is unavailable.' });

  const action = req.body?.action;
  if (action === 'refresh-release-routes') {
    try {
      const summary = await refreshRouteBatch(RELEASE_SWEEP_ROUTES, origin, req, res.revalidate, env.NEXT_INC_CACHE_R2_BUCKET);
      return void res.json(summary);
    } catch {
      return void res.status(503).json({ error: 'Release route sweep failed. Try again.' });
    }
  }

  const route = normalizeRefreshPath(req.body?.route);
  if (action !== 'refresh' || !route) {
    return void res.status(400).json({ error: 'Enter a valid root-relative public route to refresh.' });
  }
  try {
    res.json(await refreshPublicPage(route, origin, req, res.revalidate, env.NEXT_INC_CACHE_R2_BUCKET));
  } catch {
    res.status(503).json({ error: 'Page refresh failed. Check the public page and try again.' });
  }
}
