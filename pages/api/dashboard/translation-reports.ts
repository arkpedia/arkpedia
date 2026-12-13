import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, translationRequest } from '@/lib/dashboard/access';
import { readLanguage } from '@/lib/i18n/languageStore';
import { onlyFields, reportRef } from '@/lib/i18n/reports/submission';
import { moderateReport, pageCursor, reportDetail, reportPage, reportRefs, reportState } from '@/lib/i18n/reports/store';
import { resolvePublicTranslation } from '@/lib/i18n/review/server';

export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const access = await translationRequest(req, res, req.method === 'POST' ? req.body?.ref?.language : req.query.language);
  if (!access) return;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  const { env, language } = access;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).end();
  try {
    if (req.method === 'POST') {
      if (!acceptDashboardWrite(env, req, res)) return;
      const { ref, state, revision } = req.body;
      if (Object.keys(req.query).length || !onlyFields(req.body, ['ref', 'state', 'revision']) ||
          !reportRef(ref) || !reportState(state) || !Number.isSafeInteger(revision) || revision <= 0) {
        return res.status(400).end();
      }
      let stamp: number | undefined;
      if (state === 'confirmed') {
        stamp = (await readLanguage(db, language))?.textRevision;
        if (stamp === undefined || !await resolvePublicTranslation(db, ref, true)) return res.status(409).end();
      }
      const item = await moderateReport(db, ref, state, revision, stamp);
      return item ? res.json({ item }) : res.status(409).end();
    }

    const { document, key, version, state = 'open', cursor } = req.query;
    if (document !== undefined || key !== undefined || version !== undefined) {
      const ref = { language, document, key, version };
      if (!onlyFields(req.query, ['language', 'document', 'key', 'version']) || !reportRef(ref)) return res.status(400).end();
      return res.json(await reportDetail(db, ref));
    }
    if (state === 'pending') {
      if (!onlyFields(req.query, ['language', 'state'])) return res.status(400).end();
      return res.json({ pending: await reportRefs(db, language, true) });
    }
    const before = pageCursor(cursor);
    if (!onlyFields(req.query, ['language', 'state', 'cursor']) || (state !== 'all' && !reportState(state)) ||
        (cursor !== undefined && !before)) return res.status(400).end();
    return res.json(await reportPage(db, language, state, before));
  } catch { return res.status(503).end(); }
}
