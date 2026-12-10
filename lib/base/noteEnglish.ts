import { formatMessage, SOURCE_LANGUAGE } from '@/lib/i18n/siteText';
import type { BaseNote } from './note';
import { BASE_CALC_TEXT } from './strings';

// Apart from note.ts, which every page loads: this file brings the whole base catalogue with it.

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
