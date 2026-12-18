import { createContext, useContext } from 'react';
import type { ManagedPage, PublicPageVisibility } from './settings';

export const DEFAULT: PublicPageVisibility = { listed: [], refreshAfterMs: 60_000 };
export const PageDiscoveryContext = createContext(DEFAULT);

export function usePageDiscovery(enabled = true): PublicPageVisibility {
  const settings = useContext(PageDiscoveryContext);
  return enabled ? settings : DEFAULT;
}

export function usePageVisibility(enabled = true): readonly ManagedPage[] {
  return usePageDiscovery(enabled).listed;
}
