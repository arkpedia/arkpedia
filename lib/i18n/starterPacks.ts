import type { SiteMessage } from './catalogues';
import { editProblem, packVersion, type LanguagePack, type StoredTranslation, type TranslationEdit } from './languageModel';
import { sourceHash } from './siteText';
import { KNOWN_LANGUAGES, STARTER_LANGUAGES } from './languages';
import { readShippedFile } from '../content/shippedTable';

type ReadOptions = Parameters<typeof readShippedFile>[2];

/** The AI translation shipped for a language (lib/i18n/starter), or null where there is none.
 *  Read from disk, or on the Worker from its static files (public/_starter-packs, copied by
 *  scripts/build/ship-tables.mjs): never imported, so the packs, which grow with every area put
 *  on the text layer, stay out of handler.mjs and out of every page's own code. */
export async function starterPack(code: string, options?: ReadOptions): Promise<Record<string, string> | null> {
  if (!STARTER_LANGUAGES.includes(code)) return null;
  return readShippedFile<Record<string, string>>(`lib/i18n/starter/${code}.json`, `_starter-packs/${code}.json`, options);
}

/** The AI drafts of the written records' text (lib/i18n/recordEditorialText.ts) shipped for a
 *  language (lib/i18n/record-drafts), read like the packs (public/_record-drafts). Kept apart
 *  from the packs because a record's key holds a hash of its English: when the record changes,
 *  its old draft simply matches nothing, where a pack holds only messages the site has. Every
 *  starter language ships a file, empty where nothing is drafted. */
export async function recordDrafts(code: string, options?: ReadOptions): Promise<Record<string, string> | null> {
  if (!STARTER_LANGUAGES.includes(code)) return null;
  return readShippedFile<Record<string, string>>(`lib/i18n/record-drafts/${code}.json`, `_record-drafts/${code}.json`, options);
}

/** A starter pack as edits a new language is created with: AI text, unchecked. An entry the
 *  text layer no longer has, or that no longer fits its English, is left out. So is one whose
 *  English the owner changed (a menu renamed in Menu layout): the shipped text translates the
 *  built-in label, and stored against the new name it would read as a current translation of
 *  words it was never made from. That string stays missing, for a person. */
export async function starterEdits(code: string, messages: readonly SiteMessage[]): Promise<TranslationEdit[]> {
  const [pack, records] = await Promise.all([starterPack(code), recordDrafts(code)]);
  if (!pack && !records) return [];
  const known = new Map(messages.map(message => [message.key, message]));
  return Object.entries({ ...records, ...pack }).map(([key, value]): TranslationEdit => ({ key, value, reviewed: false, origin: 'ai' }))
    .filter(edit => known.has(edit.key) && !known.get(edit.key)!.renamed && !editProblem(known, edit));
}

/** A starter pack as an import: what "fill what is missing" lays under a language that already
 *  exists. Null where no AI translation is shipped for the language. */
export async function starterEntries(code: string, messages: readonly SiteMessage[]): Promise<Record<string, string> | null> {
  if (!STARTER_LANGUAGES.includes(code)) return null;
  return Object.fromEntries((await starterEdits(code, messages)).map(edit => [edit.key, edit.value!]));
}

/** A starter pack as a reader's pack, for a copy of the site with no account database (the
 *  review copy, CI, a developer's machine): a language can still be looked at there. */
export async function starterLanguagePack(code: string, messages: readonly SiteMessage[]): Promise<LanguagePack | null> {
  const edits = await starterEdits(code, messages);
  if (!edits.length) return null;
  return { lang: code, name: KNOWN_LANGUAGES.find(language => language.code === code)?.nativeName ?? code, version: `starter-${packVersion(0, messages)}`,
    messages: Object.fromEntries(edits.map(edit => [edit.key, edit.value!])) };
}

/** A small extract of the starter pack for existing AI translations, built alongside the
 * English catalogue. A revised term can reach a previously filled language without loading
 * its entire starter pack or overwriting an editor's changes in storage. */
export type OperatorLabelPack = Record<string, Pick<StoredTranslation, 'sourceHash' | 'value'> & { previous?: string[] }>;

export function currentOperatorLabels(rows: StoredTranslation[], pack: OperatorLabelPack): StoredTranslation[] {
  return rows.map(row => {
    if (row.origin !== 'ai' || row.reviewed) return row;
    const draft = pack[row.key];
    if (!draft || draft.sourceHash !== row.sourceHash || draft.value === row.value) return row;
    if (draft.previous && !draft.previous.includes(sourceHash(row.value))) return row;
    return { ...row, value: draft.value };
  });
}

export async function refreshOperatorLabels(code: string, rows: StoredTranslation[]): Promise<StoredTranslation[]> {
  if (!STARTER_LANGUAGES.includes(code) || !rows.some(row => row.origin === 'ai' && !row.reviewed)) return rows;
  const file = `_site-text/operator-labels-${code}.json`;
  const pack = await readShippedFile<OperatorLabelPack>(`public/${file}`, file).catch(() => null);
  return pack ? currentOperatorLabels(rows, pack) : rows;
}
