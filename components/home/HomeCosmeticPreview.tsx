import { useEffect, useEffectEvent, useId, useRef, useState, type CSSProperties, type MouseEvent, type KeyboardEvent, type PointerEvent, type RefObject, type ReactElement, type ReactNode } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import styles from './HomeCosmeticPreview.module.css';
import { createPortal } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import { useAssetUrl } from '@/lib/assets/assetRetry';
import { useContentUrl } from '@/lib/content/context';
import { cssUrl } from '@/lib/content/urls';
import SegmentedControl from '@/components/ui/SegmentedControl';
import XButton from '@/components/ui/XButton';
import EventHomeTheme from '@/components/events/EventHomeTheme';
import EventSceneCanvas from '@/components/events/EventSceneCanvas';
import type { HomePreview } from '@/lib/home/previews';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { MAIN_AUDIO_START } from '@/lib/music/pageMusic';
import { readPrivacy, requestExternalMedia } from '@/lib/privacy/preferences';
import { getSetting } from '@/lib/settings/siteSettings';

const WIDE = { x: 50, y: 50, zoom: 1 };
const clampPosition = (value: number) => Math.max(0, Math.min(100, value));
const clampZoom = (value: number) => Math.max(1, Math.min(5, value));

type SceneView = 'room' | 'theme';
type Drag = { id: number; x: number; y: number; camera: typeof WIDE };

function frameSize(stage: HTMLElement, ratio: number, contain: boolean) {
  const fit = contain ? Math.min : Math.max;
  const width = fit(stage.clientWidth, stage.clientHeight * ratio);
  return { width, height: width / ratio };
}

function positionAfterZoom(position: number, anchor: number, frame: number, art: number, before: number, after: number) {
  const overflow = art * after - frame;
  if (overflow <= 0) return 50;
  const inset = frame - art * before;
  const previousOffset = inset * (inset > 0 ? .5 : position / 100);
  return clampPosition(((anchor - previousOffset) * after / before - anchor) * 100 / overflow);
}

