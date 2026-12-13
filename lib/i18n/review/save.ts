import type { D1Database } from '@cloudflare/workers-types';
import { guideDrafts } from '../guideDraftPacks';
import { translationProblem as guideProblem } from '../guideText';
import { currentMessages, readLanguage } from '../languageStore';
import { TRANSLATION_LIMIT } from '../languageModel';
import { readSiteText } from '../shippedSiteText';
import { sourceHash, translationProblem as messageProblem } from '../siteText';
import { starterEntries } from '../starterPacks';
import { moveLinks } from './game';
import { validDocument } from './model';
import { loadReviewSource, reviewLine } from './server';
import { sharedCandidate, type ReviewEntry, type ReviewSave } from './types';

export class ReviewError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const conflict = () => new ReviewError('This line changed. Reload the latest wording before saving.', 409);

export function validReviewSave(body: unknown): body is ReviewSave {
  const input = body as Partial<ReviewSave> | null;
  return !!input && typeof input.language === 'string' && typeof input.document === 'string' && validDocument(input.document)
    && typeof input.reviewed === 'boolean' && (input.value === null || (typeof input.value === 'string' && input.value.length <= 30_000))
    && Array.isArray(input.targets) && input.targets.length >= 1 && input.targets.length <= 32
    && input.targets.every(row => row && typeof row.key === 'string' && row.key.length <= 250
      && typeof row.stamp === 'string' && /^[a-z0-9]{1,11}$/.test(row.stamp))
    && new Set(input.targets.map(row => row.key)).size === input.targets.length
    && (input.targets.length === 1 || (input.document === 'site' && input.value !== null));
}

export function gameProblem(line: ReviewEntry, value: string, language: string) {
  const source = line.source ?? line.english;
  const words = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).sort().join('\n');
  const tokens = /\{[^{}]*\}/g;
  if (words(source, tokens) !== words(value, tokens)) return 'Keep the original placeholders.';
  const formatting = /<\/?[a-z@#$][^<>\n]*>/gi;
  // Compare the rendered baseline. English may use <Substitute> for a game
  // term where a translated draft has plain text, or use italics that the
  // supplied client wording lacks. Never permit adding tags to that wording.
  if (words(line.baseline ?? source, formatting) !== words(value, formatting)) return 'Keep the original formatting tags.';
  if (!['profile', 'files', 'voices', 'info', 'physicalExam', 'basicInfo'].includes(line.section)) {
    const numbers = /[+−-]?\d+(?:[.,]\d+)*(?:%|‰)?/g;
    const before = language === 'zh-TW' && line.baseline ? line.baseline : source;
    if (words(before, numbers) !== words(value, numbers)) return 'Keep game values, signs and percentages unchanged.';
  }
  if (line.specs?.some(spec => !moveLinks(spec, line.baseline ?? '', value, line.localTerms))) {
    return 'Keep the linked game terms exactly as shown, including repeated uses.';
  }
  return null;
}

