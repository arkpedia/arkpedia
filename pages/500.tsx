import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

/**
 * A server error, in the site's own frame rather than Next's default black page.
 * Static on purpose: this is what renders when rendering itself went wrong, so it
 * must not depend on data, the content release or anything else that can fail.
 */
export default function ServerErrorPage() {
  const t = useSiteText(INFO_TEXT);
  return (
    <>
      <PageMeta title={t('error.500.title')} description={t('error.500.description')} noindex />
      <PageHeader
        eyebrow={t('error.500.eyebrow')}
        title={t('error.500.heading')}
        sub={t('error.500.sub')}
      />
      <main>
        <nav className="error-page-links" aria-label={t('error.instead')}>
          <Link prefetch={false} href="/" className="btn primary">{t('error.home')}</Link>
          <Link prefetch={false} href="/operators" className="btn">{t('error.operators')}</Link>
        </nav>
      </main>
    </>
  );
}