export default function HomeCosmeticPreview({ preview, inline = false, bgmEnabled, artwork, card = false, children, onOpenChange }: {
  preview: HomePreview;
  inline?: boolean;
  bgmEnabled?: RefObject<boolean>;
  artwork?: ReactElement;
  card?: boolean;
  children?: (action: ReactElement) => ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useSiteText(HOME_TEXT);
  const [open, setOpen] = useState(false);
  const [animationStart, setAnimationStart] = useState(0);
  const [view, setView] = useState<SceneView>(inline || preview.theme ? 'theme' : 'room');
  const [camera, setCamera] = useState(WIDE);
  const [sceneRatio, setSceneRatio] = useState(16 / 9);
  const [dragging, setDragging] = useState(false);
  const [sceneArt, setSceneArt] = useState<'loading' | 'ready' | 'error'>('loading');
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const background = useRef<HTMLImageElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const titleId = useId();
  const helpId = useId();
  const music = useMusicPlayer();
  const { scene, theme, music: track } = preview;
  const externalBgm = track && !track.preview.startsWith('/event-preview/');
  const nativeHome = view === 'theme' && !!theme?.layout;
  const contentUrl = useContentUrl();
  const cursor = useAssetUrl(open && nativeHome ? contentUrl('/cursors/prts.png') : '', stage);

  const embedded = inline && !open;
  useEffect(() => {
    const image = background.current;
    if (!embedded || !image) return;
    const ready = () => {
      setAnimationStart(performance.now());
      setSceneRatio(image.naturalWidth / image.naturalHeight);
      setSceneArt('ready');
    };
    const failed = () => setSceneArt('error');
    // A cached inline image can finish loading before React hydrates. Handle
    // either a completed image or its subsequent load, never both.
    if (image.complete) {
      if (image.naturalWidth) ready();
      else failed();
      return;
    }
    image.addEventListener('load', ready, { once: true });
    image.addEventListener('error', failed, { once: true });
    return () => {
      image.removeEventListener('load', ready);
      image.removeEventListener('error', failed);
    };
  }, [embedded, scene.image]);

  useEffect(() => {
    const element = audio.current;
    const pause = () => {
      if (bgmEnabled) bgmEnabled.current = false;
      element?.pause();
    };
    window.addEventListener(MAIN_AUDIO_START, pause);
    window.addEventListener('pagehide', pause);
    return () => {
      window.removeEventListener(MAIN_AUDIO_START, pause);
      window.removeEventListener('pagehide', pause);
      if (element) {
        element.pause();
        element.removeAttribute('src');
        element.load();
      }
      onOpenChange?.(false);
    };
  }, [bgmEnabled, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    const trigger = launch.current;
    element?.showModal();
    return () => {
      element?.close();
      trigger?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (audio.current) audio.current.volume = Math.min(music.volume, 15) / 100;
  }, [music.volume]);

  useEffect(() => {
    const element = stage.current;
    if (!open || !element) return;
    function zoom(event: WheelEvent) {
      if ((!event.ctrlKey && !event.metaKey) || !element) return;
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      const art = frameSize(element, sceneRatio, nativeHome);
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
      const factor = Math.exp(-event.deltaY * unit * 0.002);
      setCamera(current => {
        const next = clampZoom(current.zoom * factor);
        if (next === current.zoom) return current;
        return {
          zoom: next,
          x: positionAfterZoom(current.x, event.clientX - bounds.left, bounds.width, art.width, current.zoom, next),
          y: positionAfterZoom(current.y, event.clientY - bounds.top, bounds.height, art.height, current.zoom, next),
        };
      });
    }
    element.addEventListener('wheel', zoom, { passive: false });
    return () => element.removeEventListener('wheel', zoom);
  }, [open, sceneRatio, nativeHome]);

  function playAudio() {
    const player = audio.current;
    if (!track || !player) return;
    if (bgmEnabled) bgmEnabled.current = true;
    setAudioError(false);
    if (music.isPlaying || music.starting || music.buffering) music.pausePlayback();
    if (!player.src || player.error) player.src = track.preview;
    void player.play().catch((error: unknown) => {
      if (audio.current !== player || (error instanceof DOMException && error.name === 'AbortError')) return;
      setPlaying(false);
      // A browser may reject autoplay. The visible Play BGM button retries with a gesture.
      setAudioError(!(error instanceof DOMException && error.name === 'NotAllowedError'));
    });
  }

  // The mixer mounts a fresh player per background. Silent rooms preserve
  // the choice, and external tracks still require permission.
  const resumeBgm = useEffectEvent(() => {
    if (bgmEnabled?.current && (!externalBgm || readPrivacy().externalMedia)) playAudio();
  });
  useEffect(() => { resumeBgm(); }, []);

  function enter(event: MouseEvent<HTMLButtonElement>) {
    launch.current = event.currentTarget;
    setSceneArt('loading');
    setAnimationStart(performance.now());
    setOpen(true);
    onOpenChange?.(true);
    if (!inline && getSetting('eventMusic') && (!externalBgm || readPrivacy().externalMedia)) playAudio();
  }

  function leave() {
    if (inline) {
      setSceneArt('loading');
    } else {
      audio.current?.pause();
      if (audio.current) audio.current.currentTime = 0;
      setPlaying(false);
    }
    drag.current = null;
    setDragging(false);
    setOpen(false);
    setView(inline || theme ? 'theme' : 'room');
    setCamera(WIDE);
    onOpenChange?.(false);
  }

  function toggleBgm() {
    if (!track) return;
    if (audio.current && !audio.current.paused) {
      if (bgmEnabled) bgmEnabled.current = false;
      audio.current.pause();
      return;
    }
    if (externalBgm) {
      requestExternalMedia(() => {
        if (inline || dialog.current?.open) playAudio();
      }, undefined, track.provider);
    } else {
      playAudio();
    }
  }

  function moveWithKeys(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setCamera(current => ({
        ...current,
        x: clampPosition(current.x + move[0]),
        y: clampPosition(current.y + move[1]),
      }));
    }
    if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      const factor = event.key === '-' ? 1 / 1.15 : 1.15;
      setCamera(current => ({ ...current, zoom: clampZoom(current.zoom * factor) }));
    }
    if (event.key === '0') setCamera(WIDE);
  }

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, camera };
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const element = event.currentTarget;
    const art = frameSize(element, sceneRatio, nativeHome);
    const overflowX = art.width * start.camera.zoom - element.clientWidth;
    const overflowY = art.height * start.camera.zoom - element.clientHeight;
    setCamera({
      x: overflowX > 0 ? clampPosition(start.camera.x + (start.x - event.clientX) * 100 / overflowX) : start.camera.x,
      y: overflowY > 0 ? clampPosition(start.camera.y + (start.y - event.clientY) * 100 / overflowY) : start.camera.y,
      zoom: start.camera.zoom,
    });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  // Mount the selected scene in only one place. A second canvas would keep
  // drawing behind the modal and duplicate texture and animation resources.
  const sceneFrame = <>
    {sceneArt !== 'error' && <div className="event-scene-image" style={{
      '--scene-ratio': sceneRatio,
      '--scene-x': camera.x / 100,
      '--scene-y': camera.y / 100,
      '--scene-zoom': camera.zoom,
    } as CSSProperties}>
      <ContentImg ref={background} eager={!embedded} className="event-scene-background" src={scene.image} alt={scene.title} draggable={false}
        onLoad={embedded ? undefined : ({ currentTarget }) => {
          setSceneRatio(currentTarget.naturalWidth / currentTarget.naturalHeight);
          setSceneArt('ready');
        }}
        onError={embedded ? undefined : () => setSceneArt('error')} />
      {scene.native && sceneArt === 'ready' && <EventSceneCanvas source={scene.native} background={scene.image} animationStart={animationStart} />}
      {view === 'theme' && theme && (!inline || sceneArt === 'ready') && <EventHomeTheme key={theme.gameData?.id} theme={theme} animationStart={animationStart} />}
    </div>}
    {sceneArt !== 'ready' && <p className="event-scene-message" role="status">
      {t(sceneArt === 'loading' ? 'scene.loading' : 'scene.unavailable')}
    </p>}
  </>;
  const audioControl = track && <button type="button" className="ghost btn-sm" onClick={toggleBgm}>
    {t(playing ? 'scene.pauseBgm' : 'scene.playBgm')}
  </button>;
  const previewLabel = t(theme ? 'scene.previewUi' : 'scene.previewBackground');
  const action = <button type="button" className={children ? 'primary btn-sm' : 'primary'} aria-haspopup="dialog" onClick={enter}>{previewLabel}</button>;
  return <>
    {artwork && <button type="button" className={card ? 'btn-bare event-pack-promo-view' : 'btn-bare event-pack-preview-trigger'}
      aria-haspopup="dialog" aria-label={previewLabel} onClick={enter}>
      {artwork}
      {card ? <span className="event-pack-art-action" aria-hidden="true">{previewLabel} ↗</span>
        : !children && <span className="btn btn-sm scrim-control event-pack-preview-label">{previewLabel}</span>}
    </button>}
    {inline ? <div className={styles.player}>
      <div className={`event-scene-stage ${styles.stage}`} role="group" aria-label={scene.title}>
        {!open && sceneFrame}
      </div>
      <div className={styles.controls}>
        {!open && audioControl}
        {track && <span className={styles.track} title={track.title} role={audioError ? 'status' : undefined}>
          {audioError ? t('scene.bgmUnavailable') : track.title}
        </span>}
        <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={enter}>{t('scene.fullscreen')}</button>
      </div>
    </div> : children ? children(action) : !artwork && action}
    {track && <audio ref={audio} preload="none" loop onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onError={() => { setPlaying(false); setAudioError(true); }} />}
    {open && createPortal(
      <dialog ref={dialog} className="event-scene-dialog" aria-labelledby={titleId} data-native-home={nativeHome || undefined}
        onCancel={event => { event.preventDefault(); event.stopPropagation(); leave(); }}
        onKeyDown={event => event.stopPropagation()}>
        <div ref={stage} className="event-scene-stage" role="region" tabIndex={0} aria-label={t('scene.camera')} aria-describedby={helpId}
          data-dragging={dragging ? 'true' : undefined}
          style={cursor ? { cursor: `${cssUrl(cursor)} 6 5, ${dragging ? 'grabbing' : 'grab'}` } : undefined}
          onKeyDown={moveWithKeys} onPointerDown={beginDrag} onPointerMove={moveDrag} onLostPointerCapture={endDrag}>
          {sceneFrame}
        </div>
        <header className="event-scene-header">
          <div className="event-scene-title">
            <h2 id={titleId} className="entity-title">{scene.title}</h2>
            <span>{scene.name}{view === 'theme' && theme ? ` · ${theme.name}` : ''}</span>
          </div>
          <XButton label={t('scene.close')} onClick={leave} />
        </header>
        <footer className="event-scene-dock">
          <div className="event-scene-controls">
            {theme && <SegmentedControl<SceneView> label={t('scene.mode')} value={view}
              options={[{ value: 'room', label: t('scene.room') }, { value: 'theme', label: t('scene.home') }]}
              onChange={next => { setView(next); setCamera(WIDE); }} />}
            {audioControl}
          </div>
          <div className="event-scene-caption">
            <span id={helpId}>{t('scene.help')}</span>
            {audioError && <span role="status">{t('scene.bgmUnavailable')}</span>}
            {track && <a href={track.source} target="_blank" rel="noreferrer">{track.title}</a>}
          </div>
        </footer>
      </dialog>, document.body,
    )}
  </>;
}
