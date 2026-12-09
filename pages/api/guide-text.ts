import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardEnv } from '@/lib/dashboard/access';
import { readerGuideText } from '@/lib/i18n/guideReader';

/**
 * One operator's written guide in a reader's language: `?lang=ja&operator=char_002_amiya`.
 * Answers `{ lines: { <key>: <translation> } }`; the page shows a line only where the key made
 * from the English it shows finds one (lib/i18n/guideText.ts). A live language answers anyone,
 * one in preview only with `preview=1`, as /api/site-text does; anything else is a 404 and the
 * guide stays English. A copy of the site with no account database answers `preview=1` from
 * the AI drafts shipped in the app.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const lines = await readerGuideText(dashboardEnv().ARKPEDIA_ACCOUNTS_DB, String(req.query.lang ?? ''), String(req.query.operator ?? ''), req.query.preview === '1');
  return lines ? res.json({ lines }) : res.status(404).json({ error: 'No such guide text.' });
}
