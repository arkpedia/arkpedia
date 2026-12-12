import { forwardRef, useLayoutEffect, useRef, type ReactNode } from 'react';
import { readerActedSinceArrival } from '@/lib/ui/readerInput';
import { replayMotion } from '@/lib/ui/replayMotion';

/**
 * The mark a reader's finished work earns: the plan the depot now covers, the list with
 * every reward claimed. The polls' verdict stamp in green, set beside the sentence that
 * says it (the sentence carries the meaning; the stamp is aria-hidden).
 *
 * It is drawn whenever the state holds. It lands (styles/core/motion.css,
 * data-stamp-arrive) only through useStampArrival: when the state turns true on the same
 * subject after the reader pressed, clicked or typed something. A page's own load, a plan
 * restored from storage, an import arriving or a switch of view shows it still.
 */
export const DoneStamp = forwardRef<HTMLSpanElement, { children: ReactNode }>(function DoneStamp({ children }, ref) {
  return <span ref={ref} className="done-stamp" aria-hidden="true">{children}</span>;
});

/** Plays the stamp's landing when `done` turns true and `subject` is what it was before
 *  (what the plan asks for, which list is open), so finishing lands it and changing what
 *  is being finished does not. Required, so no caller can leave the subject out. */
export function useStampArrival(done: boolean, subject: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useRef<{ done: boolean; subject: string } | null>(null);
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { done, subject };
    if (done && before && !before.done && before.subject === subject && readerActedSinceArrival()) {
      replayMotion(ref.current, 'data-stamp-arrive');
    }
  }, [done, subject]);
  return ref;
}
