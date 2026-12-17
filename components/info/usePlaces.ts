import type { PlaceRow } from '@/components/ui/PlaceRows';
import { useSiteLabel, useSiteText } from '@/lib/i18n/useSiteText';
import { LINKS } from '@/lib/nav/navLinks';
import { navItemKey } from '@/lib/nav/strings';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { INFO_TEXT } from './strings';

type HrefOf<K> = K extends `place.${infer Href}` ? Href : never;
type Place = HrefOf<keyof typeof INFO_TEXT.messages>;

/**
 * The places an error page and /search's landing offer, as PlaceRows: each page by its name in
 * the menus, with what it holds. A page the owner has unlisted is left out. Pass a constant
 * list, so the rows keep their order.
 */
export function usePlaces(hrefs: readonly Place[]): PlaceRow[] {
  const t = useSiteText(INFO_TEXT);
  const navLabel = useSiteLabel('nav');
  const discovery = usePageDiscovery();
  return hrefs.filter(href => pageIsDisclosed(href, discovery)).map(href => {
    const link = LINKS.find(item => item.href === href);
    return { href, title: link ? navLabel(navItemKey(href), link.label) : t('search.title'), description: t(`place.${href}`) };
  });
}
