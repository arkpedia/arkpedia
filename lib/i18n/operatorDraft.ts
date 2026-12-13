import type { OperatorRecordText } from './officialRecordText';
import { STARTER_LANGUAGES } from './languages';
import { officialNameLanguage } from './officialRecordNames';

/** App-owned machine translations. No game-client language or Admin-edited guide uses these. */
export const OPERATOR_DRAFT_LANGUAGES = STARTER_LANGUAGES.filter(lang => !officialNameLanguage(lang));
export interface OperatorDraft extends Pick<OperatorRecordText, 'links' | 'terms'> {
  version: 1;
  lang: string;
  id: string;
  /** Exact English from the release. A content change falls back line by line. */
  text: Record<string, string>;
  /** Buff-specific links for identical descriptions with different bonuses. */
  baseLinks?: Record<string, string>;
  /** A sparse manual amendment took effect on this record. */
  edited?: boolean;
  /** Page-local callback. Never serialized into the shipped files. */
  onRead?: (english: string, value: string) => void;
}

export function operatorDraftPath(lang: string, id: string | null | undefined): string | null {
  if (lang === 'en' && id === 'synergies') return '/_operator-drafts/en/synergies.json';
  return OPERATOR_DRAFT_LANGUAGES.includes(lang) && id && /^(?:char_[a-z0-9_]+|synergies)$/i.test(id)
    ? `/_operator-drafts/${lang}/${id}.json` : null;
}

export function parseOperatorDraft(value: unknown, lang: string, id: string): OperatorDraft | null {
  const file = value as Partial<OperatorDraft> | null;
  if (!operatorDraftPath(lang, id) || file?.version !== 1 || file.lang !== lang || file.id !== id
    || !file.text || typeof file.text !== 'object' || Array.isArray(file.text)
    || !Object.values(file.text).every(line => typeof line === 'string' && line.trim())) return null;
  return file as OperatorDraft;
}

export function draftWord<E extends string | null | undefined>(draft: OperatorDraft | null, english: E): string | E {
  if (!draft || !english) return english;
  const value = Object.hasOwn(draft.text, english) ? draft.text[english] : '';
  draft.onRead?.(english, value);
  return value || english;
}
