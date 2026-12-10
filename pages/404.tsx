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
        </nav>
      </main>
    </>
  );
}
