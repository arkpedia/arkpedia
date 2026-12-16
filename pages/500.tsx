import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import { useRouter } from 'next/router';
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
  const router = useRouter();
  // asPath is the address that failed. Asked for again in the same document, so music keeps
  // playing. The router cannot do that twice: it rejects when the data fails again (it will not
  // load the address it is already at), and an address with a #hash it only scrolls. Both
  // reload the page, so a press always asks again.
  const retry = () => {
    const again = router.asPath.includes('#') ? Promise.reject() : router.replace(router.asPath);
    again.catch(() => window.location.reload());
  };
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
            <button type="button" className="primary btn-sm" onClick={retry}>{t('error.tryAgain')}</button>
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
