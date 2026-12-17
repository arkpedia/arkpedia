import { createContext, useCallback, useContext } from 'react';
import { SITE_EDITION, type Edition } from './editions';
import { editionHref } from './routes';

/** The edition of the page on screen. pages/_app.tsx gives it from the route; the Endfield export,
 *  which is one edition throughout, gives none. */
export const PageEditionContext = createContext<Edition>(SITE_EDITION);
export const usePageEdition = () => useContext(PageEditionContext);

/** Turns a shared page's address into the one in the edition on screen, so a link in a shared
 *  component never leaves it (lib/edition/routes.ts). */
export function useEditionHref(): (href: string) => string {
  const edition = usePageEdition();
  return useCallback(href => editionHref(edition, href), [edition]);
}
