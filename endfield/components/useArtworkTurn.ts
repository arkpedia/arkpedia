import { useCallback, useEffect, useRef, useState } from 'react';
import { HOLD_MS, SHOWN } from '@/lib/ui/imageArrival';

/** A turn of the operator artwork the reader asked for (styles/core/motion.css, the U5 block). */
export type ArtworkTurn = {
  id: number;
  dir: 'next' | 'prev';
  /** The picture last fully in, drawn by the outgoing layer. */
  from: string;
  /** The cut's run over the stage's height, so it leans 12deg whatever the stage's shape. */
  lean: number;
  /** False while the incoming picture loads: the layer holds the old one up, still. */
  go: boolean;
};

/* Longer than the 320ms cut: if its animation never ends (the rule stopped matching), the old
   picture must not stay over the new one. */
const END_MS = 600;

/*
 * The operator artwork's shutter. A step the reader takes (an arrow, a thumbnail, a swipe, a
 * key) lays the picture last fully shown over the stage and cuts it away the way the turn
 * went, while the incoming one is cut in behind it. The cut waits for the incoming picture,
 * or HOLD_MS at most (imageArrival's own hold), so an uncached step never blanks the stage.
 * Auto-rotation never calls begin(), so its turns stay the plain swap. Under reduced motion
 * nothing is laid over and nothing plays.
 */
export function useArtworkTurn(motion: boolean) {
  const shown = useRef<string | null>(null);
  const pending = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);
  const [turn, setTurn] = useState<ArtworkTurn | null>(null);

  const end = useCallback(() => {
    pending.current = null;
    window.clearTimeout(timer.current);
    setTurn(null);
  }, []);
  const go = useCallback((id: number) => {
    if (pending.current !== id) return;
    pending.current = null;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(end, END_MS);
    setTurn(value => value && value.id === id ? { ...value, go: true } : value);
  }, [end]);

  // A reader who turns motion off mid-turn gets the new picture at once.
  useEffect(() => { if (!motion) end(); }, [motion, end]);
  // Gone mid-hold: a decode settling later must not start the cut, or its end timer.
  useEffect(() => () => { pending.current = null; window.clearTimeout(timer.current); }, []);

  /** Called by the step itself, before the index changes, with the way it goes. */
  function begin(direction: number, stage: HTMLElement | null) {
    const from = shown.current;
    if (!motion || !direction || !from || !stage) return;
    const id = ++seq.current;
    pending.current = id;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => go(id), HOLD_MS);
    setTurn({ id, dir: direction > 0 ? 'next' : 'prev', from, lean: stage.clientHeight * Math.tan(Math.PI / 15), go: false });
  }

  /** The stage picture's ref: notes each picture once it is in, and starts the cut then. */
  const picture = useCallback((img: HTMLImageElement | null) => {
    if (!img) return;
    const id = pending.current;
    // Under the layer: imageArrival would hold it at nothing and fade it up under the cut.
    if (id !== null) img.setAttribute(SHOWN, '');
    const arrived = () => {
      if (!img.isConnected || !img.naturalWidth) return;
      shown.current = img.currentSrc || img.src;
      if (id === null) return;
      // Loaded is not drawn: the img decodes off the main thread, and cutting it in before that
      // shows the gallery's bare ground along the edge. HOLD_MS still caps the wait.
      const start = () => go(id);
      if (typeof img.decode === 'function') img.decode().then(start, start);
      else start();
    };
    if (img.complete) arrived();
    else img.addEventListener('load', arrived, { once: true });
  }, [go]);

  return { turn, begin, picture, end };
}
