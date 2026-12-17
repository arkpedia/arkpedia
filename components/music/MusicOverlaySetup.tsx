import { useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import StandaloneSetup from './StandaloneSetup';
import ModalDialog from '@/components/ui/ModalDialog';
import XButton from '@/components/ui/XButton';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useMusicPlayback, useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { OVERLAY_LAYOUTS, overlayUrl, type OverlayLayout } from '@/lib/music/musicOverlay';
import { MUSIC_PLAYER_TEXT } from './playerStrings';
import { OverlayContext } from './MusicOverlayProvider';
import NowPlayingOverlay from './NowPlayingOverlay';
import css from './MusicOverlaySetup.module.css';

function Preview({ layout }: { layout: OverlayLayout }) {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const { currentTrack, libraryTracks } = useMusicPlayer();
  const { currentTime, duration } = useMusicPlayback();
  const track = currentTrack ?? libraryTracks.find(song => song.id === 'd3jylNWjb3k') ?? libraryTracks[0];
  return <div className={css.preview}>
    {!currentTrack && <span className={css.sample}>{text('overlay.example')}</span>}
    <div style={{ width: OVERLAY_LAYOUTS[layout][0] }}>
      {track && <NowPlayingOverlay layout={layout} track={track}
        position={currentTrack ? currentTime : 71} duration={currentTrack ? duration : 190} />}
    </div>
  </div>;
}

export default function MusicOverlaySetup() {
  const text = useSiteText(MUSIC_PLAYER_TEXT);
  const controls = useContext(OverlayContext);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'mirror' | 'standalone'>('mirror');
  const [layout, setLayout] = useState<OverlayLayout>('banner');
  const [copy, setCopy] = useState<'copied' | 'manual' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  if (!controls) return null;
  const { keys, status, busy, toggle, revoke } = controls;
  const active = status === 'sharing' || status === 'retrying';
  const [width, height] = OVERLAY_LAYOUTS[layout];
  const url = open && keys ? overlayUrl(location.origin, layout, keys.reader) : '';
  async function copyUrl() {
    try { await navigator.clipboard.writeText(url); setCopy('copied'); }
    catch { setCopy('manual'); }
  }
  const label = text(active ? 'overlay.active' : 'overlay.title');
  function close() { setOpen(false); setCopy(null); }

  return <>
    <button type="button" className={`ghost ${css.trigger}`} aria-haspopup="dialog" aria-label={label} title={label}
      data-active={active} onClick={() => setOpen(true)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="2" y="4" width="20" height="16" rx="2" /><path d="M6 15h8m2 0h2" />
      </svg>
      <span>{label}</span>
    </button>
    {open && createPortal(<ModalDialog onClose={close} ariaLabel={text('overlay.title')} className={css.dialog}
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
      <Preview layout={layout} />
      {mode === 'standalone' ? <StandaloneSetup layout={layout} /> : <>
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
    </ModalDialog>, document.body)}
  </>;
}
