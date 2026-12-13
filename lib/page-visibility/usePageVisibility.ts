import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import { publishLiveLanguages } from '@/lib/i18n/liveLanguages';
import { isManagedPage, type ManagedPage, type PublicPageVisibility } from './settings';

const DEFAULT: PublicPageVisibility = { listed: [], refreshAfterMs: 60_000 };
const PageDiscoveryContext = createContext(DEFAULT);

/** One live listing for the whole document. The header, search and current page
 * must agree on scheduled links and languages, including during a refresh. */
export function PageDiscoveryProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [settings, setSettings] = useState(DEFAULT);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number;
    let loading = false;
    let savedDuringRead = false;
    function onSave() {
      if (loading) savedDuringRead = true;
      else void read();
    }
    async function read() {
      if (document.hidden || loading) return;
      loading = true;
      window.clearTimeout(timer);
      let delay = 60_000;
      try {
        const response = await fetch('/api/page-visibility', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Page visibility could not be loaded');
        const next: PublicPageVisibility = await response.json();
        if (controller.signal.aborted) return;
        const pages = { ...next, listed: next.listed.filter(isManagedPage) };
        publishLiveLanguages(next.languages);
        setSettings(previous => JSON.stringify(previous) === JSON.stringify(pages) ? previous : pages);
        if (Number.isFinite(next.refreshAfterMs)) delay = Math.max(100, Math.min(delay, next.refreshAfterMs));
      } catch {
        // Keep the last confirmed listing during a transient refresh failure.
      } finally {
        loading = false;
        if (!controller.signal.aborted) {
          timer = window.setTimeout(read, savedDuringRead ? 0 : delay);
          savedDuringRead = false;
        }
      }
    }
    void read();
    window.addEventListener('focus', read);
    window.addEventListener('arkpedia:navigation-saved', onSave);
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('focus', read);
      window.removeEventListener('arkpedia:navigation-saved', onSave);
      document.removeEventListener('visibilitychange', read);
    };
  }, [enabled]);
  return createElement(PageDiscoveryContext.Provider, { value: enabled ? settings : DEFAULT }, children);
}

export function usePageDiscovery(enabled = true): PublicPageVisibility {
  const settings = useContext(PageDiscoveryContext);
  return enabled ? settings : DEFAULT;
}

export function usePageVisibility(enabled = true): readonly ManagedPage[] {
  return usePageDiscovery(enabled).listed;
}
