import type { ReactNode } from 'react';
import PlaceRows, { type PlaceRow } from '@/components/ui/PlaceRows';
import styles from './ErrorScreen.module.css';

/**
 * The body of a missing or failed page: the status number in corner brackets, what to do, the
 * actions, then a short list of places to carry on from. Both sites draw it, each in its own
 * teal. On arrival the brackets close in on the number (motion.css, [data-error-frame]); under
 * reduced motion they are simply there.
 *
 * `actions` is one line from 721px and one action to a line on a phone, so an action that only
 * learns its words after the page wakes (the 404's search) moves nothing under it: the last one
 * gives way, its ErrorActionLabel ending in an ellipsis.
 */
export default function ErrorScreen({ status, lead, actions, routesHeading, routesLabel, routes }: {
  status: '404' | '500';
  lead: string;
  actions: ReactNode;
  routesHeading: string;
  /** The list's accessible name. */
  routesLabel: string;
  routes: readonly PlaceRow[];
}) {
  return (
    <>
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
            <div className={styles.actions}>{actions}</div>
          </div>
        </div>
      </section>
      {routes.length > 0 && (
        <section className="op-section">
          <h2>{routesHeading}</h2>
          <nav aria-label={routesLabel}><PlaceRows rows={routes} /></nav>
        </section>
      )}
    </>
  );
}

export const ErrorActionLabel = ({ children }: { children: ReactNode }) => <span className={styles.label}>{children}</span>;
