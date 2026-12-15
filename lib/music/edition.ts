import { SITE_EDITION, type Edition } from '@/lib/edition/editions';

/** Static Endfield builds have their own catalogue and browser library. The
 * primary site keeps its published catalogue and every existing key verbatim. */
export const endfieldOnly = SITE_EDITION === 'endfield';

/**
 * The music library the player keeps its settings and lists in. Each edition's is its own in
 * one browser: Arknights' keys are verbatim and Endfield's prefixed (musicKey), and
 * endfield/music.test.mjs holds that they do not mix. It is the library the reader is
 * listening in, not the page they are on: the player stays mounted across the edition switch.
 * Today the build decides it. The account's backup, import, export and cloud save read and
 * write 'arknights' by name, the library they have always carried (lib/account/backup.ts).
 */
export const PLAYER_LIBRARY: Edition = SITE_EDITION;

/** A music setting's storage key in one library. */
export function musicKey(key: string, library: Edition): string {
  return library === 'endfield' ? 'endfield:' + key : key;
}
