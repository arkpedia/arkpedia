import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardEnv } from '@/lib/dashboard/access';
import { publicTranslationLanguage } from '@/lib/i18n/review/server';
import { readOverrides } from '@/lib/i18n/review/overrides';

/** Sparse, current, plain-text changes to one published record. Never send
 * reviewer identities, retired edits, reports or hidden translations. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).end(); }
  const { lang, document, preview } = req.query;
  const db = dashboardEnv().ARKPEDIA_ACCOUNTS_DB;
  try {
    if (!db || typeof lang !== 'string' || typeof document !== 'string'
      || !await publicTranslationLanguage(db, lang, preview === '1')) return res.status(404).end();
    const changes = await readOverrides(db, lang, document);
    return changes ? res.json({ changes }) : res.status(404).end();
  } catch { return res.status(503).end(); }
}
