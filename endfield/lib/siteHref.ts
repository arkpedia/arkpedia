import { EDITION_URL, SITE_EDITION } from '@/lib/edition/editions';
import { editionHref, musicPage } from '@/lib/edition/routes';

/** Where this app keeps the edition's pages; the Endfield site keeps them at its root. */
const HOME = SITE_EDITION === 'endfield' ? '' : '/endfield';

/**
 * Where an address of Arkpedia Endfield leads from the page on screen, while its pages are in two
 * places (docs/features/endfield.md). Every component and record of this edition writes its own
 * address ("/operators/ardelia"), and each link passes through here: in the main app that is the
 * page under /endfield, and on the Endfield site the address itself.
 *
 * The makers and the gacha simulator are only in the main app. Music is there too, but from the
 * Endfield site it goes by that site's own /music, which hands the reader's old lists over.
 */
export function siteHref(href: string): string {
  const moved = editionHref('endfield', href);
  if (SITE_EDITION !== 'endfield') return moved !== href ? moved : HOME + (/^\/(?=$|[?#])/.test(href) ? href.slice(1) : href);
  return moved !== href && !musicPage(href.split(/[?#]/)[0]) ? new URL(moved, EDITION_URL.arknights).href : href;
}

/** The edition's own address of a route on screen: siteHref read backwards. */
export function ownPath(pathname: string): string {
  return HOME && (pathname === HOME || pathname.startsWith(HOME + '/')) ? pathname.slice(HOME.length) || '/' : pathname;
}
