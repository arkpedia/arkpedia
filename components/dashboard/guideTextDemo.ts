import type { GuideField } from '@/lib/dashboard/operatorGuide';
import { guideTranslationLines, translationProblem, type ContentTranslation, type GuideTranslationDocument } from '@/lib/i18n/guideText';
import { guideKeysInForce, guideTranslationStates, type GuideDraftFile, type GuideOverview } from '@/lib/i18n/guideDrafts';
import { STARTER_LANGUAGES } from '@/lib/i18n/languages';

const ACTOR = 'sample-editor';

/** A file of the shipped AI drafts, fetched from the site's static files (public/_guide-drafts,
 *  scripts/build/ship-tables.mjs): never imported, which would compile them into the server too. */
async function shipped<T>(file: string): Promise<T> {
  const response = await fetch(`/_guide-drafts/${file}`);
  if (!response.ok) throw new Error(`/_guide-drafts/${file}: HTTP ${response.status}`);
  return await response.json() as T;
}

/** A language's drafts, loaded only when a guide is opened in a language in Admin Preview. */
const bundled = async (code: string): Promise<GuideDraftFile | null> =>
  STARTER_LANGUAGES.includes(code) ? shipped<GuideDraftFile>(`${code}.json`) : null;

/**
 * Admin Preview's guide translations, kept in the tab and run on the server's rules
 * (api/dashboard/guide-text.ts): the same lines, the same refusals, Fill only where nothing
 * is stored. `guide` answers an operator's game id and its fields as the sample has them.
 */
export function createGuideTextDemo(guide: (name: string) => Promise<{ id: string; fields: GuideField[] } | null>, load = bundled) {
  const stored = new Map<string, ContentTranslation[]>();
  // The lines of each guide opened in this tab, edits included: the overview's lines in force there.
  const known = new Map<string, string[]>();
  const now = () => new Date().toISOString();

  async function overview(language: string): Promise<GuideOverview> {
    const [sources, names] = await Promise.all([shipped<GuideDraftFile>('sources.json'), shipped<Record<string, string>>('operators.json')]);
    const rows = [...stored].filter(([key]) => key.startsWith(`${language}:`)).flatMap(([key, lines]) =>
      lines.map(line => ({ document: `guide:${key.slice(language.length + 1)}`, key: line.key, origin: line.origin, reviewed: line.reviewed })));
    const states = guideTranslationStates(guideKeysInForce(sources, new Map(), known), rows);
    return { available: true, language, operators: [...states].flatMap(([id, state]) => (names[id] ? [{ name: names[id], ...state }] : [])) };
  }

  async function document(name: string, language: string): Promise<GuideTranslationDocument | null> {
    const found = await guide(name);
    if (!found) return null;
    const rows = stored.get(`${language}:${found.id}`) ?? [];
    const lines = guideTranslationLines(found.fields, rows);
    known.set(found.id, lines.map(line => line.key));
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
    if (init?.method !== 'POST' && body.view === 'overview') return Response.json(await overview(language));
    if (init?.method === 'POST' && body.action === 'fill' && body.operator === undefined) {
      // Every guide's drafts where nothing is stored, for the record's English (and the open guides' own).
      const [drafts, sources, names] = await Promise.all([load(language), shipped<GuideDraftFile>('sources.json'),
        shipped<Record<string, string>>('operators.json')]);
      let written = 0;
      for (const [id, keys] of guideKeysInForce(sources, new Map(), known)) {
        const rows = [...stored.get(`${language}:${id}`) ?? []];
        for (const key of keys) {
          const value = drafts?.[id]?.[key];
          const english = sources[id]?.[key];
          if (!value || english === undefined || rows.some(row => row.key === key)) continue;
          rows.push({ key, source: english, value, origin: 'ai', reviewed: false, editor: ACTOR, updatedAt: now() });
          written++;
        }
        if (names[id]) stored.set(`${language}:${id}`, rows);
      }
      return Response.json({ stored: written });
    }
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