function validate(document: string, line: ReviewEntry, value: string, language: string) {
  if (!value.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new ReviewError('Enter a translation.');
  const limit = line.maxLength ?? (document === 'site' ? TRANSLATION_LIMIT : 30_000);
  if (value.length > limit) throw new ReviewError('The translation can contain up to ' + limit + ' characters.');
  // Translating prose never grants permission to redirect its readers.
  const urls = (text: string) => (text.match(/https?:\/\/[^\s<>"'’)\]]+/gi) ?? []).sort().join('\n');
  if (urls(line.source ?? line.english) !== urls(value)) throw new ReviewError('Keep the original link destinations.');
  const problem = document === 'site' ? messageProblem(line.english, value)
    : document.startsWith('guide:') ? guideProblem(line.english, value)
      : document.startsWith('announcement:') ? null : gameProblem(line, value, language);
  if (problem) throw new ReviewError(problem);
}

interface Write {
  key: string;
  source: string;
  value: string;
  origin: 'ai' | 'manual';
  reviewed: boolean;
  previous: string | null;
}

/** The comparison and update share one SQL statement. A conflict in even one
 * secondary context aborts the entire group. D1 batches execute transactionally. */
export async function storeChanges(db: D1Database, language: string, document: string, rows: Write[], actor: string, remove = false) {
  const site = document === 'site';
  const table = site ? 'site_translations' : 'content_translations';
  const source = site ? 'source_hash' : 'source';
  const pk = site ? 'language, key' : 'language, document, key';
  const ids = site ? [language] : [language, document];
  const where = site ? 'language = ?' : 'language = ? AND document = ?';
  const at = new Date(Math.max(Date.now(), ...rows.map(row => (Date.parse(row.previous ?? '') || 0) + 1))).toISOString();
  const statement = remove
    ? db.prepare('DELETE FROM ' + table + ' WHERE ' + where + ' AND key = ? AND updated_at = ? RETURNING key')
      .bind(...ids, rows[0].key, rows[0].previous)
    : db.prepare([
      "WITH incoming AS MATERIALIZED (SELECT value AS row FROM json_each(?)),",
      "allowed AS MATERIALIZED (SELECT NOT EXISTS (SELECT 1 FROM incoming",
      "LEFT JOIN " + table + " AS old ON " + where + " AND old.key = json_extract(row, '$.key')",
      "WHERE old.updated_at IS NOT json_extract(row, '$.previous')) AS ok)",
      "INSERT INTO " + table + " (" + pk + ", " + source + ", value, origin, reviewed, editor, updated_at)",
      "SELECT " + (site ? "?" : "?, ?") + ", json_extract(row, '$.key'), json_extract(row, '$.source'),",
      "json_extract(row, '$.value'), json_extract(row, '$.origin'), json_extract(row, '$.reviewed'), ?, ?",
      "FROM incoming, allowed WHERE allowed.ok",
      "ON CONFLICT (" + pk + ") DO UPDATE SET " + source + " = excluded." + source + ",",
      "value = excluded.value, origin = excluded.origin, reviewed = excluded.reviewed,",
      "editor = excluded.editor, updated_at = excluded.updated_at RETURNING key",
    ].join(' ')).bind(JSON.stringify(rows), ...ids, ...ids, actor, at);
  const [written] = await db.batch([
    statement,
    db.prepare('UPDATE site_languages SET text_revision = text_revision + 1 WHERE code = ? AND changes() > 0').bind(language),
  ]);
  if (written.results.length !== rows.length) throw conflict();
}

async function restore(db: D1Database, language: string, document: string, key: string) {
  if (document === 'site') {
    const messages = await currentMessages(db, (await readSiteText()).messages);
    return (await starterEntries(language, messages.filter(item => item.key === key)))?.[key] ?? null;
  }
  if (document.startsWith('guide:')) return (await guideDrafts(language))?.[document.slice(6)]?.[key] ?? null;
  return null;
}

export async function saveReview(db: D1Database, change: ReviewSave, actor: string) {
  if (!validReviewSave(change)) throw new ReviewError('Check the selected translations.');
  const { language, document, targets, reviewed } = change;
  if (!await readLanguage(db, language)) throw conflict();
  const doc = await loadReviewSource(db, language, document, targets.map(row => row.key));
  if (!doc) throw conflict();
  const entries = targets.map(target => {
    const line = doc.lines.find(entry => entry.key === target.key);
    if (!line || reviewLine(line).stamp !== target.stamp) throw conflict();
    return line;
  });
  const selected = entries.map(reviewLine);
  if (selected.slice(1).some(line => !sharedCandidate(selected[0], line))) {
    throw new ReviewError('Only matching, unreviewed drafts can be changed together.');
  }
  const reset = change.value === null;
  if (reset && !entries[0].reset) throw conflict();
  const value = change.value ?? await restore(db, language, document, entries[0].key);
  const rows: Write[] = entries.map(line => {
    if (value !== null && value !== line.value) {
      validate(document, line, value, language);
      // Draft marks are keyed by the translated sentence. A new sentence must
      // never borrow an unrelated tooltip or remove a different line's links.
      if (line.key.startsWith('line:') && doc.lines.some(other =>
        other.key !== line.key && (other.value === value || other.baseline === value)
        && JSON.stringify(other.specs ?? []) !== JSON.stringify(line.specs ?? []))) {
        throw new ReviewError('That wording already carries different game links. Keep these lines distinct.');
      }
    }
    return {
      key: line.key, source: document === 'site' ? sourceHash(line.english) : line.source ?? line.english,
      value: value ?? '', reviewed: !reset && reviewed, previous: line.previousAt ?? null,
      origin: reset || (line.origin !== 'manual' && value === line.value) ? 'ai' : 'manual',
    };
  });
  await storeChanges(db, language, document, rows, actor, value === null);
}
