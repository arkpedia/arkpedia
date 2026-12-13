import type { D1Database } from '@cloudflare/workers-types';
import { loadReviewSource } from './server';
import { validDocument } from './model';
import { moveLinks, type GameReplacement } from './game';
import type { ReviewEntry } from './types';

/** The site pack only advertises overridden documents, which lets an ordinary
 * unedited operator page keep fetching just its immutable game data. */
export async function changedRecords(db: D1Database, language: string) {
  try {
    const { results } = await db.prepare("SELECT DISTINCT document FROM content_translations WHERE language = ? AND (document = 'glossary' OR document GLOB 'operator:*')")
      .bind(language).all<{document: string}>();
    return results.map(({ document }) => document).filter(validDocument);
  } catch {
    // A pre-0044 database still has its published UI translations.
    return [];
  }
}

export function readerReplacements(lines: ReviewEntry[]): GameReplacement[] {
  const edits: GameReplacement[] = [];
  for (const line of lines) {
    if (!line.reset || line.previous !== undefined || !line.value || (line.value === line.baseline && !line.localTerms)) continue;
    if (line.specs?.some(spec => !moveLinks(spec, line.baseline ?? '', line.value, line.localTerms))) continue;
    edits.push({
      key: line.key, source: line.source ?? line.english, value: line.value,
      ...(line.localTerms && { localTerms: line.localTerms }),
      ...(line.buffs && { buffs: line.buffs }), ...(line.specs?.length && { linkedValue: line.baseline }),
    });
  }
  return edits;
}

export async function readOverrides(db: D1Database, language: string, document: string) {
  if (!validDocument(document) || (document !== 'glossary' && !document.startsWith('operator:'))) return null;
  // Do not read source assets for arbitrary or untouched records.
  const found = await db.prepare('SELECT 1 FROM content_translations WHERE language = ? AND document = ? LIMIT 1')
    .bind(language, document).first();
  if (!found) return [];
  const source = await loadReviewSource(db, language, document);
  return source ? readerReplacements(source.lines) : null;
}
