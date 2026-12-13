import { completeNavigation, type NavigationLayout } from '@/lib/nav/navigationSettings';
import { navGroupKey, navItemKey } from '@/lib/nav/strings';
import type { SiteMessage } from './catalogues';
import type { GameTerms } from './gameTermCheck';
import { LANGUAGE_CODE } from './languages';
import { SOURCE_LANGUAGE, sourceHash, textKey, translationProblem } from './siteText';

/*
 * The rules of a site language, with no database in them: what state a translated message is
 * in, how far a language has come, what a reader's pack may carry and whether an edit can be
 * stored. The account database (languageStore.ts) and Admin's sample both run on these.
 */

/** Hidden: only Admin sees it. Preview: opens for whoever has the link Admin gives.
 *  Live: offered to every reader in Settings. */
export type LanguageStatus = 'hidden' | 'preview' | 'live';
export const LANGUAGE_STATUSES: readonly LanguageStatus[] = ['hidden', 'preview', 'live'];

export interface SiteLanguage {
  code: string;
  name: string;
  nativeName: string;
  status: LanguageStatus;
  position: number;
  revision: number;
  textRevision: number;
  editor: string | null;
  updatedAt: string;
}

export interface StoredTranslation {
  key: string;
  value: string;
  /** The hash of the English this was translated from. */
  sourceHash: string;
  /** How the text came to be: written by an AI, or typed or imported by a person. */
  origin: 'ai' | 'manual';
  /** A person has read it against the English and let it stand. */
  reviewed: boolean;
  editor: string | null;
  updatedAt: string;
}

/**
 * Where one message stands in one language.
 * missing: nothing stored. outdated: the English changed after it was translated, so readers
 * get the English until someone looks again. unchecked: translated, not yet read by a person.
 * reviewed: translated and checked.
 */
export type TextState = 'missing' | 'outdated' | 'unchecked' | 'reviewed';

export function textState(message: Pick<SiteMessage, 'hash'>, row: Pick<StoredTranslation, 'sourceHash' | 'reviewed'> | undefined): TextState {
  if (!row) return 'missing';
  if (row.sourceHash !== message.hash) return 'outdated';
  return row.reviewed ? 'reviewed' : 'unchecked';
}

export type LanguageProgress = Record<TextState, number> & { total: number };
const noProgress = (): LanguageProgress => ({ total: 0, missing: 0, outdated: 0, unchecked: 0, reviewed: 0 });

/** How far a language has come, over the whole text layer and per feature. */
export function languageProgress(messages: readonly SiteMessage[], rows: readonly StoredTranslation[]): LanguageProgress & { byFeature: Record<string, LanguageProgress> } {
  const stored = new Map(rows.map(row => [row.key, row]));
  const all = noProgress();
  const byFeature: Record<string, LanguageProgress> = {};
  for (const message of messages) {
    const state = textState(message, stored.get(message.key));
    const feature = (byFeature[message.feature] ??= noProgress());
    for (const tally of [all, feature]) { tally.total++; tally[state]++; }
  }
  return { ...all, byFeature };
}

/** The share of a language a reader would see translated: checked or not, but current. */
export const translatedShare = (progress: LanguageProgress) => (progress.total ? (progress.reviewed + progress.unchecked) / progress.total : 0);

/** The messages as they stand now. A menu name or destination the owner renamed in Menu
 *  layout is the English a translation is held against, not the built-in label, and is marked
 *  `renamed`. `builtIn` is the catalogues' own: siteMessages() where the catalogues are
 *  imported, readSiteText() in an API route (lib/i18n/shippedSiteText.ts). */
export function effectiveMessages(builtIn: readonly SiteMessage[], navigation: NavigationLayout | null): SiteMessage[] {
  const messages = [...builtIn];
  if (!navigation) return messages;
  const layout = completeNavigation(navigation);
  const renamed = new Map<string, string>([
    ...layout.groups.map(group => [textKey('nav', navGroupKey(group.id)), group.label] as const),
    ...layout.items.map(item => [textKey('nav', navItemKey(item.href)), item.label] as const),
  ]);
  return messages.map(message => {
    const english = renamed.get(message.key);
    return english === undefined || english === message.english ? message : { ...message, english, hash: sourceHash(english), renamed: true as const };
  });
}

