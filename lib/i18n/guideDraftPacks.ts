import type { D1Database } from '@cloudflare/workers-types';
import { guideDocument, type GuideLine } from './guideText';
import type { GuideDraftFile } from './guideDrafts';
import type { ContentEdit } from './guideTextStore';
import { STARTER_LANGUAGES } from './languages';
import { readShippedFile } from '../content/shippedTable';

/*
 * The AI drafts of the guides shipped with the app (lib/i18n/guide-drafts). Read from disk, or
 * on the Worker from its static files (public/_guide-drafts, copied by scripts/build/ship-tables.mjs):
 * never imported, so they stay out of handler.mjs and out of every page's own code. scripts/tests/test-guide-text.ts holds every draft
 * to the English it was made from (numbers kept, operators named), so a draft here fits.
 */

type ReadOptions = Parameters<typeof readShippedFile>[2];

const draftFile = (name: string, options?: ReadOptions) =>
  readShippedFile<GuideDraftFile>(`lib/i18n/guide-drafts/${name}`, `_guide-drafts/${name}`, options);

/** A starter language's drafts (every one ships them: test-guide-text.ts), or null for any other
 *  language. Throws when they cannot be read, so Admin says so rather than showing no drafts. */
export async function guideDrafts(lang: string, options?: ReadOptions): Promise<GuideDraftFile | null> {
  if (!STARTER_LANGUAGES.includes(lang)) return null;
  return draftFile(`${lang}.json`, options);
}

export async function guideSources(options?: ReadOptions): Promise<GuideDraftFile> {
  return draftFile('sources.json', options);
}

/** One operator's drafts for the lines it shows now: a draft of English it no longer shows is left out. */
export function draftEditsFor(drafts: GuideDraftFile | null, id: string, lines: readonly GuideLine[]): ContentEdit[] {
  const own = drafts?.[id];
  if (!own) return [];
  return lines.filter(line => typeof own[line.key] === 'string')
    .map(line => ({ document: guideDocument(id), key: line.key, source: line.english, value: own[line.key], origin: 'ai', reviewed: false }));
}

/** The mastery explanations Admin's guide editor has put in force, by operator id and field. */
export async function editedExplanations(db: D1Database): Promise<Map<string, Map<string, Set<string>>>> {
  const { results } = await db.prepare(`SELECT operator_id AS id, field, value_json AS json FROM operator_guide_edits
    WHERE value_json IS NOT NULL AND field NOT LIKE 'video:%'`).all<{ id: string; field: string; json: string }>();
  const edited = new Map<string, Map<string, Set<string>>>();
  for (const row of results) {
    let entries: { explanation?: string | null }[] = [];
    try { entries = (JSON.parse(row.json) as { entries?: typeof entries }).entries ?? []; } catch { /* an unreadable edit drafts nothing */ }
    const fields = edited.get(row.id) ?? new Map<string, Set<string>>();
    fields.set(row.field, new Set(entries.map(entry => entry.explanation?.trim()).filter((text): text is string => !!text)));
    edited.set(row.id, fields);
  }
  return edited;
}

/**
 * Every operator's drafts for the English in force: the record's, except a skill whose guide
 * was edited in Admin, where only a draft of English the edit still shows is kept.
 */
export function draftEditsForAll(drafts: GuideDraftFile | null, sources: GuideDraftFile, edited: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>): ContentEdit[] {
  const edits: ContentEdit[] = [];
  for (const [id, lines] of Object.entries(drafts ?? {})) {
    for (const [key, value] of Object.entries(lines)) {
      const english = sources[id]?.[key];
      const field = key.split(':')[0];
      const shown = edited.get(id)?.get(field);
      if (english === undefined || (shown && !shown.has(english))) continue;
      edits.push({ document: guideDocument(id), key, source: english, value, origin: 'ai', reviewed: false });
    }
  }
  return edits;
}
