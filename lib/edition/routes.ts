import { SITE_EDITION, type Edition } from './editions';

/**
 * The pages both editions have on this site: one tool, drawn in the edition whose address it was
 * opened at (the gacha simulators are two, each with its own game's rules). The first address is the page's own name, which is what is stored and compared
 * (a queue's source, the music views); the second is the same page in Arkpedia Endfield.
 */
export const SHARED_PAGES = {
  '/about': '/endfield/about',
  '/whats-new': '/endfield/whats-new',
  '/credits': '/endfield/credits',
  '/support': '/endfield/support',
  '/privacy': '/endfield/privacy',
  '/cookies': '/endfield/cookies',
  '/account': '/endfield/account',
  '/world': '/endfield/community',
  '/music': '/endfield/music',
  '/music/discover': '/endfield/music/discover',
  '/polls/tier-list': '/endfield/tier-list',
  '/polls/chart-maker': '/endfield/chart-maker',
  '/gacha-simulator': '/endfield/gacha-simulator',
} as const;
export type SharedPage = keyof typeof SHARED_PAGES;

const own = new Map<string, SharedPage>(
  (Object.entries(SHARED_PAGES) as [SharedPage, string][]).flatMap(([page, endfield]) => [[page, page], [endfield, page]]));

/** The edition a route is drawn in. Everything under /endfield is Arkpedia Endfield; the Endfield
 *  static export (SITE_EDITION) is all Endfield, at addresses of its own. */
export function pageEdition(pathname: string): Edition {
  return pathname === '/endfield' || pathname.startsWith('/endfield/') ? 'endfield' : SITE_EDITION;
}

/** The shared page a route is, in either edition, or null for any other route. */
export const sharedPage = (pathname: string): SharedPage | null => own.get(pathname) ?? null;

/** The music page a route is, in either edition. Null anywhere else, where the corner player shows. */
export function musicPage(pathname: string): '/music' | '/music/discover' | null {
  const page = sharedPage(pathname);
  return page === '/music' || page === '/music/discover' ? page : null;
}

/** A shared page's address in `edition`, its query and fragment kept; any other address as it is. */
export function editionHref(edition: Edition, href: string): string {
  const end = href.search(/[?#]/);
  const path = end < 0 ? href : href.slice(0, end);
  const page = sharedPage(path);
  if (!page) return href;
  return (edition === 'endfield' ? SHARED_PAGES[page] : page) + href.slice(path.length);
}
