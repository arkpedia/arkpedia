import type { D1Database } from '@cloudflare/workers-types';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { canTranslate, type DashboardMember } from '@/lib/dashboard/access';
import { guideFields } from '@/lib/dashboard/operatorGuide';
import { readGuideEdits } from '@/lib/dashboard/operatorGuideStore';
import { operatorHref } from '@/lib/operators/operatorHref';
import type { Operator } from '@/lib/operators/operatorTypes';
import { readPublishedUpdates } from '@/lib/site-updates/store';
import { announcementDocument, announcementLines } from '@/lib/site-updates/translations';
import { currentGuideTranslations, guideDrafts, guideSources } from '../guideDraftPacks';
import { guideDocument, guideTranslationLines, type ContentTranslation } from '../guideText';
import { readContentTranslations } from '../guideTextStore';
import { LANGUAGE_CODE } from '../languages';
import { currentMessages, readLanguage, readLanguages, readTranslations } from '../languageStore';
import { textState } from '../languageModel';
import { readSiteText } from '../shippedSiteText';
import { sourceHash } from '../siteText';
import { glossarySource, operatorIndex, operatorSource } from './gameSource';
import { gameSection, moveLinks } from './game';
import { validDocument, validTranslationRef, type ReportSource, type TranslationRef } from './model';
import { referenceFor, type ReviewDocument, type ReviewEntry, type ReviewLine, type ReviewMenu, type ReviewSource } from './types';

export async function reviewMenu(db: D1Database, member: DashboardMember): Promise<ReviewMenu> {
  const [languages, operators, updates] = await Promise.all([readLanguages(db), operatorIndex(), readPublishedUpdates(db, false)]);
  return {
    languages: languages.filter(language => canTranslate(member, language.code))
      .map(({ code, name, nativeName, status }) => ({ code, name, nativeName, status })),
    admin: member.languages === null, operators,
    announcements: updates.map(({ id, title }) => ({ id, title })),
  };
}

async function siteSource(db: D1Database, language: string, keys?: string[], focus?: string): Promise<ReviewSource> {
  const { messages, features } = await readSiteText();
  const current = await currentMessages(db, messages);
  if (focus) {
    const source = current.find(row => row.key === focus);
    keys = source ? current.filter(row => row.english === source.english).map(row => row.key) : [];
  }
  const selected = keys && new Set(keys);
  const stored = await readTranslations(db, language, keys);
  const rows = new Map(stored.map(row => [row.key, row]));
  const lines: ReviewEntry[] = [];
  for (const message of current) {
    const { key, feature, english } = message;
    if (selected && !selected.has(key)) continue;
    const row = rows.get(key);
    const outdated = textState(message, row) === 'outdated';
    lines.push({
      key, english, section: feature, value: outdated ? '' : row?.value ?? '',
      origin: row?.origin ?? 'source', reviewed: !outdated && !!row?.reviewed,
      previousAt: row?.updatedAt, ...(outdated && { previous: row?.value }),
      ...(row && { reset: true }),
    });
  }
  return { document: 'site', language, title: 'Site text', sections: Object.fromEntries(features.map(x => [x.feature, x.title])), lines };
}

async function guideSource(db: D1Database, language: string, id: string): Promise<ReviewSource | null> {
  const operator = (await operatorIndex()).find(row => row.id === id);
  if (!operator) return null;
  const page = await readPublishedContentPageProps<{operator: Operator}>(operatorHref(operator.name, null));
  const lines: ReviewEntry[] = [];
  const add = (key: string, english: string, title: string) =>
    lines.push({ key, english, section: title, origin: 'source', reviewed: false, value: '' });
  if (page?.operator?.internalName === id) {
    const fields = guideFields(page.operator, await readGuideEdits(db, id));
    for (const { key, english, title } of guideTranslationLines(fields, [])) add(key, english, title);
  } else if (process.env.NODE_ENV !== 'production') {
    for (const [key, english] of Object.entries((await guideSources())[id] ?? {})) add(key, english, key.split(':')[0]);
  } else return null;
  return { language, document: guideDocument(id), title: operator.name + ' · Mastery', lines, href: operatorHref(operator.name, 'mastery') };
}

