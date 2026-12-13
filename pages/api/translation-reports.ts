import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardEnv } from '@/lib/dashboard/access';
import { publicTranslationLanguage, resolvePublicTranslation } from '@/lib/i18n/review/server';
import { confirmedReports } from '@/lib/i18n/reports/confirmed';
import { admitReport, onlyFields, plainSuggestion, reportRef, sameReaderOrigin } from '@/lib/i18n/reports/submission';
import { fileReport } from '@/lib/i18n/reports/store';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  const env = dashboardEnv(), db = env.ARKPEDIA_ACCOUNTS_DB;
  if (!db) return res.status(503).end();
  try {
    if (req.method === 'GET') {
      const { language, preview } = req.query;
      if (!onlyFields(req.query, ['language', 'preview']) || typeof language !== 'string' ||
          (preview !== undefined && preview !== '0' && preview !== '1')) return res.status(400).end();
      if (!await publicTranslationLanguage(db, language, preview === '1')) return res.json({ confirmed: [] });
      return res.json({ confirmed: await confirmedReports(db, language) });
    }

    if (!sameReaderOrigin(req, env)) return res.status(403).end();
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return res.status(415).end();
    const { ref, preview, suggestion } = req.body ?? {};
    if (Object.keys(req.query).length || !onlyFields(req.body, ['ref', 'preview', 'suggestion']) ||
        !reportRef(ref) || typeof preview !== 'boolean') return res.status(400).end();
    if (suggestion !== undefined && !plainSuggestion(suggestion)) return res.status(422).end();

    const admitted = await admitReport(req, env, ref);
    if (admitted === 'unavailable') return res.status(503).end();
    if (admitted === 'limited') { res.setHeader('Retry-After', '60'); return res.status(429).end(); }
    const current = await resolvePublicTranslation(db, ref, preview);
    if (!current) return res.status(409).end();
    await fileReport(db, ref, current, admitted.receipt, suggestion?.trim() ? suggestion : undefined);
    return res.json({ received: true });
  } catch { return res.status(503).end(); }
}
