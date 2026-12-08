import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import InformationLayout from '@/components/ui/InformationLayout';
import styles from '@/styles/about/about.module.css';

export default function AboutPage() {
  return (
    <>
      <PageMeta title="About Arkpedia" description="What Arkpedia is, who makes it and where its data comes from." path="/about" />
      <PageHeader eyebrow="Rhodes Island // About" title="About Arkpedia" sub="An independent Arknights community reference and planning site." />
      <InformationLayout sections={[{ id: 'people', label: 'People' }, { id: 'credits', label: 'Project & credits' }, { id: 'contact', label: 'Contact' }]}>
        <section id="people" className="information-section reading-copy">
          <h2 className="entity-title">The people behind Arkpedia</h2>
          <div className={styles.rosterGrid}>
            <div className={`panel ${styles.personCard}`}>
              <span className={styles.roleTag}>Founder &amp; owner</span>
              <span className={styles.personName}>Kukkikaze</span>
              <p className={styles.personNote}>Founded and owns Arkpedia, guiding its community focus and partnerships.</p>
            </div>
            <div className={`panel ${styles.personCard}`}>
              <span className={styles.roleTag}>Main developer &amp; maintainer</span>
              <span className={styles.personName}><span className="information-name">JungerMin</span></span>
              <p className={styles.personNote}>Maintains the site architecture, data pipelines, planners and daily updates.</p>
            </div>
          </div>
          <div className={`panel ${styles.repoRow}`}>
            <div className={styles.repoMeta}>
              <span className={styles.roleTag}>Source code &amp; contributions</span>
              <span className={styles.repoLabel}>Public repository and issue tracker on GitHub.</span>
            </div>
            <a className={styles.monoLink} href="https://github.com/arkpedia/arkpedia" target="_blank" rel="noopener noreferrer">arkpedia/arkpedia ↗</a>
          </div>
        </section>

        <section id="credits" className="information-section reading-copy">
          <h2 className="entity-title">Fan project and credits</h2>
          <p>Arkpedia is an unofficial fan project and is not affiliated with or endorsed by Hypergryph, Yostar or their affiliates. Arknights names, characters, artwork, music and game data belong to their respective rights holders.</p>
          <p>Code, assets and third-party libraries have separate licences. See <Link href="/credits">Credits and licences</Link> for attribution and source links. Community projects linked from Arkpedia are independent services.</p>
          <div className={styles.disclaimerNote}>
            <span className={styles.disclaimerLabel}>Data advisory</span>
            <p className={styles.disclaimerText}>The site is provided as a community resource. Game information and estimates can change; check the game before making purchases or other decisions.</p>
          </div>
        </section>

        <section id="contact" className="information-section reading-copy">
          <h2 className="entity-title">Contact and privacy</h2>
          <div className={styles.contactGrid}>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.roleTag}>Website, privacy &amp; rights</span>
              <span className={styles.contactPerson}><span className="information-name">JungerMin</span></span>
              <a className={styles.monoLink} href="mailto:jungermin@arkpedia.net">jungermin@arkpedia.net</a>
              <p className={styles.contactHint}>For website support, privacy requests or rights-holder concerns. Please do not send passwords, login codes or game tokens.</p>
            </div>
            <div className={`panel ${styles.contactCard}`}>
              <span className={styles.roleTag}>Sponsorships &amp; general</span>
              <span className={styles.contactPerson}>Kukkikaze</span>
              <a className={styles.monoLink} href="mailto:kukkikaze@arkpedia.net">kukkikaze@arkpedia.net</a>
              <p className={styles.contactHint}>For sponsorships and inquiries unrelated to the Arkpedia website.</p>
            </div>
          </div>
          <div className="account-shortcuts">
            <Link className="btn ghost btn-sm" href="/privacy">Privacy notice</Link>
            <Link className="btn ghost btn-sm" href="/cookies">Cookies &amp; privacy choices</Link>
          </div>
        </section>
      </InformationLayout>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
