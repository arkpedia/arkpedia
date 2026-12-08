import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import styles from '@/styles/errors/error.module.css';

const RECOVERY_ROUTES = [
  {
    href: '/',
    tag: 'Command // Overview',
    title: 'Home',
    desc: 'Return to the main Rhodes Island dashboard and current highlights.',
  },
  {
    href: '/operators',
    tag: 'Database // Roster',
    title: 'Operators',
    desc: 'Browse the operator archive, skills, modules and outfits.',
  },
  {
    href: '/schedule',
    tag: 'Timeline // Events',
    title: 'Schedule',
    desc: 'View active events, banners and upcoming Global/CN windows.',
  },
  {
    href: '/support',
    tag: 'Contact // Feedback',
    title: 'Support',
    desc: 'Report a persistent issue or reach the Arkpedia maintainers.',
  },
] as const;

/**
 * A server error, in the site's own frame rather than Next's default black page.
 * Static on purpose: this is what renders when rendering itself went wrong, so it
 * must not depend on data, the content release or anything else that can fail.
 */
export default function ServerErrorPage() {
  const discovery = usePageDiscovery();
  const visibleRoutes = RECOVERY_ROUTES.filter(route => pageIsDisclosed(route.href, discovery));
  return (
    <>
      <PageMeta title="Something went wrong" description="Arkpedia hit an error loading this page." noindex />
      <PageHeader
        eyebrow="Rhodes Island // Error 500"
        title="Something went wrong"
        sub="This page failed to load. Try again in a moment; if it keeps happening, the page is broken on our side."
      />
      <main>
        <section className="op-section">
          <div className={`panel ${styles.diagnosticPanel}`}>
            <div className={styles.codeTile}>
              <span className={styles.codeEyebrow}>HTTP Status</span>
              <span className={styles.codeNumber}>500</span>
              <span className={`${styles.statusTag} ${styles.statusFault}`}>System fault</span>
            </div>
            <div className={styles.diagnosticBody}>
              <p className={styles.diagnosticLead}>
                An unexpected error interrupted this terminal session. Reload to retry the request, or jump to another
                section while we investigate.
              </p>
              <div className={styles.telemetryRow}>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>Code</span>
                  <span className={styles.telemetryVal}>INTERNAL_SERVER_ERROR</span>
                </span>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>Recovery</span>
                  <span className={styles.telemetryVal}>Retry request or return to base</span>
                </span>
              </div>
              <nav className="error-page-links" aria-label="Primary recovery actions">
                <button type="button" className="btn primary btn-sm" onClick={() => window.location.reload()}>
                  Try Again
                </button>
                <Link prefetch={false} href="/" className="btn ghost btn-sm">Return Home</Link>
              </nav>
            </div>
          </div>
        </section>

        {visibleRoutes.length > 0 && (
          <section className="op-section">
            <h2>Quick navigation</h2>
            <nav className={styles.routeGrid} aria-label="Where to go instead">
              {visibleRoutes.map(route => (
                <Link key={route.href} prefetch={false} href={route.href} className={styles.routeCard}>
                  <span className={styles.routeTag}>{route.tag}</span>
                  <span className={styles.routeTitle}>{route.title}</span>
                  <p className={styles.routeDesc}>{route.desc}</p>
                </Link>
              ))}
            </nav>
          </section>
        )}
      </main>
    </>
  );
}
