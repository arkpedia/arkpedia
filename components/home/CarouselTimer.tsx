import type { CSSProperties } from 'react';

/**
 * The hairline under a home carousel (Events, Community) that fills over the time to its next
 * turn, so the turn and its hold are legible. JS stays the clock: the panel keys this by each
 * start of its timer, so every turn and every release starts the line from empty, and a hold
 * hides it, since the count starts over on release. styles/core/motion.css draws the fill;
 * under reduced motion automatic turns stop and the panel stays on the reader's selection.
 */
export default function CarouselTimer({ ms, held }: { ms: number; held: boolean }) {
  return <span className="front-carousel-timer" aria-hidden="true" data-held={held ? '' : undefined}
    style={{ '--turn-ms': `${ms}ms` } as CSSProperties} />;
}
