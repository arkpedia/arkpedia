import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { validNavigation } from '@/lib/nav/navigationSettings';
import { readNavigation, saveNavigation } from '@/lib/nav/navigationStore';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Navigation storage is unavailable.' });
  try {
    if (req.method === 'GET') return res.json(await readNavigation(db));
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return res.status(405).end();
    }
    if (!acceptDashboardWrite(env, req, res)) return;
    if (!validNavigation(req.body)) return res.status(400).json({ error: 'Check the menu and page labels.' });
    const saved = await saveNavigation(db, req.body, actor);
    return saved ? res.json({ layout: req.body.layout, revision: saved.revision })
      : res.status(409).json({ error: 'Another editor saved navigation. Reload before trying again.' });
  } catch {
    return res.status(503).json({ error: 'Navigation settings are unavailable.' });
  }
}
