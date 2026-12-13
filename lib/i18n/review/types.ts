import type { LanguageStatus } from '../languageModel';
import type { OperatorIndexEntry } from './game';
import { translationVersion, type TranslationRef } from './model';

export type SourceKind = 'site' | 'operator' | 'guide' | 'announcement' | 'glossary';
export type ReviewOrigin = 'client' | 'ai' | 'manual' | 'source';
export interface LanguageAccess { code: string; name: string; nativeName: string; status: LanguageStatus }
export interface ReviewMenu {
  languages: LanguageAccess[];
  admin: boolean;
  operators: OperatorIndexEntry[];
  announcements: { id: string; title: string }[];
}
export interface ReviewLine {
  key: string;
  section: string;
  label?: string;
  /** The English reference, or source record when English does not exist. */
  english: string;
  /** Where supplied, edits apply only to this exact native or glossary wording. */
  source?: string;
  value: string;
  origin: ReviewOrigin;
  reviewed: boolean;
  /** Optimistic save guard. Unlike a public report, this also covers review state. */
  stamp: string;
  previous?: string;
  uses?: string[];
  locked?: string[];
  linkedTerms?: { word: string; id: string }[];
  reset?: boolean;
  maxLength?: number;
}
export interface ReviewDocument {
  language: string;
  document: string;
  title: string;
  lines: ReviewLine[];
  href?: string;
  sections?: Record<string, string>;
  /** Stored overrides whose exact source is no longer present. */
  earlier?: { key: string; source: string; value: string }[];
}
export interface ReviewEntry extends Omit<ReviewLine, 'stamp'> {
  /** Server-only link positions and update preconditions. */
  specs?: string[];
  /** A missing translation may still carry English spans and localized tooltip names. */
  localTerms?: Record<string, string>;
  baseline?: string;
  buffs?: string[];
  previousAt?: string | null;
}
export interface ReviewSource extends Omit<ReviewDocument, 'lines'> {
  lines: ReviewEntry[];
}
export interface ReviewSave {
  language: string;
  document: string;
  targets: { key: string; stamp: string }[];
  value: string | null;
  reviewed: boolean;
}

export function referenceFor({ language, document }: Pick<ReviewDocument, 'language' | 'document'>,
  { key, english, source, value }: Pick<ReviewLine, 'key' | 'english' | 'source' | 'value'>): TranslationRef {
  return { language, document, key, version: translationVersion(source ?? english, value || source || english) };
}

export function reviewState(line: ReviewLine) {
  if (line.previous !== undefined) return 'outdated';
  if (!line.value) return 'missing';
  return line.reviewed ? 'reviewed' : 'unchecked';
}

/** Show shared wording once, but never make one site's 'Owned' update another
 * unless the editor explicitly selected matching and unprotected uses. */
export function sharedCandidate(line: ReviewLine, target: ReviewLine) {
  return line.key !== target.key && line.english === target.english && line.source === target.source
    && line.value === target.value && !target.reviewed && target.origin !== 'manual'
    && target.previous === undefined && line.previous === undefined;
}

export interface ReviewGroup { label: string; lines: ReviewLine[] }
export function groupedWording(lines: ReviewLine[]): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup>();
  for (const line of lines) {
    const label = line.english;
    const key = JSON.stringify([label, line.source]);
    const group = groups.get(key) ?? { label, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function canOpenReader(status: LanguageStatus) {
  return status === 'live' || status === 'preview';
}
