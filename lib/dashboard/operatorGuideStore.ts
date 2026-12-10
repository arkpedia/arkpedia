import type { D1Database } from '@cloudflare/workers-types';
import type { Operator } from '../operators/operatorTypes';
import { dashboardDatabase, dashboardEnv } from './access';
import { applyVideoEdits } from './videoPlacements';
import { readerVideoEdits, readerVideoOrder } from './videoPlacementStore';
import { applyGuideEdits, type EditorialGuideEntry, type GuideEdit, type GuideValue } from './operatorGuide';

export async function readGuideEdits(db: D1Database, id: string): Promise<GuideEdit[]> {
  const { results } = await db.prepare('SELECT field, revision, value_json FROM operator_guide_edits WHERE operator_id = ?')
    .bind(id).all<{ field: string; revision: number; value_json: string | null }>();
  return results.map(row => ({ field: row.field, revision: row.revision, value: row.value_json ? JSON.parse(row.value_json) : null }));
}

export interface GuideChange { operatorId: string; field: string; customized: boolean; actor: string; updatedAt: string }

/** How many skills each operator has a mastery edit in force for, by operator id. A field
 *  restored to its source keeps its row with no value, and is not counted; neither is a
 *  guide video's caption (`video:…`), which the Videos view edits. */
export async function editedGuideCounts(db: D1Database): Promise<Map<string, number>> {
  const { results } = await db.prepare(`SELECT operator_id AS id, COUNT(*) AS fields FROM operator_guide_edits
    WHERE value_json IS NOT NULL AND field NOT LIKE 'video:%' GROUP BY operator_id`).all<{ id: string; fields: number }>();
  return new Map(results.map(row => [row.id, row.fields]));
}

/** The guide fields last published or restored, newest first: Admin's overview feed. */
export async function recentGuideChanges(db: D1Database, limit: number): Promise<GuideChange[]> {
  const { results } = await db.prepare(`SELECT operator_id AS operatorId, field, value_json IS NOT NULL AS customized,
    editor AS actor, updated_at AS updatedAt FROM operator_guide_edits ORDER BY updated_at DESC, operator_id, field LIMIT ?`)
    .bind(limit).all<Omit<GuideChange, 'customized'> & { customized: number }>();
  return results.map(row => ({ ...row, customized: row.customized === 1 }));
}

export async function saveGuideEdit(db: D1Database, id: string, field: string, revision: number, value: GuideValue | null, actor: string) {
  const json = value === null ? null : JSON.stringify(value);
  const statement = revision === 0
    ? db.prepare('INSERT INTO operator_guide_edits (value_json, editor, updated_at, operator_id, field, revision) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING')
      .bind(json, actor, new Date().toISOString(), id, field)
    : db.prepare('UPDATE operator_guide_edits SET value_json = ?, editor = ?, updated_at = ?, revision = revision + 1 WHERE operator_id = ? AND field = ? AND revision = ?')
      .bind(json, actor, new Date().toISOString(), id, field, revision);
  return (await statement.run()).meta.changes === 1;
}

export async function withOperatorGuides<P extends { operator: Operator }>(page: P): Promise<P> {
  const db = dashboardDatabase(dashboardEnv());
  if (!db || !page.operator.internalName) return page;
  const target = 'operator:' + page.operator.internalName;
  const [captions, placements, order] = await Promise.all([
    readGuideEdits(db, page.operator.internalName), readerVideoEdits(target), readerVideoOrder(target),
  ]);
  const operator = applyGuideEdits(page.operator, captions);
  if (!placements.length && !order?.length) return { ...page, operator };
  const guides = applyVideoEdits<EditorialGuideEntry>(operator.guides ?? [], placements, guide => guide.videoId,
    (value, source) => ({ ...source, videoId: value.videoId, label: value.title, creator: value.creator,
      startSeconds: value.startSeconds, editorialCaption: { label: value.title, creator: value.creator } }), order);
  return { ...page, operator: { ...operator, guides } };
}
