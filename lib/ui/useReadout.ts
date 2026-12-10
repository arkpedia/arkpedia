import { useLayoutEffect, useRef } from 'react';
import { replayMotion } from './replayMotion';
import { readerActedSinceArrival } from './readerInput';

/**
 * A computed figure that re-prints when the reader's action changes it: the goal odds, a
 * skin plan's Originite Prime, a plan's sanity. Put the ref
 * on the element holding only the digits (never the icon, unit or label beside them), so
 * the rest of the line stays still. The element must be a block or flex item: `translate`
 * does not move a plain inline span.
 *
 * It plays when the value changes, or when the element first appears, only after the
 * reader has acted on this page (readerInput.ts), so a saved plan or a result arriving on
 * its own never animates. motion.css draws `[data-readout]` (readout-print,
 * from part-way so a total changed on every click never blinks); under reduced motion replayMotion does nothing.
 */
export function useReadout<T extends HTMLElement>(value: unknown) {
  const ref = useRef<T | null>(null);
  const previous = useRef<unknown>(undefined);
  const seen = useRef(false);
  useLayoutEffect(() => {
    const first = !seen.current;
    seen.current = true;
    const changed = !first && !Object.is(previous.current, value);
    previous.current = value;
    if ((first || changed) && readerActedSinceArrival()) replayMotion(ref.current, 'data-readout');
  }, [value]);
  return ref;
}
