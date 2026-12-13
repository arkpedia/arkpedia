import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, canTranslate, dashboardDatabase, dashboardEnv, dashboardMember } from '@/lib/dashboard/access';
import { readLanguage } from '@/lib/i18n/languageStore';
import { validDocument } from '@/lib/i18n/review/model';
import { loadReviewSource, reviewDocument, reviewMenu } from '@/lib/i18n/review/server';
import { ReviewError, saveReview, validReviewSave } from '@/lib/i18n/review/save';

export const config = { api: { bodyParser: { sizeLimit: '144kb' } } };

/** A scoped editor never gets the campaign catalog, staff addresses or visibility controls. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const env = dashboardEnv();
  const member = await dashboardMember(env, req.headers);
  if (!member) return res.status(403).end();
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Translation storage is unavailable.' });
  try {
    if (req.method === 'GET' && req.query.view === 'menu') return res.json(await reviewMenu(db, member));
    const { language, document } = req.method === 'GET' ? req.query : req.body ?? {};
    if (!canTranslate(member, language)) return res.status(403).end();
    if (typeof document !== 'string' || !validDocument(document)) return res.status(400).json({ error: 'Choose text to review.' });
    if (req.method === 'POST') {
      if (!acceptDashboardWrite(env, req, res)) return;
      if (!validReviewSave(req.body)) return res.status(400).json({ error: 'Check the selected translation.' });
      await saveReview(db, req.body, member.actor);
      return res.json({ saved: true });
    }
    if (!await readLanguage(db, language)) return res.status(404).json({ error: 'This language is no longer available.' });
    const focus = req.query.focus;
    if (focus !== undefined && (typeof focus !== 'string' || !focus || focus.length > 250)) return res.status(400).end();
    const source = await loadReviewSource(db, language, document, undefined, focus);
    return source ? res.json(reviewDocument(source)) : res.status(404).json({ error: 'No translations are available for this section.' });
  } catch (error) {
    if (error instanceof ReviewError) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: 'Unable to load these translations. Try again.' });
  }
}
