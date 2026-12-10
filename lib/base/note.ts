import type { TextParams } from '@/lib/i18n/siteText';
import type { BASE_CALC_TEXT } from './strings';

/**
 * What the base calculator, the rotation check and the optimizer have to say to the reader: a
 * message of BASE_CALC_TEXT by key, with its values. The page words it in the reader's language
 * (components/base/useBaseNote.ts); code that keys off what was said reads `key`, never words.
 *
 * Two kinds of value are worded too, then listed with ", ":
 * - `rooms`: facilities by their English label (which is also their key, see baseConfig.ts);
 * - `lists`: other notes, such as the effects a skill has in other rooms.
 *
 * The catalogue is imported for its type only: every page loads this file (the account store
 * reads a base snapshot through baseConfig.ts), and BASE_CALC_TEXT is 19 KB the page itself
 * never shows. Notes in English, and BaseNoteError, are in noteEnglish.ts.
 */
export type BaseCalcKey = keyof typeof BASE_CALC_TEXT.messages & string;
export interface BaseNote {
  key: BaseCalcKey;
  params?: TextParams;
  rooms?: Record<string, string[]>;
  lists?: Record<string, BaseNote[]>;
}

export const said = (key: BaseCalcKey, params?: TextParams, extra?: Pick<BaseNote, 'rooms' | 'lists'>): BaseNote =>
  ({ key, ...(params ? { params } : {}), ...extra });

/** A stable string for a note: a React key, or a Set member. */
export const noteId = (line: BaseNote): string => JSON.stringify(line);

/** One copy of each note, in first-seen order: notes are objects, so a Set cannot tell two alike. */
export function uniqueNotes(notes: readonly BaseNote[]): BaseNote[] {
  const seen = new Set<string>();
  return notes.filter(line => { const id = noteId(line); return seen.has(id) ? false : (seen.add(id), true); });
}
