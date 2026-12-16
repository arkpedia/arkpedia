import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import ErrorScreen from '@/components/errors/ErrorScreen';
import { usePlaces } from '@/components/info/usePlaces';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

const PLACES = ['/operators', '/schedule', '/stages', '/support'] as const;

/**
 * A server error, in the site's own frame rather than Next's default black page.
 * Static on purpose: this is what renders when rendering itself went wrong, so it
 * must not depend on data, the content release or anything else that can fail.
 */
export default function ServerErrorPage() {
  const t = useSiteText(INFO_TEXT);
  const places = usePlaces(PLACES);
  return (
    <>
      <PageMeta title={t('error.500.title')} description={t('error.500.description')} noindex />
      <PageHeader
        eyebrow={t('error.500.eyebrow')}
        title={t('error.500.heading')}
        sub={t('error.500.sub')}
      />
      <main>
        <ErrorScreen
          status="500"
          lead={t('error.500.lead')}
          actions={<>
            <button type="button" className="primary btn-sm" onClick={() => window.location.reload()}>{t('error.tryAgain')}</button>
            <Link prefetch={false} href="/" className="btn ghost btn-sm">{t('error.home')}</Link>
          </>}
          routesHeading={t('error.quickNav')}
          routesLabel={t('error.instead')}
          routes={places}
        />
      </main>
    </>
  );
}
