import { ContentImg } from '@/components/content/ContentImage';
import { useCallback, useEffect, useRef, useState, MouseEvent, TouchEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import StyledSelect from '@/components/ui/StyledSelect';
import useVolumeFeedback from '@/components/ui/useVolumeFeedback';
import VolumeIcon from '@/components/ui/VolumeIcon';
import XButton from '@/components/ui/XButton';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { getSkinArtworkOriginal } from '@/lib/assets/skinArtwork';
import { animationButtons } from '@/lib/skins/dynamicArt';
import type { DynamicArtworkStatus } from './DynamicArtwork';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SKINS_TEXT } from './strings';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { focusSource, sourceBox } from '@/lib/ui/focusSource';
import { reducedMotion } from '@/lib/ui/reducedMotion';

/* The animated artwork and the Spine runtime it draws with load only when the reader presses
   Animated: this file's chunk, then the runtime's, then the model (scripts/tests/test-dynamic-art.ts). */
const DynamicArtwork = dynamic(() => import('./DynamicArtwork'), { ssr: false });

interface Props {
  image: string;
  name: string;
  /** The artwork's animated version: its model.json (lib/skins/dynamicArt.ts), or null when it has
   *  none. Required, so every page that opens this view says which (null where it carries no pointers). */
  dynamic: string | null;
  alternate?: string | null;
  details?: ReactNode;
  voiceOperator?: string;
  closeLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
  positionLabel?: string;
  /** Mixed artwork, from small icons to wide banners. Fit the original between
   * the caption and controls, keeping navigation clear of the picture. */
  gallery?: { navigation: ReactNode; lightBackground: boolean };
  onClose: () => void;
}

const VIEWS = ['still', 'animated'] as const;
type View = typeof VIEWS[number];
/** The animations the game names, worded on the layer; the rest keep their own names. */
const NAMED_ANIMATIONS = ['Start', 'Idle', 'Interact', 'Special'] as const;
const isNamedAnimation = (name: string): name is typeof NAMED_ANIMATIONS[number] => (NAMED_ANIMATIONS as readonly string[]).includes(name);

const MIN_SCALE = 1;
const MAX_SCALE = 5;

/* Whether an entrance's soundtrack is heard: on unless this reader turned it off, remembered in
   this browser (a convenience; storage may be unavailable). */
