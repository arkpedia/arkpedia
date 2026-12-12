import Link from 'next/link';
import type { GetStaticProps } from 'next';
import { useEffect, useRef, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import SiteUpdateContent from '@/components/site-updates/SiteUpdateContent';
import { siteTablesStaticProps } from '@/lib/content/server';
import { finishWelcome } from '@/lib/onboarding/welcome';
import styles from '@/components/site-updates/Intro.module.css';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/** Each step's words are INFO_TEXT intro.<key>.*. */
const steps = [
  { key: 'step1', href: '/operators' },
  { key: 'step2', href: '/schedule' },
  { key: 'step3', href: '/pull-planner' },
  { key: 'step4', href: '/account' },
] as const;

export default function IntroPage() {
  const [index, setIndex] = useState(0);
  const t = useSiteText(INFO_TEXT);
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const step = steps[index];
  const last = index === steps.length - 1;

  // Taking the tour answers the home page's first-visit welcome too.
  useEffect(() => { finishWelcome(); }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    title.current?.focus();
  }, [index]);

  return <div className={styles.frame}>
    <PageMeta title={t('intro.title')} description={t('intro.description')} noindex />
    <PageHeader title={t('intro.heading')} slim />
    <main>
      <section className={`panel ${styles.step}`} aria-labelledby="intro-step-title">
        <div className={styles.heading}>
          <h2 ref={title} tabIndex={-1} className="entity-title" id="intro-step-title">{t(`intro.${step.key}.title`)}</h2>
          <span className="hint" aria-label={t('intro.step', { step: index + 1, total: steps.length })}>{index + 1} / {steps.length}</span>
        </div>
        <div className={styles.progress}>
          {steps.map(({ key }, i) => {
            const label = t(`intro.${key}.title`);
            return <button key={key} type="button" className="ghost btn-sm"
              aria-current={index === i ? 'step' : undefined}
              aria-label={`${t('intro.step', { step: i + 1, total: steps.length })} · ${label}`}
              title={label} data-reached={i <= index || undefined} onClick={() => setIndex(i)}>
              {i + 1}
            </button>;
          })}
        </div>
        <p>{t(`intro.${step.key}.description`)}</p>
        {step.key === 'step3' && <SiteUpdateContent content={{ title: '', body: '', major: false, images: [
          { src: '/site-updates/tools-menu-desktop.png', alt: t('intro.step3.desktopAlt'), device: 'desktop' },
          { src: '/site-updates/tools-menu-mobile.png', alt: t('intro.step3.mobileAlt'), device: 'mobile' },
        ] }} />}
        <div><Link className="ghost btn-sm" href={step.href}>{t(`intro.${step.key}.action`)}</Link></div>
        <div className={styles.controls}>
          {index === 0 ? <Link className="ghost btn-sm" href="/">{t('intro.skip')}</Link>
            : <button className="ghost btn-sm" type="button" onClick={() => setIndex(index - 1)}>{t('intro.back')}</button>}
          {last ? <Link className="btn primary btn-sm" href="/">{t('intro.finish')}</Link>
            : <button className="primary btn-sm" type="button" onClick={() => setIndex(index + 1)}>{t('intro.next')}</button>}
        </div>
      </section>
    </main>
  </div>;
}

export const getStaticProps: GetStaticProps = context => siteTablesStaticProps(context);
