import { useSyncExternalStore } from 'react';
import type { LiveLanguage } from './languageModel';

/*
 * The languages every reader is offered, as the site last told this tab. The list arrives
 * with the page-visibility answer the header already asks for (usePageDiscovery), so knowing
 * it costs no request of its own. `null` until that answer arrives: not yet known is not the
 * same as none.
 */
let languages: readonly LiveLanguage[] | null = null;
const listeners = new Set<() => void>();
const NONE: readonly LiveLanguage[] = [];

export function publishLiveLanguages(next: readonly LiveLanguage[] | undefined): void {
  const list = (next ?? NONE).filter(language => language && typeof language.code === 'string' && typeof language.name === 'string' && typeof language.version === 'string');
  if (languages && JSON.stringify(languages) === JSON.stringify(list)) return;
  languages = list.length ? list : NONE;
  for (const listener of listeners) listener();
}

const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
};

/** The live languages, or null before the site has answered. */
export function useLiveLanguages(): readonly LiveLanguage[] | null {
  return useSyncExternalStore(subscribe, () => languages, () => null);
}
