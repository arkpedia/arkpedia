import type { NextApiRequest, NextApiResponse } from 'next';
import { searchIndex } from '@/endfield/lib/pageData';
import { releaseRecords } from '@/lib/edition/endfieldPages';
import { publicRead } from '@/lib/edition/liveApi';

/** What the search in the header of the Endfield pages finds (endfield/components/Search.tsx),
 *  asked for when its dialog opens. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  try {
    const index = await searchIndex(releaseRecords);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900, stale-while-revalidate=86400');
    res.json(index);
  } catch (error) {
    console.warn('[endfield]', error instanceof Error ? error.message : error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).end();
  }
}
