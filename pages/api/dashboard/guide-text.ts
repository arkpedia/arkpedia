import type { NextApiRequest, NextApiResponse } from 'next';
import { acceptDashboardWrite, dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { operatorHref } from '@/lib/operators/operatorHref';
import type { Operator } from '@/lib/operators/operatorTypes';
import { guideFields } from '@/lib/dashboard/operatorGuide';
import { readGuideEdits } from '@/lib/dashboard/operatorGuideStore';
import { guideDocument, guideTranslationLines, translationProblem, type GuideTranslationDocument } from '@/lib/i18n/guideText';
import { currentGuideTranslations, draftEditsFor, draftEditsForAll, editedExplanations, guideDrafts, guideSources } from '@/lib/i18n/guideDraftPacks';
import { contentTranslationsMissing, readContentTranslations, readGuideLineStates, saveContentTranslations, type ContentEdit } from '@/lib/i18n/guideTextStore';
import { guideKeysInForce, guideTranslationStates, type GuideOverview, type GuideOverviewRow } from '@/lib/i18n/guideDrafts';
import { communityOperators } from '@/lib/community/catalogues';
import { LANGUAGE_CODE } from '@/lib/i18n/languages';
import type { D1Database } from '@cloudflare/workers-types';

const MAX_EDITS = 100;
const text = (value: unknown): value is string => typeof value === 'string';

/** An operator's published record, or null. The name is checked as operator-guides.ts does. */
async function operator(name: unknown): Promise<Operator | null> {
  if (!text(name) || !name || name.length > 160 || /[\/\\]/.test(name) || name === '.' || name === '..') return null;
  const page = await readPublishedContentPageProps<{ operator: Operator }>(operatorHref(name, null));
  return page?.operator?.internalName ? page.operator : null;
}

/** One operator's guide in one language: every line in force with its translation, and what
 *  is stored for English the guide no longer shows. */
async function document(db: D1Database, op: Operator, language: string): Promise<GuideTranslationDocument> {
  const id = op.internalName!;
  const [edits, drafts] = await Promise.all([readGuideEdits(db, id), guideDrafts(language)]);
  const fields = guideFields(op, edits);
  const rows = await readContentTranslations(db, language, guideDocument(id));
  const lines = guideTranslationLines(fields, currentGuideTranslations(language, id, rows, drafts));
  const stored = new Set(rows.map(row => row.key));
  return {
    available: true, language, name: op.name, id, lines,
    earlier: rows.filter(row => !lines.some(line => line.key === row.key)),
    drafts: draftEditsFor(drafts, id, lines).filter(edit => !stored.has(edit.key)).length,
  };
}

/** Every guide's state in one language, by operator name (the table names an operator by id,
 *  so the published catalogue supplies the name). */
async function overview(db: D1Database, language: string): Promise<GuideOverview> {
  const [sources, edited, rows, operators] = await Promise.all([guideSources(), editedExplanations(db), readGuideLineStates(db, language), communityOperators()]);
  const states = guideTranslationStates(guideKeysInForce(sources, edited), rows);
  const named: GuideOverviewRow[] = [];
  for (const op of operators) {
    for (const id of op.charIds) {
      const state = states.get(id);
      if (state) { named.push({ name: op.name, ...state }); break; }
    }
  }
  return { available: true, language, operators: named };
}

/**
 * Admin's guide translations: one operator's mastery explanations in one language, side by
 * side with the English in force (record plus guide edits). A save is refused where a line
 * leaves out a number its English states. Fill lays the shipped AI drafts where nothing is
 * stored, for one operator or (without `operator`) for every guide.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  const { env, actor } = session;
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).end(); }
  if (req.method === 'POST' && !acceptDashboardWrite(env, req, res)) return;
  const db = dashboardDatabase(env);
  if (!db) return res.status(503).json({ error: 'Guide storage is unavailable.' });
  const body = (req.method === 'POST' ? req.body ?? {} : req.query) as Record<string, unknown>;
  const language = body.language;
  if (!text(language) || !LANGUAGE_CODE.test(language)) return res.status(400).json({ error: 'Choose a language.' });
  try {
    if (req.method === 'POST' && body.action === 'fill' && body.operator === undefined) {
      const edits = draftEditsForAll(await guideDrafts(language), await guideSources(), await editedExplanations(db));
      const written = await saveContentTranslations(db, language, edits, actor, { onlyNew: true });
      return written === null ? res.status(404).json({ error: 'That language is not in the list any more.' }) : res.json({ stored: written });
    }
    if (req.method === 'GET' && body.view === 'overview') return res.json(await overview(db, language));
    const op = await operator(body.operator);
    if (!op) return res.status(404).json({ error: 'This operator has no published record.' });
    if (req.method === 'GET') return res.json(await document(db, op, language));
    const current = await document(db, op, language);
    let edits: ContentEdit[];
    if (body.action === 'fill') {
      edits = draftEditsFor(await guideDrafts(language), current.id, current.lines);
    } else if (body.action === 'save') {
      const incoming = body.edits as { key?: unknown; value?: unknown; reviewed?: unknown }[] | undefined;
      if (!Array.isArray(incoming) || !incoming.length || incoming.length > MAX_EDITS
        || !incoming.every(edit => edit && text(edit.key) && (edit.value === null || text(edit.value)) && typeof edit.reviewed === 'boolean')) {
        return res.status(400).json({ error: `Send between 1 and ${MAX_EDITS} lines.` });
      }
      const refused: { key: string; problem: string }[] = [];
      edits = [];
      for (const edit of incoming as { key: string; value: string | null; reviewed: boolean }[]) {
        const line = current.lines.find(row => row.key === edit.key);
        const earlier = current.earlier.find(row => row.key === edit.key);
        if (edit.value === null) {
          if (line?.translation || earlier) edits.push({ document: guideDocument(current.id), key: edit.key, source: line?.english ?? earlier!.source, value: null, origin: 'manual', reviewed: false });
          continue;
        }
        // A translation is only ever saved against English the guide shows now.
        if (!line) { refused.push({ key: edit.key, problem: 'The guide no longer shows this English. Reload the guide.' }); continue; }
        const problem = translationProblem(line.english, edit.value);
        if (problem) { refused.push({ key: edit.key, problem }); continue; }
        // Marking an AI draft as read keeps it an AI draft; changing its words makes it a person's.
        const origin = line.translation?.origin === 'ai' && line.translation.value === edit.value ? 'ai' : 'manual';
        edits.push({ document: guideDocument(current.id), key: line.key, source: line.english, value: edit.value, origin, reviewed: edit.reviewed });
      }
      if (refused.length) return res.status(400).json({ error: 'Some lines do not fit their English.', refused });
    } else {
      return res.status(400).json({ error: 'Unknown change.' });
    }
    const written = await saveContentTranslations(db, language, edits, actor, { onlyNew: body.action === 'fill' });
    if (written === null) return res.status(404).json({ error: 'That language is not in the list any more.' });
    return res.json({ ...await document(db, op, language), stored: written });
  } catch (error) {
    // Before migration 0044 the editor explains itself instead of failing.
    if (contentTranslationsMissing(error)) {
      return req.method === 'GET' ? res.json({ available: false } satisfies Partial<GuideTranslationDocument | GuideOverview>) : res.status(503).json({ error: 'The guide translation table is not in this database yet.' });
    }
    // The drafts come from the Worker's static files (guideDraftPacks.ts): say which part failed.
    if (error instanceof Error && error.message.includes('_guide-drafts/')) return res.status(503).json({ error: `The AI drafts could not be read (${error.message}).` });
    return res.status(503).json({ error: 'Guide storage is unavailable.' });
  }
}
