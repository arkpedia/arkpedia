import { useEffect, useState } from 'react';

/** Longer than the longest staggered mark (motion.css), after which the marks come off; a
 *  caller whose marks run longer passes its own. */
const MARK_MS = 600;

/**
 * Which of a few values the reader's last press changed, so only those play a short
 * animation (styles/core/motion.css): the operator page's range tiles and stat readouts.
 * Never on the first render, and not for a change the caller does not arm (a slider under
 * the hand, data arriving), which clears the last press's marks instead.
 *
 * `mark(key)` is 'a' or 'b' for a value the last armed change touched and undefined for the
 * rest. The two letters alternate per change, with twin keyframes behind them, so a value
 * changed by two presses in a row plays again without being remounted.
 *
 * The marks come off once their animation is over, so a box shown again later (an animation
 * restarts when its element comes back from display: none) plays nothing.
 *
 * Worked out while rendering, with the state-in-render pattern (OperatorArtworkCaption has
 * it too), not a ref: under StrictMode's double render a ref would see the change on the
 * first pass only, and an effect would paint one resting frame first.
 */
export function useFresh(values: Record<string, string | number>, armed: boolean, ms = MARK_MS) {
  const signature = JSON.stringify(values);
  const [state, setState] = useState({ signature, values, fresh: [] as string[], turn: 0 });
  if (state.signature !== signature) {
    const fresh = armed ? Object.keys(values).filter(key => values[key] !== state.values[key]) : [];
    setState({ signature, values, fresh, turn: fresh.length ? state.turn + 1 : state.turn });
  }
  const { turn } = state;
  const marked = state.fresh.length > 0;
  useEffect(() => {
    if (!marked) return;
    const timer = setTimeout(() => setState(current => (current.turn === turn ? { ...current, fresh: [] } : current)), ms);
    return () => clearTimeout(timer);
  }, [turn, marked, ms]);
  const letter: 'a' | 'b' = state.turn % 2 ? 'a' : 'b';
  return {
    /** The keys the last armed change touched, in the caller's order: the same array until the
     *  marks change, so a memo'd child can take it whole. */
    keys: state.fresh,
    letter,
    mark: (key: string): 'a' | 'b' | undefined => (state.fresh.includes(key) ? letter : undefined),
    /** The value's place among those that changed, in the order the caller listed them. */
    order: (key: string) => state.fresh.indexOf(key),
  };
}
