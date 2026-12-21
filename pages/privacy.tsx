import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { PRIVACY_TEXT } from '@/components/privacy/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/** Names, addresses and storage names: the same in every language. */
const MAINTAINER = { name: 'JungerMin', email: 'jungermin@arkpedia.net' }, OWNER = { name: 'Kukkikaze', email: 'kukkikaze@arkpedia.net' };
const LOCAL_STORAGE = 'localStorage', SESSION_STORAGE = 'sessionStorage';
const SECTIONS = ['contact', 'browser', 'accounts', 'community', 'imports', 'media', 'providers', 'rights'] as const;

export default function PrivacyPage() {
  const endfield = usePageEdition() === 'endfield';
  const link = useEditionHref();
  const text = useSiteText(PRIVACY_TEXT);
  const choices = <Link prefetch={false} href={link('/cookies')}>{text('prompt.choices')}</Link>;
  return <><PageMeta title={text('notice.metaTitle')} description={text('notice.metaDescription')} path={link('/privacy')} />
    <PageHeader eyebrow={text(endfield ? 'notice.endfieldEyebrow' : 'notice.eyebrow')} title={text('notice.title')} sub={text('notice.sub')} />
    <InformationLayout sections={SECTIONS.map(id => ({ id, label: text(`notice.nav.${id}`) }))}><section id="contact" className="information-section reading-copy"><p className="hint">{text('notice.updated')}</p><h2 className="entity-title">{text('notice.contact.title')}</h2>
      <p>{withSlots(text('notice.contact.maintainer', { name: slot('name'), email: slot('email') }), { name: <span className="information-name">{MAINTAINER.name}</span>, email: <a href={`mailto:${MAINTAINER.email}`}>{MAINTAINER.email}</a> })}</p>
      <p>{withSlots(text('notice.contact.sponsors', { name: slot('name'), email: slot('email') }), { name: <span className="information-name">{OWNER.name}</span>, email: <a href={`mailto:${OWNER.email}`}>{OWNER.email}</a> })}</p>
    </section><section id="browser" className="information-section reading-copy"><h2 className="entity-title">{text('notice.browser.title')}</h2>
      <p>{withSlots(text('notice.browser.saves', { local: slot('local'), session: slot('session') }), { local: <strong>{LOCAL_STORAGE}</strong>, session: <strong>{SESSION_STORAGE}</strong> })}</p>
      <p>{text('notice.browser.lasts')}</p>
    </section><section id="accounts" className="information-section reading-copy"><h2 className="entity-title">{text('notice.accounts.title')}</h2>
      <p>{text('notice.accounts.signIn')}</p>
      <p>{text('notice.accounts.saving')}</p>
      <p>{text('notice.accounts.retention')}</p>
    </section><section id="community" className="information-section reading-copy"><h2 className="entity-title">{text('notice.community.title')}</h2>
      <p>{text('notice.community.choices')}</p>
      <p>{text('notice.community.statistics')}</p>
      <p>{text('notice.community.replays')}</p>
      <p>{text('notice.community.music')}</p>
      <p>{text('notice.community.polls')}</p>
      <p>{withSlots(text('notice.community.supports', { finder: slot('finder') }), { finder: <Link prefetch={false} href="/community/support-units">{text('notice.community.finder')}</Link> })}</p>
      <p>{text('notice.community.updates')}</p>
      <p>{text('notice.community.reports')}</p>
      <p id="translation-reports">{text('notice.community.translations')}</p>
      <p>{text('notice.community.retention')}</p>
      <p>{text('notice.community.patreon')}</p>
    </section><section id="imports" className="information-section reading-copy"><h2 className="entity-title">{text('notice.imports.title')}</h2>
      <p>{withSlots(text('notice.imports.token', { lead: slot('lead') }), { lead: <strong>{text('notice.imports.tokenLead')}</strong> })}</p>
      <p>{withSlots(text('notice.imports.remember', { only: slot('only') }), { only: <strong>{text('notice.imports.only')}</strong> })}</p>
    </section><section id="media" className="information-section reading-copy"><h2 className="entity-title">{text('notice.media.title')}</h2>
      <p>{withSlots(text('notice.media.analytics', { choices: slot('choices') }), { choices })}</p>
      <p>{text('notice.media.playback')}</p>
      <p>{text(endfield ? 'notice.media.skport' : 'notice.media.lootbar')}</p>
      <p>{text('notice.media.withdraw')}</p>
    </section><section id="providers" className="information-section reading-copy"><h2 className="entity-title">{text('notice.providers.title')}</h2>
      <p>{text('notice.providers.hosting')}</p>
      <p>{text('notice.providers.reasons')}</p>
      <ul><li><a href="https://www.cloudflare.com/privacypolicy/">{text('notice.providers.cloudflare')}</a></li><li><a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">{text('notice.providers.github')}</a></li><li><a href="https://policies.google.com/privacy">{text('notice.providers.google')}</a></li><li><a href="https://discord.com/privacy">{text('notice.providers.discord')}</a></li></ul>
    </section><section id="rights" className="information-section reading-copy"><h2 className="entity-title">{text('notice.rights.title')}</h2>
      <p>{withSlots(text('notice.rights.where', { account: slot('account'), choices: slot('choices') }), { account: <Link prefetch={false} href={link('/account')}>{text('notice.rights.account')}</Link>, choices })}</p>
      <p>{text('notice.rights.request')}</p>
    </section></InformationLayout></>;
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
