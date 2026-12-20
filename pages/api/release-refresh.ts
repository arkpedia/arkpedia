import type { NextApiRequest, NextApiResponse } from 'next';
import { timingSafeEqual } from 'node:crypto';
import { RELEASE_REFRESH_ROUTES } from '@/lib/content/releaseRefresh';
import { evictEdgePageCache, publicPageOrigin } from '@/lib/dashboard/pageMaintenance';
import { PLANNERS, queuePlannerRefresh, refreshStorage, regeneratePages } from '@/lib/cloudflare/pageRefresh';

/** Only fixed groups of server-owned public pages can be requested. */
export function authorized(header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header?.startsWith('Bearer ')) return false;
  const given = Buffer.from(header.slice('Bearer '.length));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const config = { maxDuration: 300 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST only' });
  }
  if (!authorized(req.headers.authorization, process.env.ARKPEDIA_RELEASE_REFRESH_SECRET)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const planners = req.query.scope === 'skin-planner';
  const routes = planners ? PLANNERS : RELEASE_REFRESH_ROUTES;
  const origin = publicPageOrigin(process.env.ARKPEDIA_DEPLOYMENT_ROLE, process.env.ARKPEDIA_AUTH_URL);
  try {
    const store = refreshStorage(origin);
    const retry = req.headers['x-arkpedia-planner-retry'];
    const release = req.headers['x-arkpedia-release'];
    const sweep = !planners && typeof release === 'string' ? { release, seenAt: Number(req.headers['x-arkpedia-sweep']) } : undefined;
    const planner = planners && store ? (typeof retry === 'string' ? retry : await queuePlannerRefresh(store)) : undefined;
    const { succeeded, failed } = await regeneratePages(routes, res.revalidate, { store, sweep, planner, concurrency: 3 });
    if (origin) for (const route of succeeded) await evictEdgePageCache(route, origin);
    const refreshed = Object.fromEntries(succeeded.map(route => [route, 'regenerated']));
    for (const { route } of failed) refreshed[route] = 'failed';
    return res.status(failed.length ? 500 : 200).json({ refreshed });
  } catch {
    return res.status(503).json({ error: 'Page refresh could not be verified.' });
  }
}
