import type { GuideField } from '@/lib/dashboard/operatorGuide';
import { guideTranslationLines, translationProblem, type ContentTranslation, type GuideTranslationDocument } from '@/lib/i18n/guideText';
import type { GuideDraftFile } from '@/lib/i18n/guideDrafts';
import { STARTER_LANGUAGES } from '@/lib/i18n/languages';

const ACTOR = 'sample-editor';

/** The shipped AI drafts, loaded only when a guide is opened in a language in Admin Preview. */
const bundled = async (code: string): Promise<GuideDraftFile | null> => {
  if (!STARTER_LANGUAGES.includes(code)) return null;
  try { return (await import(`@/lib/i18n/guide-drafts/${code}.json`)).default as GuideDraftFile; } catch { return null; }
};

/**
 * Admin Preview's guide translations, kept in the tab and run on the server's rules
 * (api/dashboard/guide-text.ts): the same lines, the same refusals, Fill only where nothing
 * is stored. `guide` answers an operator's game id and its fields as the sample has them.
 */
export function createGuideTextDemo(guide: (name: string) => Promise<{ id: string; fields: GuideField[] } | null>, load = bundled) {
  const stored = new Map<string, ContentTranslation[]>();
  const now = () => new Date().toISOString();

  async function document(name: string, language: string): Promise<GuideTranslationDocument | null> {
    const found = await guide(name);
    if (!found) return null;
    const rows = stored.get(`${language}:${found.id}`) ?? [];
    const lines = guideTranslationLines(found.fields, rows);
    const drafts = (await load(language))?.[found.id] ?? {};
    return {
      available: true, language, name, id: found.id, lines,
      earlier: rows.filter(row => !lines.some(line => line.key === row.key)),
      drafts: lines.filter(line => drafts[line.key] && !line.translation).length,
    };
  }

  return async (url: URL, init?: RequestInit): Promise<Response> => {
    const body = init?.method === 'POST' ? JSON.parse(String(init.body)) as Record<string, unknown> : Object.fromEntries(url.searchParams);
    const language = String(body.language ?? '');
    if (!language) return Response.json({ error: 'Choose a language.' }, { status: 400 });
    if (init?.method === 'POST' && body.action === 'fill' && body.operator === undefined) return Response.json({ stored: 0 });
    const doc = await document(String(body.operator ?? ''), language);
    if (!doc) return Response.json({ error: 'This operator has no published record.' }, { status: 404 });
    if (init?.method !== 'POST') return Response.json(doc);
    const key = `${language}:${doc.id}`;
    const rows = [...stored.get(key) ?? []];
    const put = (row: ContentTranslation) => { const at = rows.findIndex(each => each.key === row.key); if (at < 0) rows.push(row); else rows[at] = row; };
    let written = 0;
    if (body.action === 'fill') {
      const drafts = (await load(language))?.[doc.id] ?? {};
      for (const line of doc.lines) {
        if (line.translation || !drafts[line.key]) continue;
        put({ key: line.key, source: line.english, value: drafts[line.key], origin: 'ai', reviewed: false, editor: ACTOR, updatedAt: now() });
        written++;
      }
    } else {
      const refused: { key: string; problem: string }[] = [];
      for (const edit of body.edits as { key: string; value: string | null; reviewed: boolean }[]) {
        const line = doc.lines.find(row => row.key === edit.key);
        if (edit.value === null) {
          const at = rows.findIndex(row => row.key === edit.key);
          if (at >= 0) { rows.splice(at, 1); written++; }
          continue;
        }
        const problem = !line ? 'The guide no longer shows this English. Reload the guide.' : translationProblem(line.english, edit.value);
        if (problem || !line) { refused.push({ key: edit.key, problem: problem ?? '' }); continue; }
        const origin = line.translation?.origin === 'ai' && line.translation.value === edit.value ? 'ai' : 'manual';
        put({ key: line.key, source: line.english, value: edit.value, origin, reviewed: edit.reviewed, editor: ACTOR, updatedAt: now() });
        written++;
      }
      if (refused.length) return Response.json({ error: 'Some lines do not fit their English.', refused }, { status: 400 });
    }
    stored.set(key, rows);
    return Response.json({ ...await document(doc.name, language), stored: written });
  };
}
