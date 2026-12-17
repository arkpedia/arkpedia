import type { NextApiRequest, NextApiResponse } from 'next';
import { EDITION_URL } from '@/lib/edition/editions';
import { publicRead } from '@/lib/edition/liveApi';

/** The Endfield site's search index, for the same search in the header of the Endfield pages that
 *  are in this app (endfield/components/Search.tsx). That site builds it with its records and
 *  serves it to its own pages only. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  try {
    const answer = await fetch(new URL('/endfield-search.json', EDITION_URL.endfield), { signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) throw new Error(`Endfield search HTTP ${answer.status}`);
    const index: unknown = await answer.json();
    if (!Array.isArray(index)) throw new Error('Endfield search is not a list');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    res.json(index);
  } catch (error) {
    console.warn('[endfield]', error instanceof Error ? error.message : error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).end();
  }
}
