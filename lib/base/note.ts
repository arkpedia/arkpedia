import { formatMessage, SOURCE_LANGUAGE, type TextParams } from '@/lib/i18n/siteText';
import { BASE_CALC_TEXT } from './strings';

/**
 * What the base calculator, the rotation check and the optimizer have to say to the reader: a
 * message of BASE_CALC_TEXT by key, with its values. The page words it in the reader's language
 * (components/base/useBaseNote.ts); code that keys off what was said reads `key`, never words.
 *
 * Two kinds of value are worded too, then listed with ", ":
 * - `rooms`: facilities by their English label (which is also their key, see baseConfig.ts);
 * - `lists`: other notes, such as the effects a skill has in other rooms.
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

/** A note in English: for tests, and for code outside a page. */
export function baseEnglish(line: BaseNote): string {
  return formatMessage(BASE_CALC_TEXT.messages[line.key], {
    ...line.params,
    ...Object.fromEntries(Object.entries(line.rooms ?? {}).map(([name, labels]) => [name, labels.join(', ')])),
    ...Object.fromEntries(Object.entries(line.lists ?? {}).map(([name, items]) => [name, items.map(baseEnglish).join(', ')])),
  }, SOURCE_LANGUAGE);
}

/** Thrown where the message is the base code's own, so a catch can tell it from other errors. */
export class BaseNoteError extends Error {
  constructor(readonly line: BaseNote) { super(baseEnglish(line)); }
}

/** A stable string for a note: a React key, or a Set member. */
export const noteId = (line: BaseNote): string => JSON.stringify(line);

/** One copy of each note, in first-seen order: notes are objects, so a Set cannot tell two alike. */
export function uniqueNotes(notes: readonly BaseNote[]): BaseNote[] {
  const seen = new Set<string>();
  return notes.filter(line => { const id = noteId(line); return seen.has(id) ? false : (seen.add(id), true); });
}
