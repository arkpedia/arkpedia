import type { D1Database } from '@cloudflare/workers-types';
import type { ApiMetrics } from '@/lib/server/apiMetrics';
import { readNavigation } from '@/lib/nav/navigationStore';
import type { NavigationSettings } from '@/lib/nav/navigationSettings';
import { cachedCampaignSettings } from '@/lib/dashboard/campaignStore';
import { offlineEditorialId, recordEditorialMessage, sponsorEditorialMessages } from './recordEditorialText';
import { readPublishedOfflineEvents } from '@/lib/offline-events/store';
import type { SiteMessage } from './catalogues';
import { refreshOperatorLabels } from './starterPacks';
import { readSiteText } from './shippedSiteText';
import { effectiveMessages, packVersion, packVersions, readerPack, type LanguagePack, type LanguageStatus, type LiveLanguage, type SiteLanguage, type StoredTranslation, type TranslationEdit } from './languageModel';

const LANGUAGE = 'code, name, native_name AS nativeName, status, position, revision, text_revision AS textRevision, editor, updated_at AS updatedAt';
const TRANSLATION = 'key, value, source_hash AS sourceHash, origin, reviewed, editor, updated_at AS updatedAt';

/** True when the language tables are not in this database: migration 0043 has not run. */
export const languagesMissing = (error: unknown) => /no such table: site_(?:languages|translations)/i.test(String((error as Error)?.message ?? error));

export async function readLanguages(db: D1Database): Promise<SiteLanguage[]> {
  const { results } = await db.prepare(`SELECT ${LANGUAGE} FROM site_languages ORDER BY position, code`).all<SiteLanguage>();
  return results;
}

export async function readLanguage(db: D1Database, code: string): Promise<SiteLanguage | null> {
  return db.prepare(`SELECT ${LANGUAGE} FROM site_languages WHERE code = ?`).bind(code).first<SiteLanguage>();
}

export async function readTranslations(db: D1Database, code: string, keys?: readonly string[]): Promise<StoredTranslation[]> {
  if (keys && !keys.length) return [];
  const selected = keys ? ' AND key IN (SELECT value FROM json_each(?))' : '';
  const { results } = await db.prepare(`SELECT ${TRANSLATION} FROM site_translations WHERE language = ?${selected} ORDER BY key`)
    .bind(code, ...(keys ? [JSON.stringify(keys)] : [])).all<Omit<StoredTranslation, 'reviewed'> & { reviewed: number }>();
  return refreshOperatorLabels(code, results.map(row => ({ ...row, reviewed: row.reviewed === 1 })));
}

/** Every language's stored translations in one read: what the languages list counts from. */
export async function readAllTranslations(db: D1Database): Promise<Map<string, StoredTranslation[]>> {
  const { results } = await db.prepare(`SELECT language, ${TRANSLATION} FROM site_translations ORDER BY language, key`)
    .all<Omit<StoredTranslation, 'reviewed'> & { reviewed: number; language: string }>();
  const byLanguage = new Map<string, StoredTranslation[]>();
  for (const { language, ...row } of results) {
    const rows = byLanguage.get(language) ?? [];
    rows.push({ ...row, reviewed: row.reviewed === 1 });
    byLanguage.set(language, rows);
  }
  return byLanguage;
}

/** The messages as they stand, with the owner's menu names where Menu layout renamed them.
 *  `builtIn`: see effectiveMessages (lib/i18n/languageModel.ts). */
export async function currentMessages(db: D1Database, builtIn: readonly SiteMessage[], menu?: Promise<NavigationSettings | null>): Promise<SiteMessage[]> {
  const [navigation, campaigns, offline] = await Promise.all([
    menu ?? readNavigation(db).catch(() => null),
    cachedCampaignSettings(db).catch(() => null),
    readPublishedOfflineEvents(db).catch(() => []),
  ]);
  const edited = [
    ...sponsorEditorialMessages(campaigns?.edits.flatMap(edit => edit.campaign ? [edit.campaign] : []) ?? []),
    ...offline.flatMap(event => recordEditorialMessage('record-community-events', offlineEditorialId(event), 'title', event.name)),
  ];
  const messages = effectiveMessages(builtIn, navigation?.revision ? navigation.layout : null);
  const known = new Set(messages.map(row => row.key));
  for (const row of edited.sort((a, b) => a.key.localeCompare(b.key, 'en'))) {
    if (!known.has(row.key)) { messages.push(row); known.add(row.key); }
  }
  return messages;
}

const upsert = (db: D1Database, code: string, edit: TranslationEdit, hash: string, actor: string, at: string) => (edit.value === null
  ? db.prepare('DELETE FROM site_translations WHERE language = ? AND key = ?').bind(code, edit.key)
  : db.prepare(`INSERT INTO site_translations (language, key, value, source_hash, origin, reviewed, editor, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (language, key) DO UPDATE SET value = excluded.value, source_hash = excluded.source_hash, origin = excluded.origin,
        reviewed = excluded.reviewed, editor = excluded.editor, updated_at = excluded.updated_at`)
    .bind(code, edit.key, edit.value, hash, edit.origin, edit.reviewed ? 1 : 0, actor, at));

