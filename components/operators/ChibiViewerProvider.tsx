import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { resolveChibiFacings, type ChibiFacings } from '@/lib/operators/chibi';
import type { ChibiTapVoices } from '@/lib/operators/chibiVoice';

// The viewer and its canvases load together, even when the opener is on another route.
const RoamingChibis = dynamic(() => import('./RoamingChibis'), { ssr: false });

export interface ChibiViewerConfig {
  voices?: ChibiTapVoices;
  label: string;
  models: ChibiFacings;
  returnFocus: HTMLButtonElement | null;
}

interface ChibiViewer {
  viewer: ChibiViewerConfig | null;
  viewerOpen: boolean;
  openViewer: (viewer: ChibiViewerConfig) => void;
  closeViewer: () => void;
}

const Context = createContext<ChibiViewer | null>(null);

export function useChibiViewer() {
  const context = useContext(Context);
  if (!context) throw new Error('Chibi viewers require ChibiViewerProvider');
  return context;
}

export default function ChibiViewerProvider({ children }: { children: ReactNode }) {
  const resolveUrl = useContentUrl();
  const [viewer, setViewer] = useState<ChibiViewerConfig | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const openViewer = useCallback((next: ChibiViewerConfig) => {
    setViewer({ ...next, models: resolveChibiFacings(next.models, resolveUrl) });
    setViewerOpen(true);
  }, [resolveUrl]);
  const closeViewer = useCallback(() => {
    setViewerOpen(false);
    const source = viewer?.returnFocus;
    (source?.isConnected ? source : document.getElementById('page-content'))?.focus({ preventScroll: true });
  }, [viewer]);
  const context = useMemo(() => ({ viewer, viewerOpen, openViewer, closeViewer }),
    [viewer, viewerOpen, openViewer, closeViewer]);

  return <Context.Provider value={context}>
    {children}
    {/* Closing the window keeps existing walkers and the window position alive across routes. */}
    {viewer && <RoamingChibis viewer={viewer} open={viewerOpen} closeViewer={closeViewer} />}
  </Context.Provider>;
}
