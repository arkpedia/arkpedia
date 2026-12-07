import type { NextApiRequest, NextApiResponse } from 'next';
import { readerStreamSafeOverrides } from '@/lib/dashboard/musicStreamSafeStore';
import type { StreamSafeOverridesResponse } from '@/lib/music/streamSafeOverrides';

/* The editors' Stream-safe verdicts for the player (lib/music/streamSafeOverrides.ts): track id ->
   'blocked' | 'cleared', nothing else. A save in the admin Music tab evicts the edge copy
   (pages/api/dashboard/music.ts), so the short browser lifetime is all a reader waits. */
const CACHE = 'public, max-age=60, s-maxage=600, stale-while-revalidate=600';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }
  try {
    const body: StreamSafeOverridesResponse = { overrides: { ...await readerStreamSafeOverrides() } };
    res.setHeader('Cache-Control', CACHE);
    return res.json(body);
  } catch {
    // The player falls back to the built-in rules; an error is not cached as "no verdicts".
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'Stream-safe verdicts are unavailable.' });
  }
}
