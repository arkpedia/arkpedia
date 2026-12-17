import { createContext, useContext, type CSSProperties } from 'react';
import { useFresh } from '@/lib/ui/useFresh';

/**
 * Whether a page's readouts may acknowledge a change: set by the page once the reader has
 * edited something in it, so the numbers settling as its data arrives (a saved plan, an
 * import, a worker's first result) never flash.
 */
export const ReadoutArm = createContext(false);

/**
 * A recalculated number that says it changed (styles/core/motion.css, "readout tick"): the new
 * value lands from a little above and brighter, with a hairline under it. `index` delays it,
 * so readouts down a list tick in order, the way a change flows from row to row. Never on the
 * first render, and `quiet` lets a placeholder ('…') in without a tick. The box is the same
 * with motion on or off (shared.css draws it inline-block either way).
 */
export default function Readout({ value, index = 0, quiet = false }: { value: string | number; index?: number; quiet?: boolean }) {
  const armed = useContext(ReadoutArm);
  const fresh = useFresh({ value }, armed && !quiet);
  const tick = fresh.mark('value');
  return <span data-readout="" data-tick={tick} style={tick ? { '--tick-i': index } as CSSProperties : undefined}>{value}</span>;
}
