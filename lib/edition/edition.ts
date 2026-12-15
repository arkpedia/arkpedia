/**
 * Which game a page is about: Arknights (the main site) or Arknights: Endfield.
 *
 * Arkpedia Endfield is moving into this app at /endfield (docs/features/endfield.md). Until its
 * pages are here, the build decides which edition its pages are: the Endfield static export
 * (endfield/next.config.js sets NEXT_PUBLIC_ENDFIELD_EDITION) is all Endfield, every other build
 * all Arknights. Whatever is kept per edition takes the edition as an argument instead of
 * reading this, so once one document can show either, each caller already says which it means.
 */
export type Edition = 'arknights' | 'endfield';

/** The edition this build's pages are. */
export const SITE_EDITION: Edition = process.env.NEXT_PUBLIC_ENDFIELD_EDITION === '1' ? 'endfield' : 'arknights';
