import { siteTablesStaticProps } from '@/lib/content/server';
import PageHeader from '@/components/ui/PageHeader';
import PageMeta from '@/components/layout/PageMeta';
import { CREDIT_GROUPS, OWN_REPOSITORIES, linkLabel } from '@/lib/credits/sources';
import { SPINE_RUNTIMES_LICENSE } from '@/lib/credits/spineLicense';
import { SIL_OPEN_FONT_LICENSE, WEBFONTS } from '@/lib/credits/fonts';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/* The sources the site is built on (lib/credits/sources.ts), each with its links, and the licences
   it is used under. The Spine Runtimes License and the fonts' SIL Open Font License have to ship
   with the site word for word; each waits behind its disclosure at the foot of the page. */

function Links({ links }: { links: string[] }) {
  return (
    <span className="credits-links">
      {links.map((href) => (
        <a key={href} href={href} target="_blank" rel="noopener noreferrer">
          {linkLabel(href)}
          <span className="credits-ext" aria-hidden="true"> ↗</span>
        </a>
      ))}
    </span>
  );
}


export default function CreditsPage() {
  const t = useSiteText(INFO_TEXT);
  const groupTitle = (group: { id: string; title: string }) =>
    Object.hasOwn(INFO_TEXT.messages, `credits.group.${group.id}`) ? t(`credits.group.${group.id}` as 'credits.group.game') : group.title;
  const families = WEBFONTS.map((font) => font.family);
  /** "A, B and C". */
  const fonts = families.length > 1
    ? t('credits.listLast', { rest: families.slice(0, -1).join(t('credits.listJoin')), last: families[families.length - 1] })
    : families.join('');
  return (
    <>
      <PageMeta title={t('credits.title')} description={t('credits.description')} path="/credits" />
      <PageHeader eyebrow={t('credits.eyebrow')} title={t('credits.heading')}
        sub={t('credits.sub')} />
      <main>
        <section className="op-section">
          <div className="panel credits-intro-panel">
            <span className="credits-intro-label">{t('credits.introLabel')}</span>
            <p className="credits-intro">{t('credits.intro')}</p>
            <nav className="credits-jump-nav" aria-label={t('credits.jumpLabel')}>
              {CREDIT_GROUPS.map((group) => (
                <a key={group.id} className="credits-jump-link" href={`#credits-${group.id}`}>{groupTitle(group)}</a>
              ))}
              <a className="credits-jump-link" href="#credits-arkpedia">{t('credits.own')}</a>
              <a className="credits-jump-link" href="#credits-licences">{t('credits.licences')}</a>
            </nav>
          </div>
        </section>

        {CREDIT_GROUPS.map((group) => (
          <section key={group.id} className="op-section" aria-labelledby={`credits-${group.id}`}>
            <div className="credits-section-head">
              <h2 id={`credits-${group.id}`}>{groupTitle(group)}</h2>
              <span className="credits-section-count">{t('credits.count.sources', { count: group.sources.length })}</span>
            </div>
            <ul className="credits-list">
              {group.sources.map((source) => (
                <li key={source.name} className="panel credits-card">
                  <span className="credits-name">{source.name}</span>
                  <Links links={source.links} />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="op-section" aria-labelledby="credits-arkpedia">
          <div className="credits-section-head">
            <h2 id="credits-arkpedia">{t('credits.own')}</h2>
            <span className="credits-section-count">{t('credits.count.repositories', { count: OWN_REPOSITORIES.length })}</span>
          </div>
          <ul className="credits-list is-links">
            {OWN_REPOSITORIES.map((href) => (
              <li key={href} className="panel credits-card">
                <Links links={[href]} />
              </li>
            ))}
          </ul>
        </section>

        <section className="op-section" id="licences" aria-labelledby="credits-licences">
          <div className="credits-section-head">
            <h2 id="credits-licences">{t('credits.licences')}</h2>
            <span className="credits-section-count">{t('credits.count.licences', { count: 2 })}</span>
          </div>
          <div className="credits-licences-stack">
            <div className="panel credits-licence-block">
              <span className="credits-intro-label">{t('credits.runtimesLabel')}</span>
              <p className="credits-copy">
                {t('credits.spine')}{' '}
                <a href="https://esotericsoftware.com/spine-runtimes-license" target="_blank" rel="noopener noreferrer">{t('credits.licence')} ↗</a>
                {' · '}
                <a href="https://github.com/EsotericSoftware/spine-runtimes/tree/3.8" target="_blank" rel="noopener noreferrer">{t('credits.source')} ↗</a>
              </p>
              <details className="credits-disclosure">
                <summary>{t('credits.spineLicence')}</summary>
                <pre className="credits-licence">{SPINE_RUNTIMES_LICENSE}</pre>
              </details>
            </div>
            <div className="panel credits-licence-block credits-fonts">
              <span className="credits-intro-label">{t('credits.fontsLabel')}</span>
              <p className="credits-copy">{t('credits.fonts', { fonts })}</p>
              <ul className="credits-font-list">
                {WEBFONTS.map((font) => (
                  <li key={font.family} className="credits-font-row">
                    <div className="credits-font-meta">
                      <span className="credits-name">{font.family}</span>
                      <span className="credits-notice">{font.copyright}</span>
                    </div>
                    <Links links={[font.link]} />
                  </li>
                ))}
              </ul>
              <details className="credits-disclosure">
                <summary>{t('credits.ofl')}</summary>
                <pre className="credits-licence">{SIL_OPEN_FONT_LICENSE}</pre>
              </details>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
