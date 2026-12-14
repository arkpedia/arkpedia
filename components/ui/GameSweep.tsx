import styles from './GameSweep.module.css';

export type SweepGame = 'arknights' | 'endfield';

/**
 * The tactical ~900ms full-viewport sweep played on an explicit Arknights <-> Endfield switch:
 * left to right towards Endfield, right to left towards Arknights. Pointer-transparent,
 * aria-hidden and GPU-composited (transform + opacity, styles/core/motion.css).
 *
 * `leave` is the header's switch to the other site: the overlay holds at the end instead of
 * fading, with the destination's ground drawn in behind the beam, so the page is covered when
 * the browser swaps documents. The arriving site plays the second half (lib/edition/editions.ts).
 * Under reduced motion only that cover shows, without movement.
 *
 * `accent` names the palette the beam is drawn in when the page's own accent belongs to the
 * other game: Endfield yellow on Arkpedia (`.endfield-poll`), Arkpedia teal on the Endfield site
 * (`.arknights-accent`), both in styles/core/shared.css.
 */
export default function GameSweep({ game, stamp, leave = false, accent = 'page', onAnimationEnd }: {
  game: SweepGame;
  stamp: string;
  leave?: boolean;
  accent?: 'page' | 'endfield' | 'arknights';
  onAnimationEnd?: () => void;
}) {
  const palette = accent === 'endfield' ? ' endfield-poll' : accent === 'arknights' ? ' arknights-accent' : '';
  return (
    <div
      className={`${styles.sweep}${palette}`}
      data-game-sweep={game}
      data-game-sweep-leave={leave ? '' : undefined}
      aria-hidden="true"
      onAnimationEnd={(event) => { if (event.target === event.currentTarget) onAnimationEnd?.(); }}
    >
      {leave && <span className={styles.veil} data-game-sweep-veil="" />}
      <span className={styles.beam} data-game-sweep-beam="" />
      <span className={styles.stamp} data-game-sweep-stamp="">{stamp}</span>
    </div>
  );
}
