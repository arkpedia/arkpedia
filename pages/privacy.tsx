import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { PRIVACY_TEXT } from '@/components/privacy/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import styles from '@/styles/legal/legal.module.css';

/** Names, addresses and storage names: the same in every language. */
const MAINTAINER = { name: 'JungerMin', email: 'jungermin@arkpedia.net' }, OWNER = { name: 'Kukkikaze', email: 'kukkikaze@arkpedia.net' };
const LOCAL_STORAGE = 'localStorage', SESSION_STORAGE = 'sessionStorage';
const SECTIONS = ['contact', 'browser', 'accounts', 'community', 'imports', 'media', 'providers', 'rights'] as const;
const PROVIDERS = [
  { id: 'cloudflare', href: 'https://www.cloudflare.com/privacypolicy/' },
  { id: 'github', href: 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement' },
  { id: 'google', href: 'https://policies.google.com/privacy' },
  { id: 'discord', href: 'https://discord.com/privacy' },
] as const;

export default function PrivacyPage() {
  const text = useSiteText(PRIVACY_TEXT);
  const choices = <Link href="/cookies">{text('prompt.choices')}</Link>;
  return (
    <>
      <PageMeta title={text('notice.metaTitle')} description={text('notice.metaDescription')} path="/privacy" />
      <PageHeader
        eyebrow={text('notice.eyebrow')}
        title={text('notice.title')}
        sub={text('notice.sub')}
      />
      <InformationLayout
        sections={SECTIONS.map(id => ({ id, label: text(`notice.nav.${id}`) }))}
      >
        <section id="contact" className="information-section reading-copy">
          <div className={styles.metaStrip}>
            <span className={styles.updatedTag}>{text('notice.updated')}</span>
          </div>

          <div className={styles.summaryGrid}>
            <div className={`panel ${styles.summaryCard}`}>
              <span className={styles.eyebrowTag}>{text('notice.summary.localTag')}</span>
              <p className={styles.summaryCopy}>{text('notice.summary.local')}</p>
            </div>
            <div className={`panel ${styles.summaryCard}`}>
              <span className={styles.eyebrowTag}>{text('notice.summary.relayTag')}</span>
              <p className={styles.summaryCopy}>{text('notice.summary.relay')}</p>
            </div>
            <div className={`panel ${styles.summaryCard}`}>
              <span className={styles.eyebrowTag}>{text('notice.summary.optInTag')}</span>
              <p className={styles.summaryCopy}>{text('notice.summary.optIn')}</p>
            </div>
          </div>

          <h2 className="entity-title">{text('notice.contact.title')}</h2>
          <div className={styles.contactGrid}>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.eyebrowTag}>{text('notice.contact.maintainerTag')}</span>
              <span className={styles.contactPerson}><span className="information-name">{MAINTAINER.name}</span></span>
              <a className={styles.monoLink} href={`mailto:${MAINTAINER.email}`}>{MAINTAINER.email}</a>
              <p className={styles.cardHint}>{text('notice.contact.maintainerHint')}</p>
            </div>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.eyebrowTag}>{text('notice.contact.ownerTag')}</span>
              <span className={styles.contactPerson}>{OWNER.name}</span>
              <a className={styles.monoLink} href={`mailto:${OWNER.email}`}>{OWNER.email}</a>
              <p className={styles.cardHint}>{text('notice.contact.ownerHint', { name: OWNER.name })}</p>
            </div>
          </div>
        </section>

        <section id="browser" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.browser.title')}</h2>
          <p>{withSlots(text('notice.browser.saves', { local: slot('local'), session: slot('session') }), { local: <strong>{LOCAL_STORAGE}</strong>, session: <strong>{SESSION_STORAGE}</strong> })}</p>
          <div className={styles.calloutWell}>
            <span className={styles.calloutLabel}>{text('notice.browser.retentionLabel')}</span>
            <p>
              {text('notice.browser.lasts')}
            </p>
          </div>
        </section>

        <section id="accounts" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.accounts.title')}</h2>
          <p>
            {text('notice.accounts.signIn')}
          </p>
          <p>
            {text('notice.accounts.saving')}
          </p>
          <div className={styles.calloutWell}>
            <span className={styles.calloutLabel}>{text('notice.accounts.lifecycleLabel')}</span>
            <p>
              {text('notice.accounts.retention')}
            </p>
          </div>
        </section>

        <section id="community" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.community.title')}</h2>
          <p>
            {text('notice.community.choices')}
          </p>

          <div className={styles.topicStack}>
            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>{text('notice.community.statsTitle')}</span>
                <span className={styles.eyebrowTag}>{text('notice.community.statsTag')}</span>
              </div>
              <p>
                {text('notice.community.statistics')}
              </p>
            </div>

            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>{text('notice.community.replaysTitle')}</span>
                <span className={styles.eyebrowTag}>{text('notice.community.replaysTag')}</span>
              </div>
              <p>
                {text('notice.community.replays')}
              </p>
              <p>
                {text('notice.community.music')}
              </p>
            </div>

            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>{text('notice.community.pollsTitle')}</span>
                <span className={styles.eyebrowTag}>{text('notice.community.pollsTag')}</span>
              </div>
              <p>
                {text('notice.community.polls')}
              </p>
            </div>

            <div className={`panel ${styles.topicPanel}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>{text('notice.community.supportsTitle')}</span>
                <span className={styles.eyebrowTag}>{text('notice.community.supportsTag')}</span>
              </div>
              <p>{withSlots(text('notice.community.supports', { finder: slot('finder') }), { finder: <Link href="/community/support-units">{text('notice.community.finder')}</Link> })}</p>
              <p>
                {text('notice.community.updates')}
              </p>
              <p>
                {text('notice.community.reports')}
              </p>
            </div>

            <div className={`panel ${styles.topicPanel} ${styles.topicSpan}`}>
              <div className={styles.topicHead}>
                <span className={styles.topicTitle}>{text('notice.community.withdrawTitle')}</span>
                <span className={styles.eyebrowTag}>{text('notice.community.withdrawTag')}</span>
              </div>
              <p>
                {text('notice.community.retention')}
              </p>
              <p>
                {text('notice.community.patreon')}
              </p>
            </div>
          </div>
        </section>

        <section id="imports" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.imports.title')}</h2>
          <div className={styles.importGrid}>
            <div className={`panel ${styles.securityPanel}`}>
              <span className={styles.eyebrowTag}>{text('notice.imports.relayTag')}</span>
              <p>{withSlots(text('notice.imports.token', { lead: slot('lead') }), { lead: <strong>{text('notice.imports.tokenLead')}</strong> })}</p>
            </div>
            <div className={styles.calloutWell}>
              <span className={styles.calloutLabel}>{text('notice.imports.rememberLabel')}</span>
              <p>{withSlots(text('notice.imports.remember', { only: slot('only') }), { only: <strong>{text('notice.imports.only')}</strong> })}</p>
            </div>
          </div>
        </section>

        <section id="media" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.media.title')}</h2>
          <p>{withSlots(text('notice.media.analytics', { choices: slot('choices') }), { choices })}</p>
          <p>
            {text('notice.media.playback')}
          </p>
          <p>
            {text('notice.media.withdraw')}
          </p>
        </section>

        <section id="providers" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.providers.title')}</h2>
          <p>
            {text('notice.providers.hosting')}
          </p>
          <p>
            {text('notice.providers.reasons')}
          </p>
          <div className={styles.providerGrid}>
            {PROVIDERS.map(provider => <a key={provider.id} className={styles.providerLink} href={provider.href} target="_blank" rel="noopener noreferrer">
              <span className={styles.providerMeta}>
                <span className={styles.providerName}>{text(`notice.providers.${provider.id}`)}</span>
                <span className={styles.providerRole}>{text(`notice.providers.role.${provider.id}`)}</span>
              </span>
              <span className={styles.providerArrow} aria-hidden="true">↗</span>
            </a>)}
          </div>
        </section>

        <section id="rights" className="information-section reading-copy">
          <h2 className="entity-title">{text('notice.rights.title')}</h2>
          <p>{withSlots(text('notice.rights.where', { account: slot('account'), choices: slot('choices') }), { account: <Link href="/account">{text('notice.rights.account')}</Link>, choices })}</p>
          <p>
            {text('notice.rights.request')}
          </p>
          <div className={styles.actionRow}>
            <Link className="btn ghost btn-sm" href="/account">{text('notice.rights.account')}</Link>
            <Link className="btn ghost btn-sm" href="/cookies">{text('cookies.metaTitle')}</Link>
          </div>
        </section>
      </InformationLayout>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
