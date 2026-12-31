import { subscribeReducedMotion } from '@/lib/settings/useReducedMotion';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useChibiVoice } from './useChibiVoice';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_CHIBI_TEXT } from './chibiStrings';
import { useVoiceLanguageName } from './useVoiceLanguageName';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resizeChibiWindow, type ChibiWindowEdge, type ChibiWindowRect } from '@/lib/operators/chibiWindowSize';
import { createPortal } from 'react-dom';
import ChibiCanvas from './ChibiCanvas';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import useVolumeFeedback from '@/components/ui/useVolumeFeedback';
import VolumeIcon from '@/components/ui/VolumeIcon';
import { loadChibiAnimations, chibiAnimationLabel } from '@/lib/operators/chibiAnimations';
import { chooseChibiTap, chibiIdleAnimation } from '@/lib/operators/chibiRoutine';
import type { ChibiAnimation, ChibiBreak } from '@/lib/operators/chibiRoutine';
import type { ChibiViewerConfig } from './ChibiViewerProvider';
import type { ChibiModel } from '@/lib/operators/chibi';

const ignoreAnimation = () => {};
const EMPTY: ChibiAnimation[] = [];
type Point = { x: number; y: number };
const RESIZE_EDGES: ChibiWindowEdge[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

export interface Pet extends ChibiViewerConfig { model: ChibiModel; paused: boolean }
interface Controls {
  closeViewer: () => void;
  walkOnPage: (pet: Pet, point: Point) => void;
  startDrag: (event: React.PointerEvent<HTMLCanvasElement>, pet: Pet) => void;
  dismiss: () => void;
  language: string;
  setLanguage: (language: string) => void;
  volume: number;
  setVolume: (volume: number) => void;
}

/** An app-owned, non-modal viewer. Closing it leaves the roaming canvas alive. */
export default function ChibiWindow({ config, open, roaming, controls: chibi }: {
  config: ChibiViewerConfig; open: boolean; roaming: boolean; controls: Controls;
}) {
  const text = useSiteText(OPERATOR_CHIBI_TEXT);
  const languageName = useVoiceLanguageName();
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [selected, setSelected] = useState({ base: false, clip: 'Idle' });
  const [catalogue, setCatalogue] = useState<Partial<Record<'front' | 'back' | 'walk', ChibiAnimation[]>>>({});
  const [error, setError] = useState('');
  const [previewPaused, setPreviewPaused] = useState(reducedMotion);
  useEffect(() => subscribeReducedMotion(() => {
    if (reducedMotion()) setPreviewPaused(true);
  }), []);
  const [sequence, setSequence] = useState(0);
  const paused = previewPaused;
  const [playing, setPlaying] = useState(selected);
  const [reaction, setReaction] = useState<ChibiBreak | null>(null);
  const playVoice = useChibiVoice(config.voices, chibi, open);
  const volumeFeedback = useVolumeFeedback(Math.round(chibi.volume * 100));
  const completed = useRef(false);
  useEffect(() => { completed.current = false; }, [playing, sequence]);
  const onAnimationComplete = useCallback((looping: boolean) => {
    // Queued poses start at the next cycle boundary, including looping clips.
    completed.current = !looping;
    if (!looping && !reaction && playing.base === selected.base && playing.clip === selected.clip) setPreviewPaused(true);
    setReaction(null);
    setPlaying(selected);
  }, [selected, playing, reaction]);
  const windowRef = useRef<HTMLDivElement>(null), position = useRef<Point>({ x: 8, y: 8 });
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const resizing = useRef<{ pointer: number; edge: ChibiWindowEdge; origin: Point; rect: ChibiWindowRect } | null>(null);
  const resizeTo = useCallback((rect: ChibiWindowRect) => {
    const element = windowRef.current; if (!element) return;
    position.current = { x: rect.x, y: rect.y };
    element.style.left = `${rect.x}px`; element.style.top = `${rect.y}px`;
    element.style.width = `${rect.width}px`; element.style.height = `${rect.height}px`;
    setDimensions({ width: rect.width, height: rect.height });
  }, []);
  const placed = useRef(false), drag = useRef<{ pointer: number; offset: Point } | null>(null);
  const place = useCallback((point: Point) => {
    const element = windowRef.current; if (!element) return;
    const bounds = element.getBoundingClientRect();
    position.current = { x: Math.max(8, Math.min(window.innerWidth - bounds.width - 8, point.x)),
      y: Math.max(8, Math.min(window.innerHeight - bounds.height - 8, point.y)) };
    element.style.left = `${position.current.x}px`; element.style.top = `${position.current.y}px`;
  }, []);
  useEffect(() => {
    setCatalogue({}); setFacing('front'); setSelected({ base: false, clip: 'Idle' }); setPlaying({ base: false, clip: 'Idle' }); completed.current = false;
  }, [config.models, config.label]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setError('');
    Promise.all(Object.entries(config.models).map(async ([key, model]) => {
      const animations = await loadChibiAnimations(model);
      if (active) setCatalogue(value => ({ ...value, [key]: animations }));
    })).catch(() => { if (active) setError('animations'); });
    return () => { active = false; };
  }, [config.models, config.label, open]);
  useEffect(() => {
    if (!open) { placed.current = false; return; }
    if (!windowRef.current) return;
    if (!placed.current) {
      const source = config.returnFocus?.getBoundingClientRect();
      place({ x: (source?.right ?? window.innerWidth) - windowRef.current.offsetWidth, y: source?.top ?? 8 });
      placed.current = true;
    } else place(position.current);
    windowRef.current.focus({ preventScroll: true });
    const resize = () => place(position.current);
    const observer = new ResizeObserver(resize); observer.observe(windowRef.current);
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, [open, config.label, config.returnFocus, place]);
  useEffect(() => {
    if (!open) return;
    const move = (event: PointerEvent) => {
      const active = resizing.current;
      if (active && event.pointerId === active.pointer) {
        event.preventDefault();
        resizeTo(resizeChibiWindow(active.rect, active.edge, event.clientX - active.origin.x, event.clientY - active.origin.y, { width: window.innerWidth, height: window.innerHeight }));
        return;
      }
      if (event.pointerId !== drag.current?.pointer) return;
      event.preventDefault(); place({ x: event.clientX - drag.current.offset.x, y: event.clientY - drag.current.offset.y });
    };
    const finish = () => { drag.current = null; resizing.current = null; };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish); window.addEventListener('pointercancel', finish); window.addEventListener('blur', finish);
    return () => { finish(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', finish); window.removeEventListener('blur', finish); };
  }, [open, place, resizeTo]);
  const shown = config.models[facing] ? facing : config.models.front ? 'front' : 'back';
  const battleModel = config.models[shown], model = playing.base ? config.models.walk : battleModel;
  useEffect(() => { if (!reaction && (paused || completed.current || !model)) setPlaying(selected); }, [selected, paused, model, reaction]);
  const battle = catalogue[shown] ?? EMPTY, base = catalogue.walk ?? EMPTY;
  const sharedReaction = !base.some(pose => pose.duration > 0 && /^Interact(?:[_\d].*)?$/i.test(pose.name)) || !base.some(pose => pose.duration > 0 && /^Special(?:[_\d].*)?$/i.test(pose.name));
  const choices = useMemo(() => [...battle.map(pose => ({ value: `battle:${pose.name}`, label: pose.name, pose, base: false })),
    ...base.map(pose => ({ value: `base:${pose.name}`, label: chibiAnimationLabel(pose.name, true, sharedReaction), pose, base: true }))], [battle, base, sharedReaction]);
  const selectedPose = (selected.base ? base : battle).find(pose => pose.name === selected.clip);
  useEffect(() => {
    // Do not replace a battle selection just because the base catalogue loaded first.
    if (selectedPose || !choices.length || (selected.base ? !catalogue.walk : battleModel && !catalogue[shown])) return;
    const preferBase = selected.base || !battle.length;
    const idle = chibiIdleAnimation(preferBase ? base : battle);
    const first = choices.find(choice => choice.base === preferBase && choice.pose.name === idle) ?? choices[0];
    setSelected({ base: first.base, clip: first.pose.name });
  }, [selectedPose, selected.base, base, battle, choices, catalogue, battleModel, shown]);
  const onAnimationsChange = useCallback((names: string[], durations?: Record<string, number>) => {
    const key = playing.base ? 'walk' : shown;
    setCatalogue(value => ({ ...value, [key]: names.map(name => ({ name, duration: durations?.[name] ?? 0 })) }));
  }, [playing.base, shown]);
  const tap = () => {
    const next = chooseChibiTap(base, false, Math.random, false);
    playVoice(false);
    if (next && config.models.walk) { setReaction(next); setPlaying({ base: true, clip: next.clip }); setSequence(value => value + 1); }
  };
  const play = () => {
    setPreviewPaused(false);
    if (paused || completed.current) { setPlaying(selected); setSequence(value => value + 1); completed.current = false; }
  };
  const nextPet = () => {
    const walking = config.models.walk ?? model;
    return walking ? { ...config, model: walking, paused: reducedMotion(), returnFocus: config.returnFocus } : null;
  };
  const furnitureActivity = playing.base && /^(sit|sleep)(?:[_\d].*)?$/i.test(playing.clip) ? /^sit/i.test(playing.clip) ? 'sit' : 'sleep' : undefined;
  if (!open) return null;
  return createPortal(<div ref={windowRef} className="chibi-window" role="dialog" aria-label={text('chibi.viewerOf', { label: config.label })} tabIndex={-1}
    style={{ left: position.current.x, top: position.current.y, width: dimensions ? `min(${dimensions.width}px, calc(100vw - 16px))` : undefined, height: dimensions ? `min(${dimensions.height}px, calc(100dvh - 16px))` : undefined }} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); chibi.closeViewer(); }
    }}>
    <div className="chibi-window-header">
      <button type="button" className="btn-bare chibi-window-drag" aria-label={text('chibi.move')} title={text('chibi.moveHint')}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.preventDefault(); event.currentTarget.focus({ preventScroll: true });
          drag.current = { pointer: event.pointerId, offset: { x: event.clientX - position.current.x, y: event.clientY - position.current.y } };
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          place({ x: position.current.x + (event.key === 'ArrowLeft' ? -20 : event.key === 'ArrowRight' ? 20 : 0),
            y: position.current.y + (event.key === 'ArrowUp' ? -20 : event.key === 'ArrowDown' ? 20 : 0) });
        }}><strong>{text('chibi.button')}</strong><span>{config.label}</span></button>
      {!!battleModel && <SegmentedControl label={text('chibi.facing')} value={shown} options={(['front', 'back'] as const).filter(key => config.models[key]).map(value => ({ value, label: value === 'front' ? text('chibi.front') : text('chibi.back') }))}
        onChange={value => { setFacing(value); if (selected.base) setSelected({ base: false, clip: 'Idle' }); }} />}
      <XButton label={text('chibi.close')} onClick={chibi.closeViewer} />
    </div>
    {model ? <ChibiCanvas model={model} label={config.label} animation={playing.clip} onAnimationChange={ignoreAnimation}
      onAnimationsChange={onAnimationsChange} onAnimationComplete={onAnimationComplete} animationSequence={sequence} paused={paused} moving={false} flipped={false} activity={reaction?.activity ?? furnitureActivity} playWhilePaused={Boolean(reaction)} onTap={tap}
      roaming={false} onPointerDown={event => { const next = nextPet(); if (next) chibi.startDrag(event, next); }} />
      : <p className="hint" role="status">{text('chibi.missing')}</p>}
    {model && <div className="chibi-controls">
      <StyledSelect className="chibi-animation" label={text('chibi.animation')} value={`${selected.base ? 'base' : 'battle'}:${selected.clip}`} options={choices}
        onChange={value => { const choice = choices.find(choice => choice.value === value); if (choice) setSelected({ base: choice.base, clip: choice.pose.name }); }} />
      <button className="ghost btn-icon" type="button" aria-label={paused ? text('chibi.play') : text('chibi.pause')} title={paused ? text('chibi.playSelected') : text('chibi.pause')} disabled={!selectedPose}
        onClick={() => paused ? play() : setPreviewPaused(true)}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d={paused ? 'M6.5 4.2 16 10l-9.5 5.8z' : 'M5 4h3.5v12H5zm6.5 0H15v12h-3.5z'} />
        </svg>
      </button>
    </div>}
    {(model || roaming) && <div className="chibi-page-controls"><button className="ghost" type="button" onClick={() => {
      if (roaming) chibi.dismiss(); else { const next = nextPet(); if (next && windowRef.current) { const bounds = windowRef.current.getBoundingClientRect(); const point = bounds.left >= 168 ? { x: bounds.left - 168, y: bounds.top }
          : window.innerHeight - bounds.bottom >= 188 ? { x: 8, y: bounds.bottom + 8 }
          : bounds.top >= 188 ? { x: 8, y: bounds.top - 188 } : { x: 8, y: window.innerHeight - 180 };
        chibi.walkOnPage(next, point); } }
    }}>{roaming ? text('chibi.returnToViewer') : text('chibi.walkOnPage')}</button>{roaming && <button type="button" className="ghost" onClick={() => { const next = nextPet(); if (next) chibi.walkOnPage(next, { x: 8, y: window.innerHeight - 200 }); }}>{text('chibi.addAnother')}</button>}
      <div className="chibi-audio-controls">
        {!!config.voices?.languages?.length && <StyledSelect className="chibi-language" label={text('chibi.voiceLanguage')} menuMinWidth={160} align="end"
          value={config.voices.languages.some(pack => pack.id === chibi.language) ? chibi.language : config.voices.languages.find(pack => pack.tap?.url === config.voices?.tap?.url)?.id ?? config.voices.languages[0].id}
          options={config.voices.languages.map(pack => ({ value: pack.id, label: languageName(pack.label) }))} onChange={chibi.setLanguage} />}
        <label className="chibi-volume"><span className="visually-hidden">{text('chibi.volume')}</span>
          <VolumeIcon muted={chibi.volume === 0} size={16} />
          <input type="range" min="0" max="100" step="1" value={Math.round(chibi.volume * 100)} aria-label={text('chibi.volume')} aria-valuetext={`${Math.round(chibi.volume * 100)}%`}
            {...volumeFeedback.events} onChange={event => { chibi.setVolume(Number(event.target.value) / 100); volumeFeedback.show(); }} />
        </label>
      </div>
    </div>}
    {volumeFeedback.output}
    {error && <p className="hint" role="status">{text('chibi.animationsFailed')}</p>}
    {RESIZE_EDGES.map(edge => <button key={edge} type="button" className={`chibi-window-resize chibi-window-resize-${edge}`} tabIndex={edge === 'se' ? 0 : -1}
      aria-label={text('chibi.resizeFrom', { edge: text(`chibi.edge.${edge}`) })} title={text('chibi.resizeHint')}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary || !windowRef.current) return;
        event.preventDefault(); event.stopPropagation();
        const bounds = windowRef.current.getBoundingClientRect();
        drag.current = null;
        resizing.current = { pointer: event.pointerId, edge, origin: { x: event.clientX, y: event.clientY }, rect: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } };
        event.currentTarget.setPointerCapture(event.pointerId);
      }} onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) || !windowRef.current) return;
        event.preventDefault(); event.stopPropagation();
        const bounds = windowRef.current.getBoundingClientRect();
        resizeTo(resizeChibiWindow(bounds, edge, event.key === 'ArrowLeft' ? -20 : event.key === 'ArrowRight' ? 20 : 0,
          event.key === 'ArrowUp' ? -20 : event.key === 'ArrowDown' ? 20 : 0, { width: window.innerWidth, height: window.innerHeight }));
      }} />)}
  </div>, document.body);
}
