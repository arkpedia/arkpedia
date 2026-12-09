import { siteMessages, type SiteMessage } from './catalogues';
import { editProblem, packVersion, type LanguagePack, type TranslationEdit } from './languageModel';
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

/** A starter pack as edits a new language is created with: AI text, unchecked. An entry the
 *  text layer no longer has, or that no longer fits its English, is left out. So is one whose
 *  English the owner changed (a menu renamed in Menu layout): the shipped text translates the
 *  built-in label, and stored against the new name it would read as a current translation of
 *  words it was never made from. That string stays missing, for a person. */
export async function starterEdits(code: string, messages: readonly SiteMessage[]): Promise<TranslationEdit[]> {
  const pack = await starterPack(code);
  if (!pack) return [];
  const known = new Map(messages.map(message => [message.key, message]));
  const shipped = new Map(siteMessages().map(message => [message.key, message.hash]));
  return Object.entries(pack).map(([key, value]): TranslationEdit => ({ key, value, reviewed: false, origin: 'ai' }))
    .filter(edit => known.get(edit.key)?.hash === shipped.get(edit.key) && !editProblem(known, edit));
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
