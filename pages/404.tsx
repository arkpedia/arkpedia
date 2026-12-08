import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import styles from '@/styles/errors/error.module.css';

const RECOVERY_ROUTES = [
  {
    href: '/operators',
    tag: 'Database // Roster',
    title: 'Operators',
    desc: 'Browse operator kits, stats, skills, modules and voice lines.',
  },
  {
    href: '/schedule',
    tag: 'Timeline // Events',
    title: 'Schedule',
    desc: 'Check active events, upcoming banners and calendar windows.',
  },
  {
    href: '/stages',
    tag: 'Terminal // Maps',
    title: 'Stages',
    desc: 'Inspect stage maps, enemy deployments and farming drop rates.',
  },
  {
    href: '/search',
    tag: 'Index // Lookup',
    title: 'Search',
    desc: 'Search across operators, events, outfits, stages and guides.',
  },
] as const;

/**
 * Not found. Without this file Next rendered its own page: pure black with white
 * text under the site's nav, whatever the theme -- the one screen on the site that
 * ignored every token. Static (no data), so it is exported at build time and costs
 * nothing to serve.
 */
export default function NotFoundPage() {
  const discovery = usePageDiscovery();
  const visibleRoutes = RECOVERY_ROUTES.filter(route => pageIsDisclosed(route.href, discovery));
  const showSearch = pageIsDisclosed('/search', discovery);
  return (
    <>
      <PageMeta title="Page not found" description="The page you asked for is not on Arkpedia." noindex />
      <PageHeader
        eyebrow="Rhodes Island // Error 404"
        title="Page not found"
        sub="Nothing lives at this address. It may have moved, or the link may be mistyped."
      />
      <main>
        <section className="op-section">
          <div className={`panel ${styles.diagnosticPanel}`}>
            <div className={styles.codeTile}>
              <span className={styles.codeEyebrow}>HTTP Status</span>
              <span className={styles.codeNumber}>404</span>
              <span className={styles.statusTag}>Signal lost</span>
            </div>
            <div className={styles.diagnosticBody}>
              <p className={styles.diagnosticLead}>
                The requested archive coordinate could not be resolved. Check the URL for typos, or return to one of the
                main Rhodes Island terminals below.
              </p>
              <div className={styles.telemetryRow}>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>Code</span>
                  <span className={styles.telemetryVal}>NOT_FOUND</span>
                </span>
                <span className={styles.telemetryItem}>
                  <span className={styles.telemetryKey}>Recovery</span>
                  <span className={styles.telemetryVal}>Return to base or search index</span>
                </span>
              </div>
              <nav className="error-page-links" aria-label="Primary recovery actions">
                <Link prefetch={false} href="/" className="btn primary btn-sm">Return Home</Link>
                {showSearch && <Link prefetch={false} href="/search" className="btn ghost btn-sm">Search Arkpedia</Link>}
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
