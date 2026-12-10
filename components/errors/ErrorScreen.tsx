import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from '@/styles/errors/error.module.css';

export interface ErrorRoute { href: string; title: string; description: string }

/**
 * The /404 and /500 body: the status number in the corner brackets the Operator Guesser
 * frames its unknown operator with (a page we could not identify), a plain sentence on what
 * to do, the actions, and a short list of places to carry on from.
 *
 * It used to be a terminal readout -- "HTTP Status", "Signal lost", a code and a
 * "recovery" line, and route cards tagged "Database // Roster" -- which said the same
 * thing three times in costume. On arrival the brackets close in on the number
 * (motion.css, [data-error-frame]); under reduced motion they are simply there.
 */
export default function ErrorScreen({ status, lead, actions, routesLabel, routesHeading, routes }: {
  status: '404' | '500';
  lead: string;
  actions: ReactNode;
  routesLabel: string;
  routesHeading: string;
  routes: readonly ErrorRoute[];
}) {
  return <>
    <section className="op-section">
      <div className={`panel ${styles.lost}`}>
        <div className={styles.status} data-error-frame aria-hidden="true">
          <svg viewBox="0 0 160 120" fill="none" preserveAspectRatio="none">
            <path d="M2 26V2h26M132 2h26v24M2 94v24h26M132 118h26V94" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          <span>{status}</span>
        </div>
        <div className={styles.body}>
          <p className={styles.lead}>{lead}</p>
          {actions}
        </div>
      </div>
    </section>
    {routes.length > 0 && <section className="op-section">
      <h2>{routesHeading}</h2>
      <nav aria-label={routesLabel}>
        <ul className={styles.routes}>
          {routes.map((route) => <li key={route.href}>
            <Link prefetch={false} href={route.href} className={styles.route}>
              <span className={styles.routeTitle}>{route.title}</span>
              <span className={styles.routeDesc}>{route.description}</span>
              <span className={styles.routeArrow} aria-hidden="true">→</span>
            </Link>
          </li>)}
        </ul>
      </nav>
    </section>}
  </>;
}
