import { useContext, useEffect, useMemo, useState } from 'react';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { OPERATOR_DRAFT_LANGUAGES } from './operatorDraft';
import { linkedTextMarks, recordTextLanguage, type RecordTextMark, type RecordTextTerm } from './officialRecordText';
import { SiteTextContext } from './useSiteText';
import { quoteKey, quotePath, type QuoteBook, type QuotedBadge, type QuotedLine } from './quotedEffects';
import { amendTerms, draftKey, gameDocument, moveLinks, nativeKey, type GameChanges } from './review/game';
import type { TranslationIndex } from './review/index';
import { registerTerms, useRecordChanges } from './review/useRecordChanges';

export interface QuotedPassage {
  text: string;
  linked: { lang: string; marks: RecordTextMark[] };
  parts: { start: number; end: number; lang: string; bind?: (element: HTMLElement | null) => void }[];
}

const cache = new Map<string, Promise<QuoteBook | null>>();

/** One small book when a technique opens, or the shared native synergy book.
 * English and authored synergies have their existing operator draft files. */
export function useQuotedEffects(technique: string | null, enabled = true) {
  const { lang } = useContext(SiteTextContext);
  const supported = recordTextLanguage(lang) || (technique && (lang === 'en' || OPERATOR_DRAFT_LANGUAGES.includes(lang)));
  const url = enabled && supported ? quotePath(lang, technique) : null;
  const [book, setBook] = useState<QuoteBook | null>(null);
  useEffect(() => {
    if (!url) return;
    let active = true;
    let task = cache.get(url);
    if (!task) {
      task = fetchAsset(url).then(async response => {
        if (!response.ok) return null;
        const file = await response.json() as QuoteBook;
        return file?.version === 1 && file.lang === lang && file.technique === technique && file.owners && file.terms ? file : null;
      }).catch(() => null);
      if (cache.size >= 12) cache.delete(cache.keys().next().value!);
      cache.set(url, task);
    }
    task.then(found => {
      if (!found && cache.get(url) === task) cache.delete(url);
      if (active) setBook(found);
    });
    return () => { active = false; };
  }, [url, lang, technique]);
  return url && book?.lang === lang && book.technique === technique ? book : null;
}

/** Resolve the exact same document, key and version as the source operator.
 * A quoted client line is addressed by native path, a draft by English source.
 * Only the linked portion of each line is eligible for tooltip relocation. */
export function quoteLookup(book: QuoteBook, name: string, changes: GameChanges, index?: TranslationIndex) {
  const owner = Object.hasOwn(book.owners, name) ? book.owners[name] : null;
  if (!owner) return;
  const document = gameDocument(owner.id);
  const local = index?.language === book.lang ? index : undefined;
  const glossary = { terms: changes.glossary.length ? structuredClone(book.terms) : book.terms };
  if (local) registerTerms(local, book.terms, changes);
  amendTerms(glossary, changes.glossary);

  function line(part: QuotedLine) {
    const source = part.path ? part.value : part.source;
    if (!source) return { ...part, bind: undefined };
    const key = part.path ? nativeKey(part.path) : draftKey(source);
    const edit = changes.lines.find(row => row.key === key && row.source === source
      && (!row.linkedValue || row.linkedValue === part.value));
    const links = edit && part.links && moveLinks(part.links, part.value, edit.value, edit.localTerms);
    const current = edit && (!part.links || links) ? { ...part, value: edit.value, links: links || undefined, original: false } : part;
    const bind = local?.passageRef(document, key, source, current.original ? '' : current.value);
    return { ...current, bind };
  }

  return (badge: QuotedBadge) => {
    const record = owner.quotes[quoteKey(badge)];
    if (!record) return;
    const title = record.title && line(record.title);
    const parts = record.lines?.map(line) ?? [];
    const boundaries: QuotedPassage['parts'] = [];
    const marks: RecordTextMark[] = [];
    let text = '';
    let lang = book.lang;
    for (const part of parts) {
      if (text) text += record.separator ?? '\n';
      if (parts.length > 1) boundaries.push({
        start: text.length, end: text.length + part.value.length, lang: part.original ? 'en' : book.lang, bind: part.bind,
      });
      if (part.links) {
        const fallback = part.original && !part.source;
        if (fallback) lang = 'en';
        const terms: Record<string, RecordTextTerm> | undefined = fallback ? book.english : glossary.terms;
        const spans = linkedTextMarks({ links: { line: part.links }, terms }, () => part.value).get(part.value);
        for (const span of spans ?? []) marks.push({ ...span, start: text.length + span.start });
      }
      text += part.value;
    }
    return {
      label: title?.value ?? badge.label,
      labelLang: title?.original ? 'en' : book.lang,
      editorial: record.editorial,
      text,
      lang: parts.every(p => p.original) ? 'en' : book.lang,
      bind: parts.length === 1 ? parts[0].bind : undefined,
      parts: boundaries,
      linked: { lang, marks },
    };
  };
}

export function useQuotedOwner(book: QuoteBook | null, name: string) {
  const { index } = useContext(SiteTextContext);
  // Only records with saved amendments issue a request. Other donors (and
  // every language without amendments) need only the shared file above.
  const changes = useRecordChanges(book?.owners[name]?.id);
  return useMemo(() => book && quoteLookup(book, name, changes, index), [book, name, changes, index]);
}