/** What a reader is sent: every stored translation whose English still stands. */
export function readerPack(messages: readonly SiteMessage[], rows: readonly StoredTranslation[]): Record<string, string> {
  const hashes = new Map(messages.map(message => [message.key, message.hash]));
  return Object.fromEntries(rows.filter(row => hashes.get(row.key) === row.sourceHash).map(row => [row.key, row.value]));
}

/** What changes when the pack a reader holds is no longer the one to show: the language's
 *  translations, the English they are held against, or the menu's names. */
export function packVersion(textRevision: number, messages: readonly SiteMessage[]): string {
  return packVersions(messages)(textRevision);
}

/** All offered languages share the same English text within one discovery request. */
export function packVersions(messages: readonly SiteMessage[]) {
  const fingerprint = sourceHash(messages.map(message => message.hash).join(' '));
  // Refresh the cached terminology and restore spacing on joined messages.
  return (textRevision: number) => `3-${textRevision}-${fingerprint}`;
}

export const TRANSLATION_LIMIT = 2000;
/** One change to a language's text. `value: null` removes the translation. */
export interface TranslationEdit {
  key: string;
  value: string | null;
  reviewed: boolean;
  origin: 'ai' | 'manual';
}

/** Why an edit cannot be stored, or null. The same check runs as an editor types, on save and
 *  on import. */
export function editProblem(messages: ReadonlyMap<string, SiteMessage>, edit: TranslationEdit): string | null {
  const message = messages.get(edit.key);
  if (!message) return 'This message is not on the text layer.';
  if (edit.value === null) return null;
  if (typeof edit.value !== 'string' || !edit.value.trim()) return 'A translation cannot be empty. Remove it instead.';
  if (edit.value.length > TRANSLATION_LIMIT) return `A translation holds at most ${TRANSLATION_LIMIT} characters.`;
  return translationProblem(message.english, edit.value);
}

export function validLanguage(value: unknown): value is Pick<SiteLanguage, 'code' | 'name' | 'nativeName'> {
  const { code, name, nativeName } = (value ?? {}) as Record<string, unknown>;
  const label = (text: unknown) => typeof text === 'string' && text === text.trim() && text.length > 0 && text.length <= 60 && !/[\x00-\x1f\x7f]/.test(text);
  return typeof code === 'string' && LANGUAGE_CODE.test(code) && code !== SOURCE_LANGUAGE && label(name) && label(nativeName);
}

/** A live language as a reader's browser is told of it. */
export interface LiveLanguage { code: string; name: string; version: string }
/** A language's text as a reader's browser is sent it. */
export interface LanguagePack { lang: string; name: string; version: string; messages: Record<string, string>; changedRecords?: string[]; reporting?: boolean }

/* What Admin's Languages view is sent, and how an editor's changes become stored edits. */

export interface LanguageSummary extends SiteLanguage { progress: ReturnType<typeof languageProgress> }
export interface LanguagesAnswer {
  /** False where the language tables are not in the database yet. */
  available: boolean;
  /** How many messages are on the text layer, and so can be translated at all. */
  messages: number;
  /** About how many strings are still written into the site's code, out of any language's reach. */
  inline: number;
  /** Where that text is, by part of the site, most first. */
  areas: { area: string; count: number }[];
  features: { feature: string; title: string }[];
  languages: LanguageSummary[];
}
export interface LanguageRow {
  key: string;
  feature: string;
  english: string;
  value: string | null;
  state: TextState;
  origin: 'ai' | 'manual' | null;
  editor: string | null;
  updatedAt: string | null;
}
/** `aiFill`: how many messages "Fill from the AI translation" would add or replace now. The
 *  shipped AI packs may lag the English, so a language can lack text no pack has yet: Admin
 *  offers the action only while it would do something. */
/** One language in the editor. `glossary` is the game's words for its terms in this language
 *  (languageGlossary), which the editor checks each translation against as a note; null where
 *  the language has none or the data holds no glossary yet. */
export interface LanguageDetail { language: LanguageSummary; rows: LanguageRow[]; aiFill: number; glossary: GameTerms | null }

/** What a fill from a shipped AI pack would write: none where no pack is shipped. */
export const aiFillCount = (messages: readonly SiteMessage[], stored: readonly StoredTranslation[], entries: Readonly<Record<string, unknown>> | null): number =>
  (entries ? plannedImport(messages, stored, entries, 'ai').edits.length : 0);

