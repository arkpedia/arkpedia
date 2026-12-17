import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import StandaloneSetup from './StandaloneSetup';
import ModalDialog from '@/components/ui/ModalDialog';
import XButton from '@/components/ui/XButton';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useContentUrl } from '@/lib/content/context';
import { loadMusicCatalogue, MUSIC_CATALOGUE_PATH } from '@/lib/music/musicCatalogue';
import { useMusicPlayback, useMusicPlayer, type QueueTrack } from '@/lib/music/musicPlayerContext';
import { OVERLAY_LAYOUTS, overlayUrl, type OverlayLayout } from '@/lib/music/musicOverlay';
import { MUSIC_PLAYER_TEXT } from './playerStrings';
import type { OverlayControl } from './MusicOverlayProvider';
import NowPlayingOverlay from './NowPlayingOverlay';
import css from './MusicOverlaySetup.module.css';

// Before external media consent the player has no catalogue. Fetch only the same
// metadata as Library, without starting either playback engine or changing consent.
function useSetupLibrary(open: boolean) {
  const { libraryTracks } = useMusicPlayer();
  const url = useContentUrl()(MUSIC_CATALOGUE_PATH);
  const [fallback, setFallback] = useState<{ url: string; tracks: QueueTrack[] | null }>();
  const tracks = libraryTracks.length ? libraryTracks : fallback?.url === url ? fallback.tracks : undefined;
  useEffect(() => {
    if (!open || tracks !== undefined) return;
    const controller = new AbortController();
    loadMusicCatalogue(url, controller.signal).then(songs => {
      if (!controller.signal.aborted) setFallback({ url, tracks: songs });
    }).catch(() => {
      if (!controller.signal.aborted) setFallback({ url, tracks: null });
    });
    return () => controller.abort();
  }, [open, tracks, url]);
  return { tracks, retry: () => setFallback(undefined) };
}

function Preview({ layout, libraryTracks }: { layout: OverlayLayout; libraryTracks: QueueTrack[] }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { currentTrack } = useMusicPlayer();
  const { currentTime, duration } = useMusicPlayback();
  const track = currentTrack ?? libraryTracks.find(song => song.id === 'd3jylNWjb3k')
    ?? libraryTracks.find(song => song.cover?.startsWith('/album-covers/'));
  return <div className={css.preview}>
    {!currentTrack && <span className={css.sample}>{text('overlay.example')}</span>}
    <div style={{ width: OVERLAY_LAYOUTS[layout][0] }}>
      {track && <NowPlayingOverlay layout={layout} track={track}
        position={currentTrack ? currentTime : 71} duration={currentTrack ? duration : 190} />}
    </div>
  </div>;
}

export default function MusicOverlaySetup({ open, onClose, keys, status, busy, toggle, revoke }:
  OverlayControl & { open: boolean; onClose: () => void }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const [mode, setMode] = useState<'mirror' | 'standalone'>('mirror');
  const [layout, setLayout] = useState<OverlayLayout>('banner');
  const [copy, setCopy] = useState<'copied' | 'manual' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { tracks, retry } = useSetupLibrary(open);
  if (!open) return null;
  const active = status === 'sharing' || status === 'retrying';
  const [width, height] = OVERLAY_LAYOUTS[layout];
  const url = keys ? overlayUrl(location.origin, layout, keys.reader) : '';
  async function copyUrl() {
    try { await navigator.clipboard.writeText(url); setCopy('copied'); }
    catch { setCopy('manual'); }
  }
  function close() { onClose(); setCopy(null); if (tracks === null) retry(); }

  return createPortal(<ModalDialog onClose={close} ariaLabel={text('overlay.title')} className={css.dialog}
    restoreFocusFallback={() => document.querySelector<HTMLButtonElement>('.music-player-more-btn')?.focus({ preventScroll: true })}
    boxRef={box} boxTabIndex={-1} initialFocusRef={box}>
    <div className={css.row}>
      <h2 className="entity-title">{text('overlay.title')}</h2>
      <XButton label={text('overlay.close')} onClick={close} />
    </div>
    <SegmentedControl<'mirror' | 'standalone'> label={text('overlay.mode')} value={mode}
      options={[{ value: 'mirror', label: text('overlay.mirror') }, { value: 'standalone', label: text('overlay.standalone') }]}
      onChange={value => { setMode(value); setCopy(null); }} />
    <div className={css.row}>
      <SegmentedControl<OverlayLayout> label={text('overlay.layout')} value={layout}
        options={(['banner', 'slim', 'cover'] as const).map(value => ({ value, label: text(`overlay.${value}`) }))}
        onChange={next => { setLayout(next); setCopy(null); }} />
      <span className={css.size}>{width} × {height}</span>
    </div>
    {tracks ? <Preview layout={layout} libraryTracks={tracks} /> : <div className={css.preview}>
      {tracks === null ? <div className={css.actions}>
        <span role="alert">{text('notice.catalogueFailed')}</span>
        <button type="button" className="ghost" onClick={retry}>{text('overlay.reload')}</button>
      </div> : <span role="status">{text('overlay.loading')}</span>}
    </div>}
    {mode === 'standalone' ? <StandaloneSetup layout={layout} libraryTracks={tracks ?? []} /> : <>
    <div className={css.copy}>{text(active ? 'overlay.sharing' : 'overlay.instructions')}</div>
    <div className={css.actions}>
      {active
        ? <button type="button" className="primary" disabled={busy} onClick={copyUrl}>{text('overlay.copy')}</button>
        : <button type="button" className="primary" disabled={busy} onClick={() => { setCopy(null); toggle(); }}>{text('overlay.start')}</button>}
      {active && <button type="button" className="ghost" disabled={busy} onClick={() => { setCopy(null); toggle(); }}>{text('overlay.stop')}</button>}
      {keys && <button type="button" className="ghost" disabled={busy} onClick={() => { setCopy(null); revoke(); }}>{text('overlay.revoke')}</button>}
    </div>
    {copy === 'manual' && url && <input className={css.field} readOnly aria-label={text('overlay.url')} value={url} onFocus={e => e.target.select()} />}
    <div role="status" className={css.note}>
      {status === 'error' || status === 'retrying' || status === 'expired' ? text(`overlay.${status}`)
        : copy === 'copied' ? text('overlay.copied') : text('overlay.privacy')}
    </div>
    </>}
  </ModalDialog>, document.body);
}
