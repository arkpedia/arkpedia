import Head from 'next/head';
import { useRouter } from 'next/router';
import PageMeta from '@/components/layout/PageMeta';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_PLAYER_TEXT } from '@/components/music/playerStrings';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import NowPlayingOverlay from '@/components/music/NowPlayingOverlay';
import { useContentUrl } from '@/lib/content/context';
import { withContentPage } from '@/lib/content/server';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH, type MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { OVERLAY_LAYOUTS, overlayPosition, overlayRequest, type OverlayLayout } from '@/lib/music/musicOverlay';
import { isOverlayKey, OVERLAY_STALE_MS, type OverlayState } from '@/lib/music/overlayProtocol';

const StandalonePlayback = dynamic(() => import('@/components/music/StandalonePlayback'), { ssr: false });

type Frame = { state: OverlayState; recorded: number; layout: OverlayLayout; track: MusicCatalogueSong };

/** In Mirror mode this is a silent browser source. Fail closed on missing, stale or unknown tracks.
 * Never put an error message, setup prompt or private URL on the stream. */
export default function MusicOverlay() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { isReady } = useRouter();
  const contentUrl = useContentUrl();
  const catalogueUrl = contentUrl(MUSIC_CATALOGUE_PATH);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [standalone, setStandalone] = useState<{ source: string; layout: OverlayLayout } | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!isReady) return;
    let reader = window.location.hash.slice(1);
    const params = new URLSearchParams(window.location.search);
    const chosen = params.get('layout');
    const layout: OverlayLayout = chosen === 'cover' || chosen === 'slim' ? chosen : 'banner';
    if (params.get('mode') === 'standalone') {
      // The iframe API reads location.href. Keep the private fragment out of the
      // page URL, including widget referrers. Only a reload of this tab may resume.
      const key = 'arkpedia:obs-source:' + location.search;
      if (!reader && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type === 'reload') {
        try { reader = sessionStorage.getItem(key) ?? ''; } catch { /* No tab storage. */ }
      }
      if (!isOverlayKey(reader)) return;
      try { sessionStorage.setItem(key, reader); } catch { /* The original OBS URL still works. */ }
      history.replaceState(null, '', location.pathname + location.search);
      setStandalone({ source: reader, layout });
      return;
    }
    if (!isOverlayKey(reader)) return;
    let catalogue: MusicCatalogueSong[] | undefined;
    let disposed = false;
    let timer: number;
    async function poll() {
      let wait = 2500;
      try {
        const response = await overlayRequest({ action: 'read', reader });
        if (disposed) return;
        if (response.status === 404) { setFrame(null); return; }
        if (!response.ok) throw response.status;
        const { state, ageMs }: {state: OverlayState | null; ageMs: number} = await response.json();
        const recorded = Date.now() - ageMs;
        if (!state?.playing) setFrame(null);
        else {
          catalogue ??= await loadMusicCatalogue(catalogueUrl);
          const track = catalogue.find(song => song.id === state.id);
          if (disposed) return;
          setNow(Date.now());
          setFrame(track ? { state, recorded, layout, track } : null);
        }
      } catch (status) { wait = status === 429 ? 60_000 : 6000; }
      if (!disposed) timer = window.setTimeout(poll, wait);
    }
    void poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [catalogueUrl, isReady]);

  const active = !!frame;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [active]);

  const [w, h] = OVERLAY_LAYOUTS[frame?.layout ?? 'banner'];
  return <div data-music-surface="overlay">
    <PageMeta title={text('overlay.title')} description={text('overlay.description')} noindex />
    <Head>
      <meta key="robots" name="robots" content="noindex,nofollow" />
      <meta name="referrer" content={standalone ? 'strict-origin' : 'same-origin'} />
    </Head>
    <h1 className="visually-hidden">{text('overlay.title')}</h1>
    {standalone && <StandalonePlayback {...standalone} />}
    {frame && now - frame.recorded < OVERLAY_STALE_MS && <div style={{ width: `min(100vw, ${100 * w / h}vh)` }}>
      <NowPlayingOverlay layout={frame.layout} track={frame.track} duration={frame.state.duration}
        position={overlayPosition(frame.state, now - frame.recorded)} />
    </div>}
  </div>;
}

export const getStaticProps = withContentPage('/music-overlay', async () => ({ props: {} }), { bundledWhenUnpublished: true });
