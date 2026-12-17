import { EDITION_URL, SITE_EDITION } from '@/lib/edition/editions';
import { editionHref, musicPage } from '@/lib/edition/routes';

const at = (origin: string, href: string) => new URL(href, origin).href;

/**
 * Where an address of Arkpedia Endfield leads from the page on screen, while its pages are moving
 * into the main app (docs/features/endfield.md). The header and its search are the same component
 * in both places: on the Endfield site an address is its own, and in the main app the pages that
 * are there already (lib/edition/routes.ts) stay, the rest lead to the Endfield site.
 *
 * The makers and the gacha simulator are only in the main app. Music is there too, but from the Endfield site it goes by
 * that site's own /music, which hands the reader's old lists over.
 */
export function siteHref(href: string): string {
  const moved = editionHref('endfield', href);
  if (SITE_EDITION !== 'endfield') return moved !== href ? moved : at(EDITION_URL.endfield, href);
  return moved !== href && !musicPage(href.split(/[?#]/)[0]) ? at(EDITION_URL.arknights, moved) : href;
}
