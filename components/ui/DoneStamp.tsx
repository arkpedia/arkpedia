import { useFresh } from '@/lib/ui/useFresh';

/**
 * The mark a reader's finished work earns: the plan the depot now covers, the list with every
 * reward claimed. The polls' verdict stamp in the green that means done, beside the sentence
 * that says it (the sentence carries the meaning; the stamp is aria-hidden).
 *
 * It is drawn whenever the work is done, and lands (styles/core/motion.css, data-stamp-arrive)
 * only with `arrive`, from useStampArrival: a page's load, a saved plan, an import or a change
 * of view shows it still.
 */
export default function DoneStamp({ arrive, children }: { arrive: 'a' | 'b' | undefined; children: string }) {
  return <span className="done-stamp" data-stamp-arrive={arrive} aria-hidden="true">{children}</span>;
}

/** The stamp's landing: when `done` turns true in the render the reader's own edit produced
 *  (`pressed`, lib/ui/usePressed). Called where it outlives the stamp, which comes and goes. */
export function useStampArrival(done: boolean, pressed: boolean) {
  return useFresh({ done: done ? 1 : 0 }, pressed && done).mark('done');
}
