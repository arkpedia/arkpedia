import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';
export default function AboutPage() {
  const t = useSiteText(INFO_TEXT);
  return <><PageMeta title={t('about.title')} description={t('about.description')} path="/about" />
    <PageHeader eyebrow={t('about.eyebrow')} title={t('about.heading')} sub={t('about.sub')} />
    <InformationLayout sections={[{id:'people',label:t('about.nav.people')}, {id:'credits',label:t('about.nav.credits')}, {id:'contact',label:t('about.nav.contact')}]}><section id="people" className="information-section reading-copy"><h2 className="entity-title">{t('about.people')}</h2>
      <p>Kukkikaze founded and owns Arkpedia. Its current main developer and maintainer is <span className="information-name">JungerMin</span>.</p>
      <p>{withSlots(t('about.source', { link: slot('link') }), { link: <a href="https://github.com/arkpedia/arkpedia" target="_blank" rel="noopener noreferrer">{t('about.sourceLink')}</a> })}</p>
    </section><section id="credits" className="information-section reading-copy"><h2 className="entity-title">{t('about.credits')}</h2>
      <p>{t('about.fan')}</p>
      <p>{withSlots(t('about.licences', { link: slot('link') }), { link: <Link href="/credits">{t('about.licencesLink')}</Link> })}</p>
      <p>{t('about.resource')}</p>
    </section><section id="contact" className="information-section reading-copy"><h2 className="entity-title">{t('about.contact')}</h2>
      <p>For website support, privacy requests or rights-holder concerns, contact <span className="information-name">JungerMin</span> at <a href="mailto:jungermin@arkpedia.net">jungermin@arkpedia.net</a>. Please do not send passwords, login codes or game tokens.</p>
      <p>For sponsorships and inquiries unrelated to the Arkpedia website, contact <span className="information-name">Kukkikaze</span> at <a href="mailto:kukkikaze@arkpedia.net">kukkikaze@arkpedia.net</a>.</p>
      <div className="account-shortcuts"><Link className="btn ghost btn-sm" href="/privacy">{t('about.privacy')}</Link><Link className="btn ghost btn-sm" href="/cookies">{t('about.cookies')}</Link></div>
    </section></InformationLayout></>;
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
