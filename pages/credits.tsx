import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { useState, type MouseEvent, type SyntheticEvent } from 'react';
import { siteTablesStaticProps } from '@/lib/content/server';
import PageHeader from '@/components/ui/PageHeader';
import PageMeta from '@/components/layout/PageMeta';
import { CREDIT_GROUPS, ENDFIELD_CREDIT_GROUPS, OWN_REPOSITORIES, linkLabel } from '@/lib/credits/sources';
import { SPINE_RUNTIMES_LICENSE } from '@/lib/credits/spineLicense';
import { SIL_OPEN_FONT_LICENSE, WEBFONTS } from '@/lib/credits/fonts';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useHeightFloor } from '@/components/ui/useHeightFloor';

/* The sources the site is built on (lib/credits/sources.ts), each with its links, and the licences
   it is used under. The Spine Runtimes License and the fonts' SIL Open Font License have to ship
   with the site word for word; each waits behind its disclosure at the foot of the page. */

function Links({ links }: { links: string[] }) {
  return (
    <span className="credits-links">
      {links.map((href) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">{linkLabel(href)}</a>)}
    </span>
  );
}

export default function CreditsPage() {
  const endfield = usePageEdition() === 'endfield';
  const link = useEditionHref();
  const t = useSiteText(INFO_TEXT);
  // The licences fold at the foot of the page: closing one while reading it must not shorten the
  // page under the reader (ui-primitives rule 12), so each fold is a React commit the floor sees.
  const floor = useHeightFloor('credits');
  const [open, setOpen] = useState({ spine: false, ofl: false });
  const toggle = (key: 'spine' | 'ofl') => (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    setOpen((o) => ({ ...o, [key]: !o[key] }));
  };
  /* The browser can still open a fold itself (find in page): keep the state in step with it. */
  const sync = (key: 'spine' | 'ofl') => (event: SyntheticEvent<HTMLDetailsElement>) => {
    const isOpen = event.currentTarget.open;
    setOpen((o) => (o[key] === isOpen ? o : { ...o, [key]: isOpen }));
  };
  const families = WEBFONTS.map((font) => font.family);
  /** "A, B and C". */
  const fonts = families.length > 1
    ? t('credits.listLast', { rest: families.slice(0, -1).join(t('credits.listJoin')), last: families[families.length - 1] })
    : families.join('');
  return (
    <>
      <PageMeta title={t('credits.title')} description={t('credits.description')} path={link('/credits')} />
      <PageHeader eyebrow={t(endfield ? 'endfield.credits.eyebrow' : 'credits.eyebrow')} title={t('credits.heading')}
        sub={t('credits.sub')} />
      <main>
        <section className="op-section">
          <p className="credits-intro">{t(endfield ? 'endfield.credits.intro' : 'credits.intro')}</p>
        </section>

        {(endfield ? ENDFIELD_CREDIT_GROUPS : CREDIT_GROUPS).map((group) => (
          <section key={group.id} className="op-section" aria-labelledby={`credits-${group.id}`}>
            <h2 id={`credits-${group.id}`}>{Object.hasOwn(INFO_TEXT.messages, `credits.group.${group.id}`) ? t(`credits.group.${group.id}` as 'credits.group.game') : group.title}</h2>
            <ul className="credits-list">
              {group.sources.map((source) => (
                <li key={source.name}>
                  <span className="credits-name">{source.name}</span>
                  <Links links={source.links} />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="op-section" aria-labelledby="credits-arkpedia">
          <h2 id="credits-arkpedia">{t('credits.own')}</h2>
          <ul className="credits-list">
            {OWN_REPOSITORIES.map((href) => <li key={href}><Links links={[href]} /></li>)}
          </ul>
        </section>

        <section className="op-section" id="licences" aria-labelledby="credits-licences">
          <h2 id="credits-licences">{t('credits.licences')}</h2>
          <div ref={floor.ref}>
            <p className="credits-copy">
              {t('credits.spine')}{' '}
              <a href="https://esotericsoftware.com/spine-runtimes-license" target="_blank" rel="noopener noreferrer">{t('credits.licence')}</a>
              {' · '}
              <a href="https://github.com/EsotericSoftware/spine-runtimes/tree/3.8" target="_blank" rel="noopener noreferrer">{t('credits.source')}</a>
            </p>
            <details className="credits-disclosure" open={open.spine} onToggle={sync('spine')}>
              <summary onClick={toggle('spine')}>{t('credits.spineLicence')}</summary>
              <pre className="credits-licence">{SPINE_RUNTIMES_LICENSE}</pre>
            </details>
            <div className="credits-fonts">
              <p className="credits-copy">{t('credits.fonts', { fonts })}</p>
              <ul className="credits-list">
                {WEBFONTS.map((font) => (
                  <li key={font.family}>
                    <span className="credits-name">{font.family}</span>
                    <span className="credits-notice">{font.copyright}</span>
                    <Links links={[font.link]} />
                  </li>
                ))}
              </ul>
              <details className="credits-disclosure" open={open.ofl} onToggle={sync('ofl')}>
                <summary onClick={toggle('ofl')}>{t('credits.ofl')}</summary>
                <pre className="credits-licence">{SIL_OPEN_FONT_LICENSE}</pre>
              </details>
            </div>
            {floor.spacer}
          </div>
        </section>
      </main>
    </>
  );
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
