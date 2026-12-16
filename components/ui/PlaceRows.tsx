import Link from 'next/link';
import styles from './PlaceRows.module.css';

export interface PlaceRow { href: string; title: string; description: string }

/**
 * Places to carry on from: each row is a link with a page's name over what it holds and an
 * arrow at its end, two to a line and one on a phone. The error pages and /search's landing
 * draw it on both sites. `compact` is the quieter size for a list under something else, and
 * fits three to a line. Its hover fade is in motion.css ([data-place-row]).
 */
export default function PlaceRows({ rows, compact = false }: { rows: readonly PlaceRow[]; compact?: boolean }) {
  return (
    <ul className={`${styles.rows}${compact ? ` ${styles.compact}` : ''}`}>
      {rows.map(({ href, title, description }) => (
        <li key={href}>
          <Link prefetch={false} href={href} className={styles.row} data-place-row>
            <span className={styles.place}>{title}</span>
            <span className={styles.description}>{description}</span>
            <span className={styles.arrow} aria-hidden="true">→</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
