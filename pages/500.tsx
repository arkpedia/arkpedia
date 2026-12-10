import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import ErrorScreen from '@/components/errors/ErrorScreen';

const RECOVERY_ROUTES = [
  {
    href: '/',
    title: 'error.home',
    desc: 'error.route.home.500',
  },
  {
    href: '/operators',
    title: 'error.operators',
    desc: 'error.route.operators.500',
  },
  {
    href: '/schedule',
    title: 'error.schedule',
    desc: 'error.route.schedule.500',
  },
  {
    href: '/support',
    title: 'error.route.support.title',
    desc: 'error.route.support.500',
  },
] as const satisfies readonly { href: string; title: keyof typeof INFO_TEXT.messages; desc: keyof typeof INFO_TEXT.messages }[];

/**
 * A server error, in the site's own frame rather than Next's default black page.
 * Static on purpose: this is what renders when rendering itself went wrong, so it
 * must not depend on data, the content release or anything else that can fail.
 */
export default function ServerErrorPage() {
  const t = useSiteText(INFO_TEXT);
  const discovery = usePageDiscovery();
  const visibleRoutes = RECOVERY_ROUTES.filter(route => pageIsDisclosed(route.href, discovery));
  return (
    <>
      <PageMeta title={t('error.500.title')} description={t('error.500.description')} noindex />
      <PageHeader
        title={t('error.500.heading')}
        sub={t('error.500.sub')}
      />
      <main>
        <ErrorScreen
          status="500"
          lead={t('error.500.lead')}
          actions={<nav className="error-page-links" aria-label={t('error.recoveryActions')}>
            <button type="button" className="btn primary btn-sm" onClick={() => window.location.reload()}>{t('error.tryAgain')}</button>
            <Link prefetch={false} href="/" className="btn ghost btn-sm">{t('error.returnHome')}</Link>
          </nav>}
          routesHeading={t('error.quickNav')}
          routesLabel={t('error.instead')}
          routes={visibleRoutes.map((route) => ({ href: route.href, title: t(route.title), description: t(route.desc) }))}
        />
      </main>
    </>
  );
}
