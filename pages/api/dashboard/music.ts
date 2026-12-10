import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { evictEdgePageCache, publicPageOrigin } from '@/lib/dashboard/pageMaintenance';
import { parseStreamSafeChange } from '@/lib/dashboard/musicStreamSafe';
import { readStreamSafeEdits, saveStreamSafeEdit } from '@/lib/dashboard/musicStreamSafeStore';
import { STREAM_SAFE_OVERRIDES_PATH } from '@/lib/music/streamSafeOverrides';

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

/* The admin Music tab (components/dashboard/MusicMetadata.tsx). The songs themselves come from the
   published music catalogue, which the tab loads as the player does; this keeps only the editors'
   Stream-safe verdicts and their notes. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  const { env, actor } = session;
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Music storage is unavailable.' });
  try {
    if (req.method === 'GET') return res.json({ edits: await readStreamSafeEdits(db) });
    const change = parseStreamSafeChange(req.body);
    if (!change) return res.status(400).json({ error: 'Choose a song and a Stream-safe setting (notes up to 500 characters).' });
    const saved = await saveStreamSafeEdit(db, change, actor);
    if (!saved) return res.status(409).json({ error: 'Another editor changed this song. Reload and try again.' });
    // Readers' players read the list through the edge: drop its copy so the change reaches them
    // at their next page load rather than after the edge's lifetime.
    const origin = publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL);
    let refreshed = true;
    if (origin) {
      try { await evictEdgePageCache(STREAM_SAFE_OVERRIDES_PATH, origin); } catch { refreshed = false; }
    }
    return res.json({ ...saved, refreshed });
  } catch {
    return res.status(503).json({ error: 'Music storage is unavailable. Reload to check the saved settings.' });
  }
}
