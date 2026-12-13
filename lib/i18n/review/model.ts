import { LANGUAGE_CODE } from '../languages';
import { sourceHash } from '../siteText';

/** The exact words someone read. A review alone does not change their identity.
 * Never include formatted values (account IDs, counts etc.) in a reference. */
export interface TranslationRef {
  language: string;
  document: string;
  key: string;
  version: string;
}

export function translationVersion(english: string, value: string): string {
  return sourceHash(english) + '.' + sourceHash(value);
}

export function validDocument(document: string) {
  return /^(?:site|glossary|operator:synergies|(?:operator|guide):char_[a-z0-9_]{1,76}|announcement:[a-z0-9-]{1,80})$/.test(document);
}

export function validTranslationRef(input: unknown): input is TranslationRef {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const { language, document, key, version } = input as Partial<TranslationRef>;
  return typeof language === 'string' && language !== 'en' && LANGUAGE_CODE.test(language)
    && typeof document === 'string' && validDocument(document)
    && typeof key === 'string' && key.length > 0 && key.length <= 250 && !/[\u0000-\u001f\u007f]/.test(key)
    && typeof version === 'string' && /^[0-9a-z]{1,11}\.[0-9a-z]{1,11}$/.test(version);
}

export function sameTranslation(a: TranslationRef, b: TranslationRef) {
  return a.language === b.language && a.document === b.document && a.key === b.key && a.version === b.version;
}

/** Only canonical, public words may accompany a report. The server resolves the
 * whole line from its reference. User selections and addresses are never sent. */
export interface ReportSource {
  english: string;
  value: string;
  context: string;
  href?: string;
}

export type ReportState = 'open' | 'confirmed' | 'dismissed' | 'resolved';

export interface ReportGroup extends ReportSource {
  ref: TranslationRef;
  state: ReportState;
  revision: number;
  count: number;
  suggestions: string[];
  /** Time of the latest report, in Unix milliseconds. */
  updatedAt: number;
}

export interface ReportPage { items: ReportGroup[]; next: string | null }
