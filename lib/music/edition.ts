/** Static Endfield builds have their own catalogue and browser library. The
 * primary site keeps its published catalogue and every existing key verbatim. */
export const endfieldOnly = process.env.NEXT_PUBLIC_ENDFIELD_EDITION === '1';

export function musicKey(key: string): string {
  return endfieldOnly ? 'endfield:' + key : key;
}
