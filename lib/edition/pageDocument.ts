import { useEffect, useLayoutEffect } from 'react';
import { THEME_COLOR as ENDFIELD_COLOR } from '@/endfield/lib/theme';
import { THEME_COLOR } from '@/lib/nav/themeColor';
import type { Edition } from './editions';

/** The browser chrome's colour on each edition's pages, by theme. */
export const EDITION_COLOR: Record<Edition, { dark: string; light: string }> = { arknights: THEME_COLOR, endfield: ENDFIELD_COLOR };

// The server's markup carries the edition already (pages/_document.tsx).
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Keeps the document in the edition of the page on screen: stepping from a page of one edition to
 *  one of the other (Back, a link) loads no new document, and the colours hang on its root. */
export function usePageDocument(edition: Edition) {
  useBeforePaint(() => {
    const root = document.documentElement;
    if (edition === 'endfield') root.dataset.edition = edition; else delete root.dataset.edition;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', EDITION_COLOR[edition][root.dataset.theme === 'light' ? 'light' : 'dark']);
  }, [edition]);
}