const SOUND_KEY = 'arkpedia:animated-art-sound';
function readSound(): boolean {
  try { return window.localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
}
function writeSound(on: boolean) {
  try { window.localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* not remembered */ }
}

/** The longest closing in styles/core/motion.css (zoom-aperture-out). */
const ZOOM_CLOSE_MS = 260;

/** A box on screen as the overlay's clip-path. */
function apertureOn(overlay: HTMLElement, box: DOMRect): string {
  const o = overlay.getBoundingClientRect();
  const edge = (n: number) => `${Math.max(0, Math.round(n))}px`;
  return `inset(${edge(box.top - o.top)} ${edge(o.right - box.right)} ${edge(o.bottom - box.bottom)} ${edge(box.left - o.left)} round 4px)`;
}

export default function SkinZoomOverlay({ image, name, dynamic: original, alternate = null, details, voiceOperator, closeLabel, onPrev, onNext, positionLabel, gallery, onClose: onClosed }: Props) {
  const t = useSiteText(SKINS_TEXT);
  const [variant, setVariant] = useState('original');
  const model = variant === 'alternate' && alternate ? alternate : original;
  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  /* The view opens out of the picture that was pressed (styles/core/motion.css): before the
     first paint, and before the effect below moves focus in, the aperture's starting box is
     the focused picture's (--zoom-from), or, with none to come from (Safari leaves a clicked
     button unfocused), a fallback, but only just after a press: a view no press opened is
     simply there. Nothing under reduced motion. */
  const opener = useRef<{ element: Element | null; image: string }>({ element: null, image });
  useClientLayoutEffect(() => {
    const overlay = dialogRef.current;
    if (!overlay) return;
    opener.current.element = overlay.ownerDocument.activeElement;
    if (reducedMotion()) return;
    const from = focusSource(overlay.ownerDocument);
    if (!from) {
      if (navigator.userActivation?.isActive) overlay.setAttribute('data-zoom-fallback', '');
      return;
    }
    overlay.style.setProperty('--zoom-from', apertureOn(overlay, from));
    overlay.setAttribute('data-zoom-from', '');
  }, []);

  /* Closing plays the opening backwards: the aperture narrows onto the picture the view came
     from, wherever it stands now, and the page is told once it has. After stepping to another
     picture, or with no picture on screen to go back to, the view falls back as the fallback
     opened. Cut short while opening, it closes from where it had got to. Under reduced motion
     it closes at once. The timer is for a page whose animation never ends (a hidden tab). */
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closed = useRef(onClosed);
  useEffect(() => { closed.current = onClosed; }, [onClosed]);
  useEffect(() => () => { if (closing.current) clearTimeout(closing.current); }, []);
  const onClose = useCallback(() => {
    const overlay = dialogRef.current;
    if (closing.current) return;
    if (!overlay || reducedMotion()) { closed.current(); return; }
    const to = opener.current.image === image ? sourceBox(opener.current.element) : null;
    const now = getComputedStyle(overlay);
    overlay.style.setProperty('--zoom-now', now.clipPath === 'none' ? 'inset(0 round 0)' : now.clipPath);
    overlay.style.setProperty('--zoom-now-opacity', now.opacity);
    if (to) overlay.style.setProperty('--zoom-to', apertureOn(overlay, to));
    overlay.removeAttribute('data-zoom-from');
    overlay.removeAttribute('data-zoom-fallback');
    overlay.setAttribute('data-zoom-closing', to ? 'picture' : 'fallback');
    closing.current = setTimeout(() => closed.current(), ZOOM_CLOSE_MS + 120);
  }, [image]);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => previousFocus?.focus({ preventScroll: true });
  }, []);

  const [viewTransform, setViewTransform] = useState({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef(viewTransform);
  viewRef.current = viewTransform;
  const { scale, x: offsetX, y: offsetY } = viewTransform;
  const applyTransform = useCallback((next: { scale: number; x: number; y: number }) => {
    viewRef.current = next;
    setViewTransform(next);
  }, []);
  const [navMotion, setNavMotion] = useState<{ dir: 'prev' | 'next'; seq: number } | null>(null);
  const dragState = useRef<{ startX: number; startY: number; startOffsetX: number; startOffsetY: number } | null>(null);
  const pinchState = useRef<{ startDist: number; startScale: number; artX: number; artY: number } | null>(null);

  const handlePrev = useCallback(() => {
    if (!onPrev || closing.current) return;
    setNavMotion((prev) => ({ dir: 'prev', seq: (prev?.seq ?? 0) + 1 }));
    onPrev();
  }, [onPrev]);

  const handleNext = useCallback(() => {
    if (!onNext || closing.current) return;
    setNavMotion((prev) => ({ dir: 'next', seq: (prev?.seq ?? 0) + 1 }));
    onNext();
  }, [onNext]);

  function clampScale(next: number) {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
  }

  useEffect(() => {
    const overlay = dialogRef.current;
    if (!overlay) return;

    // React's wheel handler can be passive in Chromium. A cancelable native
    // listener lets trackpad pinch (Ctrl+wheel) and regular wheel zoom the art
    // without also zooming the browser page while the viewer is open.
    const onWheel = (event: globalThis.WheelEvent) => {
      if (event.cancelable) event.preventDefault();
      const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      const clampedDelta = Math.max(-240, Math.min(240, distance));
      const cur = viewRef.current;
      const next = clampScale(cur.scale * Math.exp(-clampedDelta * 0.002));
      if (next === cur.scale) return;
      if (next === MIN_SCALE) {
        applyTransform({ scale: MIN_SCALE, x: 0, y: 0 });
        return;
      }
      const rect = stageRef.current?.getBoundingClientRect();
      const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const fx = event.clientX - cx;
      const fy = event.clientY - cy;
      const ratio = next / cur.scale;
      applyTransform({
        scale: next,
        x: fx + (cur.x - fx) * ratio,
        y: fy + (cur.y - fy) * ratio,
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialogRef.current?.querySelector('[role="combobox"][aria-expanded="true"]')) return;
      // A second Escape while the view closes is for what is under it (a collection's dialog), so it
      // ends the closing and goes on; a held key's repeats are still the first press.
      if (event.key === 'Escape' && closing.current && !event.repeat) {
        clearTimeout(closing.current);
        closed.current();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (event.key === 'ArrowLeft' && onPrev) {
        event.preventDefault();
        event.stopPropagation();
        handlePrev();
      } else if (event.key === 'ArrowRight' && onNext) {
        event.preventDefault();
        event.stopPropagation();
        handleNext();
      }
    };
    overlay.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      overlay.removeEventListener('wheel', onWheel);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [applyTransform, onClose, onPrev, onNext, handlePrev, handleNext]);

  function handleMouseDown(e: MouseEvent) {
    const cur = viewRef.current;
    if (cur.scale === MIN_SCALE) return;
    dragState.current = { startX: e.clientX, startY: e.clientY, startOffsetX: cur.x, startOffsetY: cur.y };
  }
  function handleMouseMove(e: MouseEvent) {
    if (!dragState.current) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    applyTransform({ scale: viewRef.current.scale, x: dragState.current.startOffsetX + dx, y: dragState.current.startOffsetY + dy });
  }
  function handleMouseUp() {
    dragState.current = null;
  }

  function touchDistance(touches: React.TouchList) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function stageCenter() {
    const rect = stageRef.current?.getBoundingClientRect();
    return {
      cx: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
      cy: rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
    };
  }

  function handleTouchStart(e: TouchEvent) {
    const cur = viewRef.current;
    if (e.touches.length === 2) {
      const { cx, cy } = stageCenter();
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - cx;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - cy;
      pinchState.current = {
        startDist: Math.max(1, touchDistance(e.touches)),
        startScale: cur.scale,
        artX: (midX - cur.x) / cur.scale,
        artY: (midY - cur.y) / cur.scale,
      };
      dragState.current = null;
    } else if (e.touches.length === 1 && cur.scale > MIN_SCALE) {
      dragState.current = {
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startOffsetX: cur.x,
        startOffsetY: cur.y,
      };
    }
  }
  function handleTouchMove(e: TouchEvent) {
    if (e.touches.length === 2 && pinchState.current) {
      const dist = touchDistance(e.touches);
      const next = clampScale(pinchState.current.startScale * (dist / pinchState.current.startDist));
      if (next === MIN_SCALE) {
        applyTransform({ scale: MIN_SCALE, x: 0, y: 0 });
      } else {
        const { cx, cy } = stageCenter();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - cx;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - cy;
        applyTransform({
          scale: next,
          x: midX - pinchState.current.artX * next,
          y: midY - pinchState.current.artY * next,
        });
      }
    } else if (e.touches.length === 1 && dragState.current) {
      const dx = e.touches[0].clientX - dragState.current.startX;
      const dy = e.touches[0].clientY - dragState.current.startY;
      applyTransform({ scale: viewRef.current.scale, x: dragState.current.startOffsetX + dx, y: dragState.current.startOffsetY + dy });
    }
  }
  function handleTouchEnd() {
    dragState.current = null;
    pinchState.current = null;
  }

  function reset() {
    applyTransform({ scale: 1, x: 0, y: 0 });
  }

  // Animated art: nothing is fetched until the reader picks Animated. A failure goes back to the
  // still picture and says so on the row the animation buttons take.
  const [view, setView] = useState<View>('still');
  const [status, setStatus] = useState<DynamicArtworkStatus | null>(null);
  const animationLabel = (button: { name: string; label: string }) => {
    if (isNamedAnimation(button.name)) return t(`animation.${button.name}`);
    const dialogue = status?.kind === 'ready' ? status.dialogues[button.name] : undefined;
    return dialogue === undefined ? button.label : t('animation.dialogue', { number: dialogue });
  };
  const [playing, setPlaying] = useState<string | null>(null);
  const [request, setRequest] = useState<{ name: string; id: number } | null>(null);

  // Reset zoom, pan, and animation state when cycling to another skin in fullscreen view.
  useEffect(() => {
    applyTransform({ scale: 1, x: 0, y: 0 });
    setVariant('original');
    setView('still');
    setStatus(null);
    setPlaying(null);
    setRequest(null);
  }, [image, name, applyTransform]);
  // The view opens on a click, never on the server, so the stored choice can be read at once.
  const [sound, setSound] = useState(readSound);
  const [volume, setVolume] = useState(() => {
    try {
      const saved = localStorage.getItem('arkpedia:animated-art-volume');
      if (saved !== null && Number.isFinite(Number(saved))) return Math.max(0, Math.min(1, Number(saved)));
    } catch { /* Use the quiet default without storage. */ }
    return .2;
  });
  const volumeFeedback = useVolumeFeedback(Math.round(volume * 100));
  const changeVolume = (value: number) => {
    setVolume(value); volumeFeedback.show();
    try { localStorage.setItem('arkpedia:animated-art-volume', String(value)); } catch { /* Playback still follows the slider. */ }
  };
  const [voiceLanguage, setVoiceLanguage] = useState('cn');
  function toggleSound() {
    setSound((on) => { writeSound(!on); return !on; });
  }
  const animated = model !== null && view === 'animated';
  const ready = animated && status?.kind === 'ready';
  const onStatus = useCallback((next: DynamicArtworkStatus) => {
    setStatus(next);
    if (next.kind === 'error') setView('still');
  }, []);
  function pickView(next: View) {
    setView(next);
    setStatus(null);
    setPlaying(null);
    setRequest(null);
  }
  const transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;

  return (
    <div className="skin-zoom-overlay" ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('zoom.label', { name })} data-gallery={gallery ? '' : undefined}
      onAnimationEnd={event => { if (closing.current && event.target === event.currentTarget) { clearTimeout(closing.current); closed.current(); } }}
      onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]') ?? []).filter(element => element.getClientRects().length);
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      {gallery && <div className="skin-zoom-caption" aria-live="polite">{name}</div>}
      <div
        className="skin-zoom-viewport"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* The canvas takes the still picture's box and its zoom and pan; the picture stays as the
            poster until the first frame is drawn. */}
        <div key={navMotion?.seq ?? 0} ref={stageRef} className={`skin-zoom-stage${navMotion ? ` skin-slide-${navMotion.dir}` : ''}`}>
          <ContentImg
            src={getSkinArtworkOriginal(image)}
            alt={name}
            width={1600}
            height={900}
            className="skin-zoom-image"
            style={{
              maxWidth: '90vw',
              maxHeight: gallery ? '100%' : '80vh',
              width: gallery ? '100%' : 'auto',
              height: gallery ? '100%' : 'auto',
              background: gallery?.lightBackground ? 'var(--scrim-ink)' : undefined,
              objectFit: 'contain',
              transform,
              cursor: scale > MIN_SCALE ? 'grab' : 'default',
              visibility: ready ? 'hidden' : undefined,
            }}
            draggable={false}
          />
          {animated && (
            <DynamicArtwork key={model} model={model} poster={getSkinArtworkOriginal(image)} label={name} transform={transform} scale={scale} request={request}
              sound={sound} volume={volume} voiceOperator={voiceOperator} voiceLanguage={voiceLanguage} onStatus={onStatus} onPlaying={setPlaying} />
          )}
        </div>
      </div>

      {/* One row for the animations, held at a control's height from the start, so the artwork's
          box does not move when the buttons arrive or a message replaces them. */}
      {model !== null && (
        <div className="skin-zoom-animations" aria-live="polite">
          {ready && status?.kind === 'ready' ? (<>
            {status.animations.length > 6 ? <StyledSelect className="scrim-control" label={t('zoom.animation')} value={playing ?? ''}
              options={animationButtons(status.animations, status.labels).map(button => ({value:button.name,label:animationLabel(button)}))}
              onChange={name => setRequest(last => ({name,id:(last?.id ?? 0) + 1}))} /> : <div role="group" aria-label={t('zoom.animation')} className="seg-control">
              {animationButtons(status.animations, status.labels).map((button) => (
                <button key={button.name} type="button" className="filter-chip" aria-pressed={playing === button.name}
                  onClick={() => setRequest((last) => ({ name: button.name, id: (last?.id ?? 0) + 1 }))}>
                  {animationLabel(button)}
                </button>
              ))}
            </div>}
            {status.voiceLanguages.length > 0 && <StyledSelect className="scrim-control" label={t('zoom.voiceLanguage')} value={status.voiceLanguage ?? ''}
              options={status.voiceLanguages} onChange={setVoiceLanguage}
              renderValue={option => t('zoom.voice', { language: option.label })} />}
            {/* Soundtracks and authored voice actions share the sound preference. */}
            {status.sound && (
              <>
              <button type="button" className="filter-chip" aria-pressed={sound} onClick={toggleSound}>
                {t('zoom.sound')}
              </button>
              <label className="skin-zoom-volume"><span className="visually-hidden">{t('zoom.volume')}</span>
                <VolumeIcon muted={volume === 0} size={16} />
                <input type="range" min="0" max="100" step="1" value={Math.round(volume * 100)} aria-label={t('zoom.volume')} aria-valuetext={`${Math.round(volume * 100)}%`}
                  {...volumeFeedback.events} onChange={event => changeVolume(Number(event.target.value) / 100)} />
              </label>
              {volumeFeedback.output}
              </>
            )}
          </>) : animated ? (
            <span className="skin-zoom-status">{t('zoom.loading')}</span>
          ) : status?.kind === 'error' ? (
            <span className="skin-zoom-status">{status.reason === 'webgl' ? t('zoom.noWebgl') : t('zoom.loadFailed')}</span>
          ) : null}
        </div>
      )}

      {details && <details className="skin-zoom-details"><summary>{t('zoom.details')}</summary>{details}</details>}
      {alternate && <div className="skin-zoom-versions" aria-hidden={view !== 'animated'} style={{ visibility: view === 'animated' ? 'visible' : 'hidden' }}><SegmentedControl label={t('zoom.version')} value={variant}
          options={[{ value: 'original', label: t('zoom.version1'), disabled: view !== 'animated' }, { value: 'alternate', label: t('zoom.version2'), disabled: view !== 'animated' }]}
          onChange={next => { setVariant(next); setStatus(null); setPlaying(null); setRequest(null); }} /></div>}
      <div className="skin-zoom-controls">
        {gallery?.navigation}
        {positionLabel && <span className="skin-zoom-position" aria-live="polite">{positionLabel}</span>}
        {model !== null && <SegmentedControl label={t('zoom.artwork')} options={VIEWS.map(value => ({ value, label: t(`zoom.${value}`) }))} value={view} onChange={pickView} />}
        {onPrev && (
          <button
            type="button"
            className="btn-bare skin-zoom-nav skin-zoom-prev"
            onClick={(e) => { e.stopPropagation(); handlePrev(); }}
            aria-label={t('detail.previous')}
          >
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
        )}
        {onNext && (
          <button
            type="button"
            className="btn-bare skin-zoom-nav skin-zoom-next"
            onClick={(e) => { e.stopPropagation(); handleNext(); }}
            aria-label={t('detail.next')}
          >
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        )}
        <div className="skin-zoom-actions">
          <button type="button" className={gallery ? 'ghost btn-icon' : 'ghost'} onClick={reset} disabled={scale === MIN_SCALE}
            aria-label={gallery ? t('zoom.reset') : undefined} title={gallery ? t('zoom.reset') : undefined}>
            {gallery ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 4v6h6M3.5 10a8.5 8.5 0 1 1 2 8" /></svg> : t('zoom.reset')}
          </button>
          {gallery ? <XButton ref={closeRef} label={closeLabel ?? t('zoom.close')} onClick={onClose} />
          : <button ref={closeRef} type="button" className="primary" onClick={onClose}>
            {closeLabel ?? t('zoom.close')}
          </button>}
        </div>
      </div>
    </div>
  );
}
