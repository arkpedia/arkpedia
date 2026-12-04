import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { validPollSettings } from '@/lib/polls/settings';
import { readPollSettings, savePollSetting } from '@/lib/polls/settingsStore';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Poll storage is unavailable.' });
  try {
    if (req.method === 'GET') return res.json(await readPollSettings(db));
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return res.status(405).end();
    }
    if (!acceptDashboardWrite(env, req, res)) return;
    if (!validPollSettings(req.body)) return res.status(400).json({ error: 'Check the poll settings and closing time.' });
    const saved = await savePollSetting(db, req.body, actor);
    return saved
      ? res.json(saved)
      : res.status(409).json({ error: 'Another editor changed this poll. Reload its settings before saving.' });
  } catch {
    return res.status(503).json({ error: 'Could not confirm the poll settings. Reload to check.' });
  }
}
