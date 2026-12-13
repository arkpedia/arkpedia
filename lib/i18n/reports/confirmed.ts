import type { D1Database } from '@cloudflare/workers-types';
import { readLanguage } from '../languageStore';
import { loadReviewSource } from '../review/server';
import type { TranslationRef } from '../review/model';
import { referenceFor } from '../review/types';
import { reportRefs } from './store';

// Never cache bindings, promises or unmoderated reports. Only previously
// confirmed exact identities are eligible, and the browser independently
// compares both source and wording on the visible instance before marking it.
const verified = new Map<string, { until: number; refs: TranslationRef[] }>();

export async function confirmedReports(db: D1Database, language: string) {
  const confirmed = await reportRefs(db, language, false);
  if (!confirmed.length) return [];
  const revision = (await readLanguage(db, language))?.textRevision;
  const cacheKey = JSON.stringify([language, revision, confirmed.map(({ document, key, version }) => [document, key, version])]);
  const hit = verified.get(cacheKey);
  if (hit && hit.until > Date.now()) return hit.refs;

  // One source read per affected document on a miss. No lookup per rendered
  // string, and a public submission alone never adds a lookup to this path.
  const documents = new Map<string, TranslationRef[]>();
  for (const ref of confirmed) {
    const rows = documents.get(ref.document) ?? [];
    rows.push(ref);
    documents.set(ref.document, rows);
  }
  const refs: TranslationRef[] = [];
  for (const [document, rows] of documents) {
    const keys = rows.length <= 90 ? rows.map(row => row.key) : undefined;
    const doc = await loadReviewSource(db, language, document, keys);
    if (!doc) continue;
    const values = new Map(doc.lines.map(line => [line.key, line]));
    for (const row of rows) {
      const line = values.get(row.key);
      if (line?.value && referenceFor(doc, line).version === row.version) refs.push(row);
    }
  }
  if (process.env.NODE_ENV === 'production' && cacheKey.length <= 64_000) {
    if (verified.size >= 16) verified.clear();
    verified.set(cacheKey, { until: Date.now() + 30_000, refs });
  }
  return refs;
}
