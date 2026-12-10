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
    href: '/operators',
    title: 'error.operators',
    desc: 'error.route.operators.404',
  },
  {
    href: '/schedule',
    title: 'error.schedule',
    desc: 'error.route.schedule.404',
  },
  {
    href: '/stages',
    title: 'error.stages',
    desc: 'error.route.stages.404',
  },
  {
    href: '/search',
    title: 'search.title',
    desc: 'error.route.search.404',
  },
] as const satisfies readonly { href: string; title: keyof typeof INFO_TEXT.messages; desc: keyof typeof INFO_TEXT.messages }[];

/**
 * Not found. Without this file Next rendered its own page: pure black with white
 * text under the site's nav, whatever the theme -- the one screen on the site that
 * ignored every token. Static (no data), so it is exported at build time and costs
 * nothing to serve.
 */
export default function NotFoundPage() {
  const t = useSiteText(INFO_TEXT);
  const discovery = usePageDiscovery();
  const visibleRoutes = RECOVERY_ROUTES.filter(route => pageIsDisclosed(route.href, discovery));
  const showSearch = pageIsDisclosed('/search', discovery);
  return (
    <>
      <PageMeta title={t('error.404.title')} description={t('error.404.description')} noindex />
      <PageHeader
        title={t('error.404.heading')}
        sub={t('error.404.sub')}
      />
      <main>
        <ErrorScreen
          status="404"
          lead={t('error.404.lead')}
          actions={<nav className="error-page-links" aria-label={t('error.recoveryActions')}>
            <Link prefetch={false} href="/" className="btn primary btn-sm">{t('error.returnHome')}</Link>
            {showSearch && <Link prefetch={false} href="/search" className="btn ghost btn-sm">{t('search.title')}</Link>}
          </nav>}
          routesHeading={t('error.quickNav')}
          routesLabel={t('error.instead')}
          routes={visibleRoutes.map((route) => ({ href: route.href, title: t(route.title), description: t(route.desc) }))}
        />
      </main>
    </>
  );
}
