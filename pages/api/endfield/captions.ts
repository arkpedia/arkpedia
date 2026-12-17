import type { NextApiRequest, NextApiResponse } from 'next';
import { captionLocales, captionsData } from '@/endfield/lib/pageData';
import { releaseRecords } from '@/lib/edition/endfieldPages';
import { publicRead } from '@/lib/edition/liveApi';

/** One operator's dialogue in one language, for a reader who picked that voice pack
 *  (endfield/components/OperatorRecords.tsx). The operator's page carries the English alone. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!publicRead(req, res)) return;
  const id = String(req.query.id), locale = String(req.query.locale);
  try {
    const known = /^chr_[a-z0-9_]+$/.test(id) && Object.hasOwn(captionLocales, locale);
    const captions = known ? await captionsData(releaseRecords, { id, locale: locale as keyof typeof captionLocales }) : null;
    if (!captions) { res.setHeader('Cache-Control', 'no-store'); return void res.status(404).end(); }
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    res.json(captions);
  } catch (error) {
    console.warn('[endfield]', error instanceof Error ? error.message : error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).end();
  }
}
