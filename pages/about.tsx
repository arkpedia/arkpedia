import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';
/* Who the people are and how to reach them: names and addresses, not text to translate. */
const OWNER = 'Kukkikaze';
const MAINTAINER = 'JungerMin';
const OWNER_EMAIL = 'kukkikaze@arkpedia.net';
const MAINTAINER_EMAIL = 'jungermin@arkpedia.net';

export default function AboutPage() {
  const endfield = usePageEdition() === 'endfield';
  const link = useEditionHref();
  const t = useSiteText(INFO_TEXT);
  const title = t(endfield ? 'endfield.about.title' : 'about.title');
  return <><PageMeta title={title} fullTitle={endfield ? title : undefined} description={t(endfield ? 'endfield.about.description' : 'about.description')} path={link('/about')} />
    <PageHeader eyebrow={t(endfield ? 'endfield.about.eyebrow' : 'about.eyebrow')} title={t(endfield ? 'endfield.about.title' : 'about.heading')} sub={t(endfield ? 'endfield.about.sub' : 'about.sub')} />
    <InformationLayout sections={[{id:'people',label:t('about.nav.people')}, {id:'credits',label:t('about.nav.credits')}, {id:'contact',label:t('about.nav.contact')}]}><section id="people" className="information-section reading-copy"><h2 className="entity-title">{t('about.people')}</h2>
      <p>{withSlots(t('about.team', { owner: OWNER, maintainer: slot('maintainer') }), { maintainer: <span className="information-name">{MAINTAINER}</span> })}</p>
      {!endfield && <p>{withSlots(t('about.source', { link: slot('link') }), { link: <a href="https://github.com/arkpedia/arkpedia" target="_blank" rel="noopener noreferrer">{t('about.sourceLink')}</a> })}</p>}
    </section><section id="credits" className="information-section reading-copy"><h2 className="entity-title">{t('about.credits')}</h2>
      <p>{t(endfield ? 'endfield.about.fan' : 'about.fan')}</p>
      <p>{withSlots(t('about.licences', { link: slot('link') }), { link: <Link prefetch={false} href={link('/credits')}>{t('about.licencesLink')}</Link> })}</p>
      <p>{t('about.resource')}</p>
    </section><section id="contact" className="information-section reading-copy"><h2 className="entity-title">{t('about.contact')}</h2>
      <p>{withSlots(t('about.support', { maintainer: slot('maintainer'), email: slot('email') }), { maintainer: <span className="information-name">{MAINTAINER}</span>, email: <a href={`mailto:${MAINTAINER_EMAIL}`}>{MAINTAINER_EMAIL}</a> })}</p>
      <p>{withSlots(t('about.sponsors', { owner: slot('owner'), email: slot('email') }), { owner: <span className="information-name">{OWNER}</span>, email: <a href={`mailto:${OWNER_EMAIL}`}>{OWNER_EMAIL}</a> })}</p>
      <div className="account-shortcuts"><Link prefetch={false} className="btn ghost btn-sm" href={link('/privacy')}>{t('about.privacy')}</Link><Link prefetch={false} className="btn ghost btn-sm" href={link('/cookies')}>{t('about.cookies')}</Link></div>
    </section></InformationLayout></>;
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
