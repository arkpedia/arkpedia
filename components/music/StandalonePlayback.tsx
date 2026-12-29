import { useEffect, useRef, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { createMusicAudioElement } from '@/lib/music/audioElement';
import { MUSIC_CATALOGUE_PATH, loadMusicCatalogue, type MusicCatalogueSong } from '@/lib/music/musicCatalogue';
import { OVERLAY_LAYOUTS, type OverlayLayout } from '@/lib/music/musicOverlay';
import { createMsrAudioEngine } from '@/lib/music/playbackEngine';
import { StandaloneError, loadStandalone, syncStandalone } from '@/lib/music/standalone';
import { createStandalonePlayback } from '@/lib/music/standalonePlayback';
import { createStandaloneVideo } from '@/lib/music/standaloneVideo';
import { loadStreamSafeOverrides } from '@/lib/music/streamSafeOverrides';
import NowPlayingOverlay from './NowPlayingOverlay';
import { MUSIC_PLAYER_TEXT } from './playerStrings';

type Frame = { track: MusicCatalogueSong; position: number; duration: number } | 'blocked' | null;

/** One browser source owns audio. Opening a second copy replaces its lease; a closed
 * dock, unlike a lost connection to the server, has no effect on playback. */
export default function StandalonePlayback({ source, layout }: { source: string; layout: OverlayLayout }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const contentUrl = useContentUrl();
  const url = contentUrl(MUSIC_CATALOGUE_PATH);
  const [frame, setFrame] = useState<Frame>(null);
  const player = useRef<ReturnType<typeof createStandalonePlayback> | null>(null);
  const video = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let timer: number;
    let audio: HTMLAudioElement | undefined;
    let lease = '';
    let ack = 0;
    let connected = 0;

    function release() {
      player.current?.stop();
      player.current = null;
      audio?.remove();
    }

    const clock = window.setInterval(() => {
      const current = player.current;
      if (!current) return;
      const state = current.snapshot();
      if (Date.now() - connected > 15_000 && (state.playing || state.status === 'loading' || state.status === 'blocked')) {
        current.command({ type: 'pause' });
      }
      const track = current.track();
      setFrame(state.status === 'blocked' ? 'blocked' : state.playing && track ?
        { track, position: state.position, duration: state.duration } : null);
    }, 250);

    async function poll() {
      let delay = 1000;
      try {
        if (!player.current) {
          const [catalogue, overrides] = await Promise.all([
            loadMusicCatalogue(url, AbortSignal.timeout(15_000)),
            loadStreamSafeOverrides(fetch, AbortSignal.timeout(6000)),
          ]);
          if (disposed) return;
          const session = await loadStandalone(source);
          if (disposed) return;
          lease = session.lease;
          ack = session.ack;
          connected = Date.now();
          audio = createMusicAudioElement('active');
          player.current = createStandalonePlayback(session.settings, session.state, catalogue,
            overrides, events => createMsrAudioEngine(events, { element: audio }),
            events => createStandaloneVideo(video.current!, events));
        }
        const current = player.current;
        const { commands } = await syncStandalone(source, lease, current.snapshot(), ack);
        if (disposed) return;
        connected = Date.now();
        for (const { seq, action } of commands) {
          if (seq <= ack) continue;
          current.command(action);
          ack = seq;
          delay = 300;
        }
      } catch (error) {
        if (disposed) return;
        const status = error instanceof StandaloneError ? error.status : 0;
        if (status === 404 || status === 409 || status === 412) {
          release();
          setFrame(null);
          // Only a replaced playlist retains ownership of this source.
          if (status !== 412) { clearInterval(clock); return; }
          delay = 0;
        } else delay = status === 429 ? 60_000 : 3000;
      }
      timer = window.setTimeout(poll, delay);
    }
    void poll();
    return () => { disposed = true; clearTimeout(timer); clearInterval(clock); release(); };
  }, [source, url]);

  // OBS Interact sends a trusted click to this target without showing controls on stream.
  const [w, h] = OVERLAY_LAYOUTS[layout];
  return <>
    {frame === 'blocked' ? <button type="button" aria-label={text('overlay.enableAudio')}
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', opacity: 0, zIndex: 1 }}
      onClick={() => player.current?.command({ type: 'play' })} />
      : frame && <div style={{ width: `min(100vw, ${100 * w / h}vh)` }}>
        <NowPlayingOverlay layout={layout} {...frame} />
      </div>}
    <div ref={video} className="music-hidden-frame" aria-hidden="true" />
  </>;
}