export const languageSummary = (language: SiteLanguage, messages: readonly SiteMessage[], rows: readonly StoredTranslation[]): LanguageSummary =>
  ({ ...language, progress: languageProgress(messages, rows) });

export function languageRows(messages: readonly SiteMessage[], rows: readonly StoredTranslation[]): LanguageRow[] {
  const stored = new Map(rows.map(row => [row.key, row]));
  return messages.map(message => {
    const row = stored.get(message.key);
    return { key: message.key, feature: message.feature, english: message.english, value: row?.value ?? null, state: textState(message, row),
      origin: row?.origin ?? null, editor: row?.editor ?? null, updatedAt: row?.updatedAt ?? null };
  });
}

export interface Refusal { key: string; problem: string }
/** What an editor sends for one message: the text (null removes it) and whether it is checked. */
export interface IncomingEdit { key: string; value: string | null; reviewed: boolean }

/**
 * An editor's changes as edits to store. Text left as it was keeps how it came to be, so
 * ticking an AI translation as checked does not make it hand-written; changed text is the
 * editor's own. An edit that cannot stand for its English is refused, and the rest go on.
 */
export function plannedEdits(messages: readonly SiteMessage[], stored: readonly StoredTranslation[], incoming: readonly IncomingEdit[]): { edits: TranslationEdit[]; refused: Refusal[] } {
  const known = new Map(messages.map(message => [message.key, message]));
  const before = new Map(stored.map(row => [row.key, row]));
  const edits: TranslationEdit[] = [];
  const refused: Refusal[] = [];
  for (const { key, value, reviewed } of incoming) {
    const kept = before.get(key);
    const edit: TranslationEdit = { key, value, reviewed: !!reviewed, origin: kept && kept.value === value ? kept.origin : 'manual' };
    const problem = editProblem(known, edit);
    if (problem) refused.push({ key, problem });
    else if (value !== null || kept) edits.push(edit);
  }
  return { edits, refused };
}

/** A leading or trailing space on a sentence fragment or list separator is
 * part of its text. Continue trimming the ordinary standalone labels. */
export function translationValue(english: string | undefined, raw: string): string {
  if (!raw.trim()) return '';
  return english && english !== english.trim() ? raw : raw.trim();
}

/** How imported text is filed: as AI text still to be checked, or as text a person vouches for. */
export type ImportAs = 'ai' | 'reviewed';

/**
 * A file of translations as edits to store. AI text only fills what is missing or outdated:
 * it never replaces a translation that stands, checked or not. Text imported as reviewed
 * replaces whatever is there.
 */
export function plannedImport(messages: readonly SiteMessage[], stored: readonly StoredTranslation[], entries: Readonly<Record<string, unknown>>, as: ImportAs): { edits: TranslationEdit[]; refused: Refusal[]; kept: number } {
  const known = new Map(messages.map(message => [message.key, message]));
  const before = new Map(stored.map(row => [row.key, row]));
  const edits: TranslationEdit[] = [];
  const refused: Refusal[] = [];
  let kept = 0;
  for (const [key, raw] of Object.entries(entries)) {
    const message = known.get(key);
    const value = typeof raw === 'string' ? translationValue(message?.english, raw) : '';
    if (as === 'ai' && message && before.has(key) && textState(message, before.get(key)) !== 'outdated') { kept++; continue; }
    const edit: TranslationEdit = { key, value, reviewed: as === 'reviewed', origin: as === 'ai' ? 'ai' : 'manual' };
    const problem = typeof raw !== 'string' ? 'A translation is text.' : editProblem(known, edit);
    if (problem) refused.push({ key, problem });
    else edits.push(edit);
  }
  return { edits, refused, kept };
}

/** Stored translations after edits, for a store that is a plain list (Admin's sample, tests). */
export function applyEdits(stored: readonly StoredTranslation[], edits: readonly TranslationEdit[], hashes: ReadonlyMap<string, string>, editor: string, at: string): StoredTranslation[] {
  const rows = new Map(stored.map(row => [row.key, row]));
  for (const edit of edits) {
    if (edit.value === null) rows.delete(edit.key);
    else rows.set(edit.key, { key: edit.key, value: edit.value, sourceHash: hashes.get(edit.key)!, origin: edit.origin, reviewed: edit.reviewed, editor, updatedAt: at });
  }
  return [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
}
