import { useSyncExternalStore } from 'react';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { subscribeSettings } from './siteSettings';

export function subscribeReducedMotion(onChange: () => void) {
  let previous = reducedMotion();
  const update = () => {
    const next = reducedMotion();
    if (previous === next) return;
    previous = next;
    onChange();
  };
  const unsubscribe = subscribeSettings(update);
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', update);
  return () => {
    media.removeEventListener('change', update);
    unsubscribe();
  };
}

/** Start still during hydration. Neither choice can override an OS request for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, reducedMotion, () => true);
}
