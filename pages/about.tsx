import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import styles from '@/styles/about/about.module.css';

/** Names and addresses: the same in every language. */
const OWNER = 'Kukkikaze', MAINTAINER = 'JungerMin', OWNER_EMAIL = 'kukkikaze@arkpedia.net', MAINTAINER_EMAIL = 'jungermin@arkpedia.net';

export default function AboutPage() {
  const t = useSiteText(INFO_TEXT);
  return (
    <>
      <PageMeta title={t('about.title')} description={t('about.description')} path="/about" />
      <PageHeader eyebrow={t('about.eyebrow')} title={t('about.heading')} sub={t('about.sub')} />
      <InformationLayout sections={[{ id: 'people', label: t('about.nav.people') }, { id: 'credits', label: t('about.nav.credits') }, { id: 'contact', label: t('about.nav.contact') }]}>
        <section id="people" className="information-section reading-copy">
          <h2 className="entity-title">{t('about.people')}</h2>
          <div className={styles.rosterGrid}>
            <div className={`panel ${styles.personCard}`}>
              <span className={styles.roleTag}>{t('about.role.owner')}</span>
              <span className={styles.personName}>{OWNER}</span>
              <p className={styles.personNote}>{t('about.note.owner')}</p>
            </div>
            <div className={`panel ${styles.personCard}`}>
              <span className={styles.roleTag}>{t('about.role.maintainer')}</span>
              <span className={styles.personName}><span className="information-name">{MAINTAINER}</span></span>
              <p className={styles.personNote}>{t('about.note.maintainer')}</p>
            </div>
          </div>
          <div className={`panel ${styles.repoRow}`}>
            <div className={styles.repoMeta}>
              <span className={styles.roleTag}>{t('about.role.source')}</span>
              <span className={styles.repoLabel}>{t('about.repoLabel')}</span>
            </div>
            <a className={styles.monoLink} href="https://github.com/arkpedia/arkpedia" target="_blank" rel="noopener noreferrer">{t('about.sourceLink')}</a>
          </div>
        </section>

        <section id="credits" className="information-section reading-copy">
          <h2 className="entity-title">{t('about.credits')}</h2>
          <p>{t('about.fan')}</p>
          <p>{withSlots(t('about.licences', { link: slot('link') }), { link: <Link href="/credits">{t('about.licencesLink')}</Link> })}</p>
          <div className={styles.disclaimerNote}>
            <span className={styles.disclaimerLabel}>{t('about.advisory')}</span>
            <p className={styles.disclaimerText}>{t('about.resource')}</p>
          </div>
        </section>

        <section id="contact" className="information-section reading-copy">
          <h2 className="entity-title">{t('about.contact')}</h2>
          <div className={styles.contactGrid}>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.roleTag}>{t('about.role.website')}</span>
              <span className={styles.contactPerson}><span className="information-name">{MAINTAINER}</span></span>
              <a className={styles.monoLink} href={`mailto:${MAINTAINER_EMAIL}`}>{MAINTAINER_EMAIL}</a>
              <p className={styles.contactHint}>{t('about.hint.website')}</p>
            </div>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.roleTag}>{t('about.role.sponsors')}</span>
              <span className={styles.contactPerson}>{OWNER}</span>
              <a className={styles.monoLink} href={`mailto:${OWNER_EMAIL}`}>{OWNER_EMAIL}</a>
              <p className={styles.contactHint}>{t('about.hint.sponsors')}</p>
            </div>
          </div>
          <div className="account-shortcuts">
            <Link className="btn ghost btn-sm" href="/privacy">{t('about.privacy')}</Link>
            <Link className="btn ghost btn-sm" href="/cookies">{t('about.cookies')}</Link>
          </div>
        </section>
      </InformationLayout>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
