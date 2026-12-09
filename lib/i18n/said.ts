/**
 * What a hook or helper has to say to the reader: one of its own messages by kind, which the
 * page words through its catalogue, or text from elsewhere (a server's error) shown as it came.
 * Code that keys off what was said reads `kind`, never the words.
 */
export type Said<K extends string> = { kind: K } | { text: string };

/** Thrown where the message is the code's own, so a catch can tell it from a server's text. */
export class SaidError<K extends string> extends Error {
  constructor(readonly kind: K, english: string) { super(english); }
}

/** What a caught error says: the code's own kind, an Error's text, or the fallback kind. An
 *  Error with no text says nothing (null), as its empty message always did. */
export function saidOf<K extends string>(error: unknown, fallback: K): Said<K> | null {
  if (error instanceof SaidError) return { kind: error.kind as K };
  return error instanceof Error ? (error.message ? { text: error.message } : null) : { kind: fallback };
}
