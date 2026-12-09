import type { NextApiRequest, NextApiResponse } from 'next';
import { readerStreamSafeOverrides } from '@/lib/dashboard/musicStreamSafeStore';
import type { StreamSafeOverridesResponse } from '@/lib/music/streamSafeOverrides';

/* The editors' Stream-safe verdicts for the player (lib/music/streamSafeOverrides.ts): track id ->
   'blocked' | 'cleared', nothing else. A save in the admin Music tab evicts the copy in the data
   centre that handled it (pages/api/dashboard/music.ts); the others, and readers' browsers, keep
   theirs for these short lifetimes, so a verdict reaches every reader within a few minutes. Only
   Stream-safe readers ask, once per page load, so the short lifetimes cost little. */
const CACHE = 'public, max-age=60, s-maxage=120, stale-while-revalidate=60';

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