async function announcementSource(db: D1Database, language: string, id: string): Promise<ReviewSource | null> {
  // Unpublished draft content belongs only to the existing full Admin workflow.
  const update = (await readPublishedUpdates(db, false)).find(row => row.id === id);
  if (!update) return null;
  const lines: ReviewEntry[] = announcementLines(update, []).map(({ key, label, source, maxLength }) => ({
    key, section: label, english: source, value: '', reviewed: false, origin: 'source', maxLength,
  }));
  return { language, document: announcementDocument(id), title: update.title, lines, href: update.edition === 'endfield' ? '/endfield/whats-new' : '/whats-new' };
}

/** Adapters stop at the source. Reading saved words, filtering, review,
 * concurrency, reports, and saving are identical across sections. */
const sources: Record<string, (db: D1Database, language: string, id: string) => Promise<ReviewSource | null>> = {
  operator: (_, language, id) => operatorSource(language, id),
  glossary: (_, language) => glossarySource(language),
  guide: guideSource,
  announcement: announcementSource,
};

export function withStored(doc: ReviewSource, rows: ContentTranslation[]) {
  const byKey = new Map(rows.map(row => [row.key, row]));
  for (const line of doc.lines) {
    const row = byKey.get(line.key);
    if (!row) continue;
    byKey.delete(line.key);
    line.previousAt = row.updatedAt;
    line.reset = true;
    if (row.source !== (line.source ?? line.english)
        || line.specs?.some(spec => !moveLinks(spec, line.baseline ?? '', row.value, line.localTerms))) {
      line.previous = row.value;
      continue;
    }
    line.value = row.value;
    line.reviewed = row.reviewed;
    if (row.value !== line.baseline || line.origin !== 'client') line.origin = row.origin;
  }
  if (byKey.size) doc.earlier = [...byKey.values()].map(({ key, source, value }) => ({ key, source, value }));
  return doc;
}

export async function loadReviewSource(db: D1Database, language: string, document: string, keys?: string[], focus?: string) {
  if (!validDocument(document) || !LANGUAGE_CODE.test(language) || language === 'en') return null;
  if (document === 'site') return siteSource(db, language, keys, focus);
  const [kind, id] = document.split(':');
  const [source, stored] = await Promise.all([
    sources[kind](db, language, id), readContentTranslations(db, language, document),
  ]);
  if (!source) return null;
  const rows = kind === 'guide' ? currentGuideTranslations(language, id, stored, await guideDrafts(language)) : stored;
  return withStored(source, rows);
}

export function reviewLine(entry: ReviewEntry): ReviewLine {
  const { baseline, specs, localTerms, buffs, previousAt, ...line } = entry;
  const stamp = sourceHash(JSON.stringify([entry.key, entry.source, entry.english, entry.value, entry.reviewed, entry.origin,
    entry.previous, previousAt, baseline, specs, localTerms, buffs]));
  if (specs?.length && baseline) {
    const terms = new Map<string, { word: string; id: string }>();
    for (const span of specs.join(' ').split(' ')) {
      const [at, size, ...rest] = span.split(':');
      const id = rest.join(':');
      const word = localTerms?.[id] || baseline.slice(Number(at), Number(at) + Number(size));
      if (word && id) terms.set(id + '\n' + word, { word, id });
    }
    if (terms.size) return { ...line, stamp, linkedTerms: [...terms.values()] };
  }
  return { ...line, stamp };
}

export function reviewDocument(source: ReviewSource): ReviewDocument {
  return { ...source, lines: source.lines.map(reviewLine) };
}

export async function publicTranslationLanguage(db: D1Database, language: string, preview: boolean) {
  if (typeof language !== 'string' || !LANGUAGE_CODE.test(language) || language === 'en') return false;
  const status = (await readLanguage(db, language))?.status;
  return status === 'live' || (status === 'preview' && preview === true);
}

export async function resolvePublicTranslation(db: D1Database, ref: TranslationRef, preview: boolean): Promise<ReportSource | null> {
  if (!validTranslationRef(ref) || !await publicTranslationLanguage(db, ref.language, preview)) return null;
  const doc = await loadReviewSource(db, ref.language, ref.document, [ref.key]);
  const line = doc?.lines.find(row => row.key === ref.key);
  if (!doc || !line?.value || referenceFor(doc, line).version !== ref.version) return null;
  const section = doc.sections?.[line.section] ?? gameSection(line.section);
  return {
    english: line.english, value: line.value || line.source || line.english,
    context: [doc.title, section, line.label].filter(Boolean).join(' · '), ...(doc.href && { href: doc.href }),
  };
}
