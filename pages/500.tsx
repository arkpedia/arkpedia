import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import styles from '@/styles/errors/error.module.css';

/** The status as the server names it: an identifier, the same in every language. */
const STATUS_CODE = 'INTERNAL_SERVER_ERROR';

const RECOVERY_ROUTES = [
  {
    href: '/',
    tag: 'error.route.home.tag',
    title: 'error.home',
    desc: 'error.route.home.500',
  },
  {
    href: '/operators',
    tag: 'error.route.operators.tag',
    title: 'error.operators',
    desc: 'error.route.operators.500',
  },
  {
    href: '/schedule',
    tag: 'error.route.schedule.tag',
    title: 'error.schedule',
    desc: 'error.route.schedule.500',
  },
  {
    href: '/support',
    tag: 'error.route.support.tag',
    title: 'error.route.support.title',
    desc: 'error.route.support.500',
  },
] as const satisfies readonly { href: string; tag: keyof typeof INFO_TEXT.messages; title: keyof typeof INFO_TEXT.messages; desc: keyof typeof INFO_TEXT.messages }[];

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
        eyebrow={t('error.500.eyebrow')}
        title={t('error.500.heading')}
        sub={t('error.500.sub')}
      />
      <main>
        <section className="op-section">
          <div className={`panel ${styles.diagnosticPanel}`}>
            <div className={styles.codeTile}>
              <span className={styles.codeEyebrow}>{t('error.httpStatus')}</span>
              <span className={styles.codeNumber}>500</span>
              <span className={`${styles.statusTag} ${styles.statusFault}`}>{t('error.500.status')}</span>
            </div>
            <div className={styles.diagnosticBody}>
              <p className={styles.diagnosticLead}>{t('error.500.lead')}</p>
              <div className={styles.telemetryRow}>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>{t('error.code')}</span>
                  <span className={styles.telemetryVal}>{STATUS_CODE}</span>
                </span>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>{t('error.recovery')}</span>
                  <span className={styles.telemetryVal}>{t('error.500.recovery')}</span>
                </span>
              </div>
              <nav className="error-page-links" aria-label={t('error.recoveryActions')}>
                <button type="button" className="btn primary btn-sm" onClick={() => window.location.reload()}>
                  {t('error.tryAgain')}
                </button>
                <Link prefetch={false} href="/" className="btn ghost btn-sm">{t('error.returnHome')}</Link>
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
