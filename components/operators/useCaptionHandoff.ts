import { useEffect, useState } from 'react';

/** Which way an artwork turn goes: the shorter way round, so the next arrow on the last
 *  picture goes on to the first. The operator artwork's wipe and the captions follow it. */
export function turnDirection(from: number, to: number, count: number): 'next' | 'prev' {
  const ahead = ((to - from) % count + count) % count;
  return ahead <= count / 2 ? 'next' : 'prev';
}

/**
 * An artwork caption's handoff (styles/core/motion.css): the leaving caption is kept for
 * 500ms beside the arriving one, and both slide the way the turn went. `id` is what names
 * the picture shown (an outfit's label, an artwork's URL), `index` its place among `count`.
 * Both sites' operator pages use it: OperatorArtworkCaption and Endfield's ArtworkPicker.
 *
 * The caller keys its variants by `revision`, so rapid picks restart the handoff; a caption
 * is never focusable, so remounting one loses nothing.
 */
export function useCaptionHandoff(id: string | null, index: number, count: number) {
  const [motion, setMotion] = useState({ id, index, previous: null as string | null, dir: 'next' as 'next' | 'prev', revision: 0 });
  // Keep the departing caption for the handoff, including rapid successive picks.
  if (motion.id !== id) setMotion({ id, index, previous: motion.id, dir: turnDirection(motion.index, index, count), revision: motion.revision + 1 });
  useEffect(() => {
    if (motion.previous === null) return;
    const timer = setTimeout(() => setMotion(current => current.revision === motion.revision ? { ...current, previous: null } : current), 500);
    return () => clearTimeout(timer);
  }, [motion.previous, motion.revision]);
  return { previous: motion.previous, dir: motion.dir, revision: motion.revision };
}
