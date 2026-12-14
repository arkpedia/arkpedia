import { useEffect, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/**
 * Not found. Without this file Next rendered its own page: pure black with white
 * text under the site's nav, whatever the theme -- the one screen on the site that
 * ignored every token. Static (no data), so it is exported at build time and costs
 * nothing to serve.
 */
export default function NotFoundPage() {
  const t = useSiteText(INFO_TEXT);
  // The last part of a dead address is usually the record the reader wanted (an old bookmark, a
  // renamed operator or event): offer it to search, after hydration so the static page is unchanged.
  const [guess, setGuess] = useState('');
  useEffect(() => {
    const last = window.location.pathname.split('/').filter(Boolean).pop() ?? '';
    if (last === '404') return;
    // The label is shortened to 32 characters (the button is uppercase and spaced, and one long
    // word would run past a phone's width); the search takes the whole guess.
    try { setGuess(decodeURIComponent(last).replace(/[-_+]+/g, ' ').trim().slice(0, 60)); } catch { /* a malformed escape: no guess */ }
  }, []);
  return (
    <>
      <PageMeta title={t('error.404.title')} description={t('error.404.description')} noindex />
      <PageHeader
        eyebrow={t('error.404.eyebrow')}
        title={t('error.404.heading')}
        sub={t('error.404.sub')}
      />
      <main>
        <nav className="error-page-links" aria-label={t('error.instead')}>
          <Link prefetch={false} href="/" className="btn primary">{t('error.home')}</Link>
          <Link prefetch={false} href="/operators" className="btn">{t('error.operators')}</Link>
          <Link prefetch={false} href="/schedule" className="btn">{t('error.schedule')}</Link>
          <Link prefetch={false} href="/stages" className="btn">{t('error.stages')}</Link>
          {guess && <Link prefetch={false} href={{ pathname: '/search', query: { s: guess } }} className="btn">{t('error.searchFor', { query: guess.length > 32 ? `${guess.slice(0, 31).trimEnd()}…` : guess })}</Link>}
        </nav>
      </main>
    </>
  );
}
