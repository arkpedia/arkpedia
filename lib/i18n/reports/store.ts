import type { D1Database } from '@cloudflare/workers-types';
import type { ReportGroup, ReportPage, ReportSource, ReportState, TranslationRef } from '../review/model';

const day = 86_400_000;
const lifetime = 90 * day;
const receipts = 30 * day;
const pageSize = 25;
const identity = 'language = ? AND document = ? AND key = ? AND version = ?';
const fields = (ref: TranslationRef) => [ref.language, ref.document, ref.key, ref.version];

export function reportState(input: unknown): input is ReportState {
  return input === 'open' || input === 'confirmed' || input === 'dismissed' || input === 'resolved';
}

/** Writes are a transaction. A retry cannot create a second vote, change the
 * moderator's decision or push the item back to the top of the queue. Age
 * checks on reads take effect even during periods without cleanup traffic. */
export async function fileReport(db: D1Database, ref: TranslationRef, source: ReportSource, digest: string,
  suggestion?: string, now = Date.now()) {
  const key = fields(ref);
  const cutoff = now - lifetime;
  await db.batch([
    db.prepare('DELETE FROM translation_reports WHERE reported_at < ? AND ' + identity).bind(cutoff, ...key),
    db.prepare('DELETE FROM translation_reports WHERE id IN (SELECT id FROM translation_reports WHERE reported_at < ? LIMIT 4)').bind(cutoff),
    db.prepare('DELETE FROM translation_report_receipts WHERE rowid IN (SELECT rowid FROM translation_report_receipts WHERE received_at < ? LIMIT 32)')
      .bind(now - receipts),
    db.prepare(`INSERT INTO translation_reports
      (language, document, key, version, english, wording, context, href, revision, reported_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(language, document, key, version) DO NOTHING`)
      .bind(...key, source.english, source.value, source.context, source.href ?? null, now, now),
    db.prepare(`INSERT INTO translation_report_receipts (report_id, digest, received_at, suggestion)
      SELECT id, ?, ?, ? FROM translation_reports WHERE ${identity} AND report_count < 256
      ON CONFLICT(report_id, digest) DO UPDATE SET received_at = excluded.received_at, suggestion = excluded.suggestion
      WHERE received_at < ?`).bind(digest, now, suggestion ?? null, ...key, now - receipts),
    db.prepare(`UPDATE translation_reports SET reported_at = MAX(reported_at, ?), report_count = report_count + 1,
      revision = revision + 1 WHERE ${identity} AND changes() = 1`).bind(now, ...key),
  ]);
}

interface InboxRow extends TranslationRef {
  id: number;
  english: string;
  value: string;
  context: string;
  href: string | null;
  revision: number;
  state: ReportState;
  count: number;
  updatedAt: number;
  proposals: string;
}

/** A queue page includes the most frequently suggested wordings, never the
 * receipt identifiers. The index lookup only visits this one report's receipts. */
const inbox = `SELECT id, language, document, key, version, english, wording AS value, context, href,
  revision, state, report_count AS count, reported_at AS updatedAt,
  (SELECT json_group_array(suggestion) FROM (
    SELECT suggestion FROM translation_report_receipts WHERE report_id = r.id AND received_at >= ?
    AND suggestion IS NOT NULL GROUP BY suggestion ORDER BY COUNT(*) DESC, MAX(received_at) DESC, suggestion LIMIT 8
  )) AS proposals FROM translation_reports r WHERE reported_at >= ?`;

function group({ language, document, key, version, english, value, context, href, revision, state, count, updatedAt, proposals }: InboxRow): ReportGroup {
  return {
    ref: { language, document, key, version }, english, value, context, ...(href && { href }), revision, state, count, updatedAt,
    suggestions: JSON.parse(proposals),
  };
}

function exact(db: D1Database, ref: TranslationRef, now: number) {
  return db.prepare(inbox + ' AND ' + identity).bind(now - receipts, now - lifetime, ...fields(ref));
}

export async function reportDetail(db: D1Database, ref: TranslationRef, now = Date.now()): Promise<ReportPage> {
  const row = await exact(db, ref, now).first<InboxRow>();
  return { items: row ? [group(row)] : [], next: null };
}

export function pageCursor(input: unknown) {
  if (typeof input !== 'string' || !/^[1-9]\d{0,15}\.[1-9]\d{0,15}$/.test(input)) return null;
  const pair = input.split('.').map(Number);
  return pair.every(Number.isSafeInteger) ? pair : null;
}

export async function reportPage(db: D1Database, language: string, state: ReportState | 'all',
  before: number[] | null, now = Date.now()): Promise<ReportPage> {
  const page = db.prepare(inbox + ' AND language = ?' + (state === 'all' ? '' : ' AND state = ?') +
    (before ? ' AND (reported_at, id) < (?, ?)' : '') + ' ORDER BY reported_at DESC, id DESC LIMIT ?')
    .bind(now - receipts, now - lifetime, language, ...(state === 'all' ? [] : [state]), ...(before ?? []), pageSize + 1);
  const { results } = await page.all<InboxRow>();
  const tail = results[pageSize - 1];
  return {
    items: results.slice(0, pageSize).map(group),
    next: results.length > pageSize ? tail.updatedAt + '.' + tail.id : null,
  };
}

/** The reader never sees a count, a submission or even an unconfirmed key.
 * Exact versions let the reader also reject a stale result after a cache hit. */
export async function reportRefs(db: D1Database, language: string, pending: boolean, now = Date.now()) {
  const filter = pending ? "state IN ('open', 'confirmed')" : "state = 'confirmed'";
  const query = db.prepare(`SELECT language, document, key, version FROM translation_reports
    WHERE language = ? AND ${filter} AND reported_at >= ?`).bind(language, now - lifetime);
  return (await query.all<TranslationRef>()).results.map(({ language, document, key, version }) => ({ language, document, key, version }));
}

/** Resolving an old wording after the edit must still work. Confirming it
 * requires the language to be unchanged since the preceding source check. */
export async function moderateReport(db: D1Database, ref: TranslationRef, state: ReportState, revision: number,
  textRevision?: number, now = Date.now()): Promise<ReportGroup | null> {
  const current = state === 'confirmed' ? ' AND (SELECT text_revision FROM site_languages WHERE code = ?) = ?' : '';
  const update = db.prepare(`UPDATE translation_reports SET state = ?, revision = revision + 1
    WHERE ${identity} AND revision = ? AND reported_at >= ?${current} RETURNING id`)
    .bind(state, ...fields(ref), revision, now - lifetime, ...(state === 'confirmed' ? [ref.language, textRevision ?? -1] : []));
  const [changed, result] = await db.batch<InboxRow>([update, exact(db, ref, now)]);
  return changed.results.length && result.results.length ? group(result.results[0]) : null;
}
