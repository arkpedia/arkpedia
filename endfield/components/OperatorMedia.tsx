import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import { cssUrl } from '@/lib/content/urls';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { artworkList, splashUrl, stepArtwork, studioUrl, type PotentialArt } from '../lib/media';
import { useImageViewport } from '@/lib/ui/useImageViewport';
import ArtworkPicker, { type ArtworkChoice } from './ArtworkPicker';
import { useArtworkSwipe } from './useArtworkSwipe';
import { useArtworkTurn } from './useArtworkTurn';
import styles from './OperatorMedia.module.css';

type MediaProps = { id: string; name: string; portrait: string; potential?: PotentialArt[] };

export default function OperatorMedia({ id, name, portrait, potential = [] }: MediaProps) {
  const splash = splashUrl(id);
  const [base, setBase] = useState(splash);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [rotation, setRotation] = useState<'auto' | 'play' | 'pause'>('pause');
  /** Set from matchMedia after hydration: the server never knows the reader's preference. */
  const [motion, setMotion] = useState(false);
  /** Bumped when the countdown ran out but the turn was declined, so the bar refills. */
  const [restart, setRestart] = useState(0);
  const gallery = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const turn = useArtworkTurn(motion);
  const beginTurn = turn.begin;
  const items = artworkList(name, base, portrait, potential);
  const count = items.length;
  const active = items[index];
  const unavailable = failed === active.url;
  const multiple = count > 1;

  useEffect(() => {
    if (!multiple) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const update = () => {
      setMotion(!reduced.matches);
      setRotation(reduced.matches || connection?.saveData ? 'pause' : 'auto');
    };
    update();
    reduced.addEventListener('change', update);
    return () => reduced.removeEventListener('change', update);
  }, [multiple]);

  // Like the outfit gallery, advance every eight seconds. Never load full artwork
  // behind the reader's back when the panel or browser tab isn't visible. One decision
  // for both clocks: the countdown bar's end with motion on, the interval without.
  const tryAdvance = useCallback(() => {
    const panel = gallery.current;
    if (!panel || document.hidden || (rotation === 'auto' && panel.matches(':hover, :focus-within'))) return false;
    const rect = panel.getBoundingClientRect();
    const image = panel.querySelector<HTMLImageElement>('#operator-artwork img');
    if (rect.bottom <= 0 || rect.top >= window.innerHeight || !image?.naturalWidth) return false;
    // The rotation's turn is cut like the reader's own, going forward.
    beginTurn(1, stage.current);
    setIndex(i => stepArtwork(i, 1, count));
    return true;
  }, [rotation, count, beginTurn]);
  const rotating = multiple && rotation !== 'pause' && !expanded && !unavailable;
  useEffect(() => {
    if (!rotating || motion) return;
    const timer = window.setInterval(tryAdvance, 8000);
    return () => window.clearInterval(timer);
  }, [rotating, motion, tryAdvance]);
  // The bar pauses offscreen, as the turn does (motion.css reads data-ef-offscreen).
  useEffect(() => {
    const panel = gallery.current;
    if (!rotating || !motion || !panel || typeof IntersectionObserver !== 'function') return;
    const watch = new IntersectionObserver(([entry]) => panel.toggleAttribute('data-ef-offscreen', !entry.isIntersecting));
    watch.observe(panel);
    return () => { watch.disconnect(); panel.removeAttribute('data-ef-offscreen'); };
  }, [rotating, motion]);

  // No shutter behind the open dialog, or over the unavailable message, which has no picture.
  function select(next: number, direction: number) {
    if (!expanded && !unavailable) turn.begin(direction, stage.current);
    setRotation('pause');
    setFailed(null);
    setIndex(next);
  }
  function step(direction: number) {
    if (!expanded && !unavailable) turn.begin(direction, stage.current);
    setRotation('pause');
    setFailed(null);
    setIndex(i => stepArtwork(i, direction, count));
  }
  const swipe = useArtworkSwipe(multiple, step);
  function artworkFailed() {
    turn.end();
    // Ref attachment and the error event can both report the same failed URL.
    if (active.url === splash && portrait !== splash) setBase(portrait);
    else {
      setFailed(active.url);
      setExpanded(false);
      setRotation('pause');
    }
  }
  function checkArtwork(image: HTMLImageElement | null) {
    // The static HTML can finish loading a broken image before React hydrates.
    if (image?.complete && !image.naturalWidth) artworkFailed();
  }
  const choice = { items, index, select };
  const shutter = turn.turn;
  return (
    <section className={styles.media} aria-label={`${name} artwork`} ref={gallery} data-rotation={rotation} onKeyDown={event => {
      if (!multiple || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if ((event.target as HTMLElement).closest('a')) return;
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }}>
      <div className={styles.toolbar}>
        <h2 className="section-title">{multiple ? 'Artwork' : active.label}</h2>
        <a className="primary btn-sm" href={studioUrl(id)} target="_blank" rel="noopener noreferrer"
          aria-label={`3D model in Warfarin Studio — ${name} (opens in a new tab)`}>
          3D model <span className={styles.provider}>Warfarin Studio</span> <ExternalLinkIcon />
        </a>
      </div>
      <div className={styles.stage} id="operator-artwork" ref={stage}>
        {unavailable ? (
          <div role="status" className={styles.message}>
            <span className="hint">Artwork unavailable</span>
            <button type="button" className="ghost" onClick={() => {
              if (index === 0) setBase(splash);
              setFailed(null);
            }}>Retry</button>
          </div>
        ) : (
          <button className={`btn-bare ${styles.artwork}`} type="button" aria-label={`Enlarge ${active.alt}`}
            {...swipe} aria-haspopup="dialog" onClick={() => { setRotation('pause'); setExpanded(true); }}
            style={shutter ? { '--ef-lean': `${shutter.lean.toFixed(1)}px` } as CSSProperties : undefined}>
            {/* The incoming picture is cut in from its wrapper, never the <img>, whose arrival
                fade imageArrival owns. */}
            <span key={active.url} className={styles.picture} data-ef-turn-in={shutter ? (shutter.go ? shutter.dir : 'hold') : undefined}>
              <ContentImg src={active.url} alreadyPinned alt={active.alt} draggable={false}
                ref={image => { checkArtwork(image); turn.picture(image); }} onError={artworkFailed} />
            </span>
            {shutter && <span key={shutter.id} className={styles.turn} aria-hidden="true"
              data-ef-turn={shutter.go ? shutter.dir : 'hold'} style={{ backgroundImage: cssUrl(shutter.from) }}
              onAnimationEnd={turn.end} />}
            <span className={styles.expand} aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /></svg>
            </span>
          </button>
        )}
      </div>
      <ArtworkPicker {...choice} target="operator-artwork" rotating={rotation !== 'pause'}
        toggle={() => setRotation(value => value === 'pause' ? 'play' : 'pause')}
        countdown={rotating && motion ? { key: `${index}:${restart}`, end: () => { if (!tryAdvance()) setRestart(value => value + 1); } } : undefined} />
      {expanded && <ArtworkDialog {...choice} name={name} step={step} onError={artworkFailed} onClose={() => setExpanded(false)} />}
    </section>
  );
}

function ArtworkDialog({ items, index, name, select, step, onError, onClose }: ArtworkChoice & {
  name: string;
  step: (direction: number) => void;
  onError: () => void;
  onClose: () => void;
}) {
  const active = items[index];
  const [size, setSize] = useState({ width: 1, height: 1 });
  const { viewport, view, zoom, reset, handlers } = useImageViewport(size.width, size.height);
  const fitted = view.scale === 1 && items.length > 1;
  const swipe = useArtworkSwipe(fitted, step);
  const label = fitted ? 'Zoom with + or −, use left and right arrows to change artwork' :
    'Zoom with + or −, pan with arrow keys, press 0 to fit';
  return (
    <ImportDialog title={items.length > 1 ? `${name} · Artwork` : active.alt} onClose={onClose} className={`account-dialog-fit ${styles.dialog}`}>
      <div className={`image-viewport ${styles.viewport}`} id="enlarged-artwork" ref={viewport} role="group"
        aria-label={label} tabIndex={0} {...handlers} {...swipe} onKeyDown={event => {
          if (fitted && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;
          handlers.onKeyDown(event);
        }}>
        <ContentImg key={active.url} src={active.url} alreadyPinned eager alt={active.alt} draggable={false}
          onError={onError}
          onLoad={({ currentTarget }) => {
            setSize({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight });
            reset();
          }}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} />
      </div>
      <div className={styles.dialogTools}>
        <ArtworkPicker items={items} index={index} select={select} target="enlarged-artwork" />
        <div className={styles.zoom} role="group" aria-label="Zoom artwork">
          <button type="button" className="btn-icon" aria-label="Zoom out" disabled={view.scale <= 1} onClick={() => zoom(view.scale / 1.5)}>−</button>
          <button type="button" className="ghost" onClick={reset}>Fit</button>
          <button type="button" className="btn-icon" aria-label="Zoom in" disabled={view.scale >= 5} onClick={() => zoom(view.scale * 1.5)}>+</button>
        </div>
      </div>
    </ImportDialog>
  );
}
