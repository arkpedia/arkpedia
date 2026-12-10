import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import styles from '@/styles/errors/error.module.css';

/** The status as the server names it: an identifier, the same in every language. */
const STATUS_CODE = 'NOT_FOUND';

const RECOVERY_ROUTES = [
  {
    href: '/operators',
    tag: 'error.route.operators.tag',
    title: 'error.operators',
    desc: 'error.route.operators.404',
  },
  {
    href: '/schedule',
    tag: 'error.route.schedule.tag',
    title: 'error.schedule',
    desc: 'error.route.schedule.404',
  },
  {
    href: '/stages',
    tag: 'error.route.stages.tag',
    title: 'error.stages',
    desc: 'error.route.stages.404',
  },
  {
    href: '/search',
    tag: 'error.route.search.tag',
    title: 'search.title',
    desc: 'error.route.search.404',
  },
] as const satisfies readonly { href: string; tag: keyof typeof INFO_TEXT.messages; title: keyof typeof INFO_TEXT.messages; desc: keyof typeof INFO_TEXT.messages }[];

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
        eyebrow={t('error.404.eyebrow')}
        title={t('error.404.heading')}
        sub={t('error.404.sub')}
      />
      <main>
        <section className="op-section">
          <div className={`panel ${styles.diagnosticPanel}`}>
            <div className={styles.codeTile}>
              <span className={styles.codeEyebrow}>{t('error.httpStatus')}</span>
              <span className={styles.codeNumber}>404</span>
              <span className={styles.statusTag}>{t('error.404.status')}</span>
            </div>
            <div className={styles.diagnosticBody}>
              <p className={styles.diagnosticLead}>{t('error.404.lead')}</p>
              <div className={styles.telemetryRow}>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>{t('error.code')}</span>
                  <span className={styles.telemetryVal}>{STATUS_CODE}</span>
                </span>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>{t('error.recovery')}</span>
                  <span className={styles.telemetryVal}>{t('error.404.recovery')}</span>
                </span>
              </div>
              <nav className="error-page-links" aria-label={t('error.recoveryActions')}>
                <Link prefetch={false} href="/" className="btn primary btn-sm">{t('error.returnHome')}</Link>
                {showSearch && <Link prefetch={false} href="/search" className="btn ghost btn-sm">{t('search.title')}</Link>}
              </nav>
            </div>
          </div>
        </section>

        {visibleRoutes.length > 0 && (
          <section className="op-section">
            <h2>{t('error.quickNav')}</h2>
            <nav className={styles.routeGrid} aria-label={t('error.instead')}>
              {visibleRoutes.map(route => (
                <Link key={route.href} prefetch={false} href={route.href} className={styles.routeCard}>
                  <span className={styles.routeTag}>{t(route.tag)}</span>
                  <span className={styles.routeTitle}>{t(route.title)}</span>
                  <p className={styles.routeDesc}>{t(route.desc)}</p>
                </Link>
              ))}
            </nav>
          </section>
        )}
      </main>
    </>
  );
}
