import { EDITION_URL } from '@/lib/edition/editions';
import { useSiteText } from '@/lib/i18n/useSiteText';
import SiteFooter from './SiteFooter';
import { CHROME_TEXT } from './strings';

/** Arkpedia's footer: the fan-site note, the pages about the site, and the Endfield site. */
export default function ArkpediaFooter() {
  const t = useSiteText(CHROME_TEXT);
  return <SiteFooter note={t('footer.note')} links={[
    { href: '/about', label: t('footer.about') },
    { href: '/credits', label: t('footer.credits') },
    { href: '/privacy', label: t('footer.privacy') },
    { href: '/cookies', label: t('footer.cookies') },
    { href: EDITION_URL.endfield, label: t('footer.endfield'), external: true },
  ]} />;
}
