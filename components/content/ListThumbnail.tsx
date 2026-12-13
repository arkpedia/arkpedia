import { useCallback, useState } from 'react';
import { ContentImg } from './ContentImage';

// One observer across all lists, including nested scrolling panels. Browsers
// without scrollMargin still report images when they enter the panel.
const margins = { rootMargin: '100px 0px', scrollMargin: '100px 0px' };
const waiting = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

function whenShown(element: Element, reveal: () => void) {
  if (typeof IntersectionObserver !== 'function') return reveal();
  observer ??= new IntersectionObserver((entries, current) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      current.unobserve(target);
      waiting.get(target)?.();
      waiting.delete(target);
    }
  }, margins);
  waiting.set(element, reveal);
  observer.observe(element);
  return () => { waiting.delete(element); observer?.unobserve(element); };
}

export function useListImage(initial: boolean) {
  const [ready, setReady] = useState(initial);
  const watch = useCallback((element: Element | null) => {
    if (element) return whenShown(element, () => setReady(true));
  }, []);
  return { ready, ref: ready ? undefined : watch };
}

/** Native lazy loading can request several thousand pixels of a dense list.
 * Keep the image box, label and interaction in place and give each thumbnail
 * its address once, near the reader. The first rows can load from the HTML. */
export default function ListThumbnail({ src, width, height, initial, draggable }: {
  src: string; width: number; height: number; initial: boolean; draggable?: boolean;
}) {
  const { ready, ref } = useListImage(initial);
  return <ContentImg ref={ref} src={ready ? src : undefined}
    width={width} height={height} alt="" draggable={draggable} />;
}
