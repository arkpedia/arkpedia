import type { D1Database } from '@cloudflare/workers-types';
import type { ContentTranslation } from './guideText';
import type { GuideStoredLine } from './guideDrafts';

const ROW = 'key, source, value, origin, reviewed, editor, updated_at AS updatedAt';

/** True when content_translations is not in this database: migration 0044 has not run. */
export const contentTranslationsMissing = (error: unknown) => /no such table: (?:content_translations|site_languages)/i.test(String((error as Error)?.message ?? error));

/** One document's translations in one language, by key. */
export async function readContentTranslations(db: D1Database, language: string, document: string): Promise<ContentTranslation[]> {
  const { results } = await db.prepare(`SELECT ${ROW} FROM content_translations WHERE language = ? AND document = ? ORDER BY key`)
    .bind(language, document).all<Omit<ContentTranslation, 'reviewed'> & { reviewed: number }>();
  return results.map(row => ({ ...row, reviewed: row.reviewed === 1 }));
}

/** Translations for the exact documents a reader is already viewing. */
export async function readContentTranslationDocuments(db: D1Database, language: string, documents: readonly string[]): Promise<Map<string, ContentTranslation[]>> {
  const found = new Map<string, ContentTranslation[]>();
  for (let start = 0; start < documents.length; start += 50) {
    const group = documents.slice(start, start + 50);
    const { results } = await db.prepare(`SELECT document, ${ROW} FROM content_translations
      WHERE language = ? AND document IN (${group.map(() => '?').join(', ')})`)
      .bind(language, ...group).all<Omit<ContentTranslation, 'reviewed'> & { document: string; reviewed: number }>();
    for (const { document, reviewed, ...row } of results) {
      const rows = found.get(document) ?? [];
      rows.push({ ...row, reviewed: reviewed === 1 });
      found.set(document, rows);
    }
  }
  return found;
}

/** Stored lines per document prefix and language: what Admin's Languages view counts. */
export async function contentTranslationCounts(db: D1Database, prefix: string): Promise<Record<string, { stored: number; reviewed: number }>> {
  const { results } = await db.prepare(`SELECT language, COUNT(*) AS stored, SUM(reviewed) AS reviewed FROM content_translations WHERE document LIKE ? GROUP BY language`)
    .bind(`${prefix}%`).all<{ language: string; stored: number; reviewed: number | null }>();
  return Object.fromEntries(results.map(row => [row.language, { stored: row.stored, reviewed: row.reviewed ?? 0 }]));
}

/** Every guide line stored in one language, without its words: what the overview counts. */
export async function readGuideLineStates(db: D1Database, language: string): Promise<GuideStoredLine[]> {
  const { results } = await db.prepare(`SELECT document, key, origin, reviewed FROM content_translations WHERE language = ? AND document LIKE 'guide:%'`)
    .bind(language).all<Omit<GuideStoredLine, 'reviewed'> & { reviewed: number }>();
  return results.map(row => ({ ...row, reviewed: row.reviewed === 1 }));
}

/** A change to one line: a value stores it, null removes it. */
export interface ContentEdit { document: string; key: string; source: string; value: string | null; origin: 'ai' | 'manual'; reviewed: boolean }

/**
 * Stores edits under a language. `onlyNew` keeps whatever is stored already (what Fill does:
 * a translation that stands is never replaced by a draft). False when the language is not in
 * the list. Counts what was written.
 */
export async function saveContentTranslations(db: D1Database, language: string, edits: readonly ContentEdit[], actor: string, { onlyNew = false } = {}): Promise<number | null> {
  const exists = await db.prepare('SELECT code FROM site_languages WHERE code = ?').bind(language).first();
  if (!exists) return null;
  const at = new Date().toISOString();
  const statements = edits.map(edit => (edit.value === null
    ? db.prepare('DELETE FROM content_translations WHERE language = ? AND document = ? AND key = ? RETURNING key').bind(language, edit.document, edit.key)
    : db.prepare(`INSERT INTO content_translations (language, document, key, source, value, origin, reviewed, editor, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (language, document, key) DO ${onlyNew ? 'NOTHING' : `UPDATE SET source = excluded.source, value = excluded.value, origin = excluded.origin,
          reviewed = excluded.reviewed, editor = excluded.editor, updated_at = excluded.updated_at`} RETURNING key`)
      .bind(language, edit.document, edit.key, edit.source, edit.value, edit.origin, edit.reviewed ? 1 : 0, actor, at)));
  let written = 0;
  for (let start = 0; start < statements.length; start += 50) {
    for (const result of await db.batch(statements.slice(start, start + 50))) written += result.results.length;
  }
  return written;
}
