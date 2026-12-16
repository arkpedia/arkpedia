import { useEffect, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import ErrorScreen, { ErrorActionLabel } from '@/components/errors/ErrorScreen';
import { usePlaces } from '@/components/info/usePlaces';
import { INFO_TEXT } from '@/components/info/strings';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { useSiteText } from '@/lib/i18n/useSiteText';

const PLACES = ['/operators', '/schedule', '/stages', '/search'] as const;

/**
 * Not found. Without this file Next rendered its own page: pure black with white
 * text under the site's nav, whatever the theme -- the one screen on the site that
 * ignored every token. Static (no data), so it is exported at build time and costs
 * nothing to serve.
 */
export default function NotFoundPage() {
  const t = useSiteText(INFO_TEXT);
  const places = usePlaces(PLACES);
  const searchShown = pageIsDisclosed('/search', usePageDiscovery());
  // The last part of a dead address is usually the record the reader wanted (an old bookmark, a
  // renamed operator or event): the Search action takes it up after hydration, so the static page
  // is unchanged and, in the action's own place, nothing moves.
  const [guess, setGuess] = useState('');
  useEffect(() => {
    const last = window.location.pathname.split('/').filter(Boolean).pop() ?? '';
    if (last === '404') return;
    // The label is shortened to 24 characters (the button is uppercase and spaced, and one long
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
        <ErrorScreen
          status="404"
          lead={t('error.404.lead')}
          actions={<>
            <Link prefetch={false} href="/" className="btn primary btn-sm">{t('error.home')}</Link>
            {searchShown && (
              <Link prefetch={false} href={guess ? { pathname: '/search', query: { s: guess } } : '/search'} className="btn ghost btn-sm">
                <ErrorActionLabel>{guess ? t('error.searchFor', { query: guess.length > 24 ? `${guess.slice(0, 23).trimEnd()}…` : guess }) : t('search.title')}</ErrorActionLabel>
              </Link>
            )}
          </>}
          routesHeading={t('error.quickNav')}
          routesLabel={t('error.instead')}
          routes={places}
        />
      </main>
    </>
  );
}
