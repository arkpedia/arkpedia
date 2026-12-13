import type { RecordTextTerm } from './officialRecordText';
import { sourceHash } from './siteText';

export interface QuotedBadge {
  label: string;
  talentLabel: string | null;
  skillNumber?: number;
  sourceText: string | null;
}

/** The key must identify the actual quotation, not just a title or a translated
 * sentence. In particular, a new content release may change just one rank. */
export function quoteKey(badge: QuotedBadge) {
  return JSON.stringify([badge.label, badge.talentLabel, badge.skillNumber, badge.sourceText]);
}

/** A line belongs to its donor's existing draft source or native client path.
 * Control labels have no editable passage. */
export interface QuotedLine {
  value: string;
  path?: string;
  source?: string;
  links?: string;
  original?: boolean;
}

export interface QuotedEffect {
  title?: QuotedLine;
  lines?: QuotedLine[];
  separator?: string;
  /** The author's description is already a shared editorial message. */
  editorial?: boolean;
}

export interface QuoteBook {
  version: 1;
  lang: string;
  /** null denotes the combined, short directory of synergy contributors. */
  technique: string | null;
  owners: Record<string, { id: string; quotes: Record<string, QuotedEffect> }>;
  terms: Record<string, RecordTextTerm>;
  english?: Record<string, RecordTextTerm>;
}

export function quotePath(lang: string, technique: string | null) {
  return '/_operator-quotes/' + lang + '/' + (technique === null ? 'synergies' : sourceHash(technique)) + '.json';
}
