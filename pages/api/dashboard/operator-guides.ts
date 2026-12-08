import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { operatorHref } from '@/lib/operators/operatorHref';
import type { Operator } from '@/lib/operators/operatorTypes';
import { publicPageOrigin, revalidatePublicPath } from '@/lib/dashboard/pageMaintenance';
import { guideFields, guideOperator, guideRoster, validGuideValue } from '@/lib/dashboard/operatorGuide';
import { editedGuideCounts, readGuideEdits, saveGuideEdit } from '@/lib/dashboard/operatorGuideStore';
import { communityOperators } from '@/lib/community/catalogues';
import type { D1Database } from '@cloudflare/workers-types';

export const config = { api: { bodyParser: { sizeLimit: '192kb' } } };

/**
 * Edited field counts by operator name, for the picker's marks. The table names an operator
 * by id, so the published catalogue supplies the name. Either read failing costs the marks
 * and not the picker.
 */
async function editedByName(db: D1Database): Promise<Map<string, number>> {
  try {
    const counts = await editedGuideCounts(db);
    if (!counts.size) return new Map();
    const names = new Map<string, number>();
    for (const op of await communityOperators()) {
      const fields = op.charIds.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
      if (fields) names.set(op.name, fields);
    }
    return names;
  } catch {
    return new Map();
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Guide storage is unavailable.' });
  if (req.method === 'GET' && req.query.view === 'roster') {
    // The picker's face grid: every published operator with its class, from the operator list page.
    try {
      const list = await readPublishedContentPageProps<{ operators: Parameters<typeof guideRoster>[0] }>('/operators');
      if (!Array.isArray(list?.operators)) return res.status(503).json({ error: 'The operator list is unavailable.' });
      return res.json(guideRoster(list.operators, await editedByName(db)));
    } catch {
      return res.status(503).json({ error: 'The operator list is unavailable.' });
    }
  }
  const name = req.query.operator;
  if (typeof name !== 'string' || !name || name.length > 160 || /[\/\\]/.test(name) || name === '.' || name === '..') {
    return res.status(400).json({ error: 'Choose an operator.' });
  }
  try {
    const page = await readPublishedContentPageProps<{ operator: Operator }>(operatorHref(name, null));
    const op = page?.operator;
    if (!op?.internalName) return res.status(404).json({ error: 'This operator has no published record.' });
    const fields = guideFields(op, await readGuideEdits(db, op.internalName));
    if (req.method === 'GET') return res.json({ name: op.name, operator: guideOperator(op), fields });
    const { key, value, revision, source } = req.body ?? {};
    const field = fields.find(row => row.key === key);
    if (!field || !Number.isSafeInteger(revision) || revision < 0 || (value !== null && !validGuideValue(value, field.source.kind))) {
      return res.status(400).json({ error: 'Check the selected guide and its fields.' });
    }
    if (field.revision !== revision || JSON.stringify(field.source) !== JSON.stringify(source)
      || !await saveGuideEdit(db, op.internalName, key, revision, value, actor)) {
      return res.status(409).json({ error: 'This guide changed. Reload the guide before publishing.' });
    }
    const origin = publicPageOrigin(env.ARKPEDIA_DEPLOYMENT_ROLE, env.ARKPEDIA_AUTH_URL);
    let refreshed = false;
    if (origin) {
      try { await revalidatePublicPath(operatorHref(op.name, null), origin, req, res.revalidate); refreshed = true; }
      catch { /* ISR will retry on the next eligible page request. */ }
    }
    return res.json({ refreshed, ...field, value: value ?? field.source, revision: revision + 1, customized: value !== null });
  } catch {
    return res.status(503).json({ error: 'Could not confirm the guide. Reload to check its latest version.' });
  }
}