/** Adds a language, hidden, at the end of the list. `starter` is its first text, each entry
 *  stored as AI text nobody has checked. Null when the code is taken. */
export async function addLanguage(db: D1Database, language: Pick<SiteLanguage, 'code' | 'name' | 'nativeName'>, actor: string,
  starter: readonly TranslationEdit[], hashes: ReadonlyMap<string, string>): Promise<SiteLanguage | null> {
  const at = new Date().toISOString();
  const [created] = await db.batch([
    db.prepare(`INSERT INTO site_languages (code, name, native_name, status, position, text_revision, editor, updated_at)
      VALUES (?, ?, ?, 'hidden', (SELECT COALESCE(MAX(position), 0) + 1 FROM site_languages), ?, ?, ?) ON CONFLICT (code) DO NOTHING RETURNING code`)
      .bind(language.code, language.name, language.nativeName, starter.length ? 1 : 0, actor, at),
  ]);
  if (!created.results.length) return null;
  // Its text goes in after the row exists: a batch is one transaction, and the insert above
  // must be seen to have made the language before anything is filed under it.
  for (let start = 0; start < starter.length; start += 50) {
    await db.batch(starter.slice(start, start + 50).map(edit => upsert(db, language.code, edit, hashes.get(edit.key)!, actor, at)));
  }
  return readLanguage(db, language.code);
}

/** Renames a language, moves it or changes who can read it. Null when another editor saved first. */
export async function updateLanguage(db: D1Database, language: Pick<SiteLanguage, 'code' | 'name' | 'nativeName' | 'status' | 'position' | 'revision'>, actor: string): Promise<SiteLanguage | null> {
  return db.prepare(`UPDATE site_languages SET name = ?, native_name = ?, status = ?, position = ?, revision = revision + 1, editor = ?, updated_at = ?
    WHERE code = ? AND revision = ? RETURNING ${LANGUAGE}`)
    .bind(language.name, language.nativeName, language.status, language.position, actor, new Date().toISOString(), language.code, language.revision)
    .first<SiteLanguage>();
}

/** Removes a language and every translation filed under it. False when another editor saved first. */
export async function removeLanguage(db: D1Database, code: string, revision: number): Promise<boolean> {
  const [, removed] = await db.batch([
    db.prepare('DELETE FROM site_translations WHERE language = ? AND EXISTS (SELECT 1 FROM site_languages WHERE code = ? AND revision = ?)').bind(code, code, revision),
    db.prepare('DELETE FROM site_languages WHERE code = ? AND revision = ? RETURNING code').bind(code, revision),
  ]);
  return removed.results.length > 0;
}

/** Stores checked edits to one language's text and counts the change, so readers' stored
 *  copies are known to be old. */
export async function saveTranslations(db: D1Database, code: string, edits: readonly TranslationEdit[], hashes: ReadonlyMap<string, string>, actor: string): Promise<SiteLanguage | null> {
  const at = new Date().toISOString();
  if (!await readLanguage(db, code)) return null;
  const counted = db.prepare(`UPDATE site_languages SET text_revision = text_revision + 1, editor = ?, updated_at = ? WHERE code = ? RETURNING ${LANGUAGE}`).bind(actor, at, code);
  const statements = [...edits.map(edit => upsert(db, code, edit, hashes.get(edit.key)!, actor, at)), counted];
  // The count rides in the last batch, with the last of the text it counts.
  let last: Awaited<ReturnType<D1Database['batch']>> = [];
  for (let start = 0; start < statements.length; start += 50) last = await db.batch(statements.slice(start, start + 50));
  return (last.at(-1)?.results[0] as SiteLanguage | undefined) ?? null;
}

/** The languages every reader is offered. Never throws: a database without the tables, or
 *  one that cannot be read, offers none, and the site stays English. */
export async function readLiveLanguages(db: D1Database | null | undefined, menu?: Promise<NavigationSettings | null>, metric?: ApiMetrics): Promise<LiveLanguage[]> {
  if (!db) return [];
  try {
    const { results: live } = await db.prepare(`SELECT code, native_name AS name, text_revision AS textRevision
      FROM site_languages WHERE status = 'live' ORDER BY position, code`).all<{ code: string; name: string; textRevision: number }>();
    if (!live.length) return [];
    const version = packVersions(await currentMessages(db, (await readSiteText()).messages, menu));
    return live.map(language => ({ code: language.code, name: language.name, version: version(language.textRevision) }));
  } catch (error) {
    metric?.failed(error, 'd1.languages');
    return [];
  }
}

/** Unavailable languages and unconfigured tables return null. Propagate service
 * failures so a temporary outage does not look like a withdrawn language. */
export async function readLanguagePack(db: D1Database, code: string, allow: readonly LanguageStatus[]): Promise<LanguagePack | null> {
  try {
    const language = await readLanguage(db, code);
    if (!language || !allow.includes(language.status)) return null;
    const messages = await currentMessages(db, (await readSiteText()).messages);
    return { lang: language.code, name: language.nativeName, version: packVersion(language.textRevision, messages), messages: readerPack(messages, await readTranslations(db, code)) };
  } catch (error) {
    if (languagesMissing(error)) return null;
    throw error;
  }
}
