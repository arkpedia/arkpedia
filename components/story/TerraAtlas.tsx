import dynamic from 'next/dynamic';
import { memo, useCallback, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import { useContentUrl } from '@/lib/content/context';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { tileTransform, closeEffect, TERRA_LANDMARKS, TERRA_WIDTH } from '@/lib/story/terraAtlas';
import preview from '@/lib/story/terraPreviews.json';
import { requiresMapBacking } from '@/lib/story/terraMotion';
import { GROUND, GROUND_SPAN, LANDMARK_ACCENTS, fullTiles, intersects, visibleLandmarks, overviewEffects, reconcileLayers, visibleGround, visibleTiles, type Camera, type Layer, type Tile } from '@/lib/story/terraDetail';
import type { TerraBudget } from '@/lib/story/terraSettings';
import { LOCAL_STORY, storyReleaseUrl } from '@/lib/story/storyRelease';
import { canShowTerraReview, TERRA_FALLBACK_ROOT, TERRA_REVIEW_ROOT } from '@/lib/story/terraReview';
import type { Frame, Point } from '@/lib/story/terraLayout';
import type { ConstructionLift } from '@/lib/story/terraConstruction';
import { TerraConstruction } from './TerraConstruction';
import { TerraStoryConstruction, useStoryConstruction } from './TerraStoryConstruction';
import styles from './TerraMap.module.css';

// Each tier shares a projection and ground shadows baked by arkpedia-image-assets.
const TerraMotion = dynamic(() => import('./TerraMotion').then(module => module.TerraMotion), { ssr: false });
const TerraMotionAtlas = dynamic(() => import('./TerraMotion').then(module => module.TerraMotionAtlas), { ssr: false });
const directory = LOCAL_STORY ? TERRA_REVIEW_ROOT : storyReleaseUrl('story-map');
const revision = preview.revision;
const versions: Record<string, string> = LOCAL_STORY ? preview.versions : {};
const grid = preview.localGrid;
const cells = new Map(grid?.keys.map((key, index) => [key, index]));
function art(file: string, fallback = false) {
  if (fallback) {
    if (LOCAL_STORY) return TERRA_FALLBACK_ROOT + '/' + file;
    // Both resolutions are in the same projection. Try the other size
    // once before falling back to navigation without the illustrated atlas.
    file = file === 'terra.webp' ? 'terra-small.webp' : 'terra.webp';
  }
  const stamp = versions[file];
  return directory + '/' + file + (stamp ? '?v=' + stamp : '');
}

export interface TerraArt {
  atlas: 'loading' | 'ready' | 'failed' | 'fallback';
  ready: string[]; failed?: string; scanning?: string[]; lift?: ConstructionLift;
}

interface Props {
  motion: boolean;
  moving: boolean;
  panning: boolean;
  budget: TerraBudget;
  inspecting: boolean;
  detail?: string;
  subject?: string;
  setArt: (state: TerraArt) => void;
  automatic: boolean;
  regional: boolean;
  observe: RefObject<((gesture?: 'pan' | 'end') => void) | null>;
  live: RefObject<Camera>;
  frame: Frame;
  center: Point;
  magnification: number;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

// Time new scans against the map itself. Story labels and buttons have
// longer transitions, and the first visible scan row needs a frame to
// paint. Re-read the active transition so a retarget inherits no deadline.
const scanLead = 120;
function useArrival(atlas: RefObject<HTMLImageElement | null>, viewport: Frame, target: string, moving: boolean, panning: boolean) {
  const [arrived, setArrived] = useState<{ target: string; viewport: Frame }>();
  useClientLayoutEffect(() => {
    setArrived(undefined);
    if (!target || panning) return;
    let previous = '', stationary = 0;
    const check = (now: number) => {
      const world = atlas.current?.closest('[data-terra-motion="atlas"]');
      const surface = world?.parentElement?.parentElement;
      if (!world || !surface) return;
      // Reflowing the story footer can retarget the whole flight. Wait
      // until useTerraCamera has applied the measured viewport.
      if (surface.hasAttribute('data-drag') || surface.clientWidth !== viewport.width || surface.clientHeight !== viewport.height) {
        previous = '';
      } else {
        const projection = getComputedStyle(world).transform;
        const flight = world.getAnimations().find(a => 'transitionProperty' in a && a.transitionProperty === 'transform');
        if (flight) {
          previous = '';
          if (!flight.pending && flight.playState === 'running' && flight.playbackRate > 0 &&
            Number(flight.effect?.getComputedTiming().endTime) - Number(flight.currentTime) <= scanLead * flight.playbackRate) {
            // Commit once on this frame. A deferred update can miss the
            // entire flight tail even when the sprite is already prepared.
            flushSync(() => setArrived({ target, viewport }));
            return;
          }
        } else {
          // Wheel zoom is instantaneous. Leave a short quiet interval
          // after the latest movement rather than starting mid-gesture.
          if (projection !== previous) stationary = now;
          else if (!moving || now - stationary >= 110) {
            setArrived({ target, viewport });
            return;
          }
          previous = projection;
        }
      }
      frame = requestAnimationFrame(check);
    };
    let frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [target, viewport, moving, panning, atlas]);
  return !panning && arrived?.target === target && arrived.viewport === viewport;
}

export const TerraAtlas = memo(function TerraAtlas({ moving: cameraMoving, panning, detail, subject, setArt, automatic, regional, observe, live, frame, center, magnification, motion, budget, inspecting }: Props) {
  const { limited, quality, meshes, accents, all } = budget;
  const url = useContentUrl();
  const atlas = useRef<HTMLImageElement>(null);
  const [fallback, setFallback] = useState(false);
  const [base, setBase] = useState<TerraArt['atlas']>('loading');
  const current = { small: art('terra-small.webp', fallback), large: art('terra.webp', fallback) };
  const [displayed, setDisplayed] = useState<typeof current>();
  const swapping = displayed && (current.small !== displayed.small || current.large !== displayed.large);
  const [loaded, setLoaded] = useState(revision);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [ground, setGround] = useState<Layer[]>([]);
  const groundPlan = useRef<Tile[]>([]);
  const [inView, setInView] = useState<string[]>([]);
  const [effects, setEffects] = useState<string[]>([]);
  const [moving, setMoving] = useState<{ id: string; pixels: number }[]>([]);
  const [running, setRunning] = useState<Record<string, string>>({});
  const onRunning = useCallback((id: string, effects: string) => {
    setRunning(old => (old[id] ?? '') === effects ? old : { ...old, [id]: effects });
  }, []);
  const full = quality === 'ultra';
  const plan = useRef<Tile[]>([]);
  const slots = useRef(3);
  const { x, y } = center;
  const last = useRef<TerraArt>({ atlas: 'loading', ready: [] });
  const [sheet, setSheet] = useState<'loading' | 'ready' | 'failed'>('loading');
  const source = url(art('terra-local.webp'));
  const stable = loaded === revision && !swapping && !fallback && base === 'ready';
  const animate = stable && !inspecting && motion && meshes > 0 && (!LOCAL_STORY || canShowTerraReview());
  // A threshold crossing owns the whole regional layer, including swaps
  // from sprite to detail to live mesh. Deep links and restored routes
  // enter directly. Keep the sheet alive until the reverse scan finishes.
  const gridImage = useRef<HTMLImageElement>(null);
  const [phase, setPhase] = useState<'open' | 'closed' | 'waiting' | 'scanning'>('closed');
  const finishBuild = useCallback((open: boolean) => setPhase(open ? 'open' : 'closed'), []);
  const crossing = phase === 'scanning' || (regional ? phase === 'waiting' || (phase === 'closed' && cameraMoving) : phase === 'open');
  const building = !!grid && automatic && animate && crossing &&
    (regional ? sheet !== 'failed' : sheet === 'ready');
  const pending = building && phase !== 'scanning';
  const departing = pending && !regional;
  const destination = automatic ? pending ? 'region' : '' : animate ? detail ?? 'city' : '';
  const arrived = useArrival(atlas, frame, destination, cameraMoving, panning);
  useClientLayoutEffect(() => {
    if (!building) { finishBuild(regional); return; }
    if (phase === 'scanning') return;
    if (arrived && sheet === 'ready') setPhase('scanning');
    else if (regional) setPhase('waiting');
    // A stalled sheet must not hold back usable individual images.
    if (arrived && sheet === 'loading') {
      const timer = setTimeout(() => finishBuild(regional), 450);
      return () => clearTimeout(timer);
    }
  }, [building, regional, sheet, finishBuild, arrived, phase]);

  // A selection may start on a shared preview, especially on a phone.
  // Retain its decoded sheet until returning to regional browsing. This
  // also lets the selected cell bridge the wait for its full-size tile.
  const useGrid = building || (!!grid && stable && regional && (sheet === 'ready' || (automatic && inView.some(id => cells.has(id)))));
  const gridReady = useGrid && sheet === 'ready';
  const carry = !automatic && gridReady && detail && cells.has(detail) &&
    !layers.some(t => t.id === detail && t.state !== 'loading') ? detail : undefined;
  // A permanent city is already painted on the map. It has no miniature
  // selected, but the previous miniature still needs its exit animation.
  const miniature = !automatic && detail && TERRA_LANDMARKS[detail]?.localOnly ? detail : undefined;
  const selection = miniature && layers.find(t => t.id === miniature && t.state === 'ready');
  const story = useStoryConstruction(!automatic && animate, miniature, !!selection, carry, gridImage, arrived);
  const lift = story.scans.find(scan => scan.opening && !scan.waiting)?.source.lift;
  const scanning = useMemo(() => story.scans.map(scan => scan.id), [story.scans]);
  const shared = !!grid && regional && sheet !== 'failed';
  const sharedSites = useMemo(() => {
    if (!animate || !all) return [];
    return moving.flatMap(({ id, pixels }) => {
      if (!inView.includes(id)) return [];
      const site = TERRA_LANDMARKS[id];
      if (scanning.includes(id) || (building && site.localOnly)) return [];
      // Wait for the backing art. A failed full image may still have a
      // perfectly usable sheet cell, medium tile, or baked world city.
      const decoded = layers.some(t => t.id === id && t.state === 'ready');
      if (!decoded) {
        if (full && !layers.some(t => t.id === id && t.state === 'failed')) return [];
        if (site.localOnly && !(gridReady && automatic && cells.has(id))) return [];
      }
      return [{ id, pixels }];
    });
  }, [animate, all, moving, inView, automatic, layers, full, gridReady, building, scanning]);

  // During a local review the atlas may be replaced while this camera is
  // still open. Retain the native picture while it swaps sources, but never
  // composite an earlier decoded layer with a newer projection.
  useClientLayoutEffect(() => {
    if (loaded === revision) return;
    setLoaded(revision);
    plan.current = [];
    groundPlan.current = [];
    setGround([]);
    setLayers([]);
    setFallback(false);
    setBase('loading');
  }, [revision, loaded]);

  useClientLayoutEffect(() => {
    if (!useGrid) setSheet('loading');
  }, [useGrid, source]);

  useClientLayoutEffect(() => {
    // The base image already contains the world settlements. A story-only
    // hit area must wait for a visible decoded layer, including on promotion.
    const ready = automatic
      ? inView.filter(id => TERRA_LANDMARKS[id] && (TERRA_LANDMARKS[id].localOnly
        ? regional && !building && stable && ((gridReady && cells.has(id)) || layers.some(t => t.id === id && t.state === 'ready')) : stable))
      : carry ? [carry] : layers.filter(t => t.state === 'ready' && detail === t.id).map(t => t.id);
    const failed = detail && (fallback || layers.some(t => t.id === detail && t.state === 'failed' && !ready.includes(detail)))
      ? detail : undefined;
    const old = last.current;
    if (old.atlas === base && old.failed === failed && old.lift === lift && same(old.ready, ready) && same(old.scanning ?? [], scanning)) return;
    last.current = { atlas: base, ready, failed, scanning, lift };
    setArt(last.current);
  }, [layers, inView, automatic, detail, fallback, setArt, base, gridReady, regional, stable, carry, building, scanning, lift]);

  const failBase = () => {
    if (!fallback) setFallback(true);
    else setBase('failed');
  };
  const showBase = async (image: HTMLImageElement) => {
    // A responsive picture may clear currentSrc for a frame when swapped
    // in place. Only a hot replacement needs an outgoing decoded copy.
    if (swapping) {
      try { await image.decode(); }
      catch { if (image === atlas.current && !image.naturalWidth) failBase(); return; }
    }
    if (image !== atlas.current) return;
    setDisplayed(current);
    setBase(fallback ? 'fallback' : 'ready');
  };
  useClientLayoutEffect(() => {
    // A server-rendered image can fail before hydration attaches onError.
    if (!atlas.current?.complete) return;
    if (atlas.current.naturalWidth) void showBase(atlas.current);
    else failBase();
  }, [fallback, revision]);

  useClientLayoutEffect(() => {
    const id = detail === 'yan' ? 'sui' : detail;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const sample = (drag = false) => {
      const camera = live.current;
      const limit = limited ? 2 : full || quality === 'high' ? 4 : 3;
      const old = plan.current;
      const selected = automatic ? undefined : id;
      const visible = visibleLandmarks(frame, { x, y }, magnification, camera, automatic && regional, selected);
      const next: Tile[] = !stable ? [] : inspecting && id ? [{ id, level: 'full' }]
        : full ? fullTiles(visible, selected) : !automatic && !id ? []
        : visibleTiles(frame, { x, y }, magnification, camera, old, window.devicePixelRatio, limited, regional, shared, selected, quality);
      if (limit !== slots.current || old.length !== next.length || next.some(t => !old.some(o => o.id === t.id && o.level === t.level))) {
        slots.current = limit;
        plan.current = next;
        setLayers(current => reconcileLayers(current, next, limit));
      }
      const fine = !document.hidden && stable;
      const cells = visibleGround(frame, { x, y }, magnification, camera, groundPlan.current, limited || !fine, automatic);
      if (cells.length !== groundPlan.current.length || cells.some(cell => !groundPlan.current.some(t => cell.id === t.id))) {
        groundPlan.current = cells;
        setGround(current => reconcileLayers(current, cells, 2));
      }
      const overview = automatic && !regional && !all;
      const animated = motion && fine && overview ? overviewEffects(frame, { x, y }, magnification, camera) : [];
      const candidates = all ? visible : next.map(t => t.id).filter(key => automatic ? visible.includes(key) : key === id);
      // A continuous pan may cross many cities. Keep a visible live
      // canvas ahead of a new candidate so they never fight for a slot.
      clearTimeout(settle);
      if (animate && !overview && !document.hidden) {
        const scale = magnification * camera.scale * window.devicePixelRatio;
        const refresh = () => setMoving(old => {
          const keep = !drag || all ? [] : old.map(site => site.id).filter(id => candidates.includes(id));
          const ordered = keep.length ? [...keep, ...candidates.filter(id => !keep.includes(id))] : candidates;
          const sites = ordered.slice(0, meshes).map(id => {
            // Supersample tiny glows on Ultra so they do not quantize to a
            // single static pixel at world zoom on standard-density displays.
            const span = TERRA_LANDMARKS[id].size * (all ? Math.max(2, scale) : scale);
            return { id, pixels: all ? Math.ceil(span) : 128 * Math.ceil(span / 128) };
          });
          return old.length === sites.length &&
            sites.every(({ id, pixels }, i) => old[i].id === id && old[i].pixels === pixels) ? old : sites;
        });
        if (drag) refresh();
        else settle = setTimeout(refresh, 140);
      } else setMoving(previous => previous.length ? [] : previous);
      // Assign the motion budget to sites nearest the camera first. Display
      // order still follows the stable site order for keyboard navigation.
      if (motion && fine && !overview) for (const id of candidates) {
        if (animated.length >= accents) break;
        LANDMARK_ACCENTS[id].forEach((accent, i) => {
          if (animated.length < accents && intersects(frame, { x, y }, magnification, camera, accent)) animated.push(id + ':' + i);
        });
      }
      if (automatic || all) setInView(previous => same(previous, visible) ? previous : visible);
      setEffects(previous => same(previous, animated) ? previous : animated);
    };

    sample();
    // Sample gestures, never animate in JS. The terminal sample observes
    // both fingers and the final camera even after a quick change of direction.
    let pending: ReturnType<typeof setTimeout> | undefined;
    let progress: ReturnType<typeof setTimeout> | undefined;
    observe.current = gesture => {
      clearTimeout(settle);
      // Ignore a quick fling, but admit new visible content during a
      // sustained drag. The terminal sample also sharpens after a hold.
      if (gesture === 'pan' && !limited) {
        progress ??= setTimeout(() => { progress = undefined; sample(true); }, 220);
      } else {
        clearTimeout(progress);
        progress = undefined;
      }
      if (gesture === 'end' || gesture === 'pan' || limited) {
        clearTimeout(pending);
        pending = undefined;
        if (gesture === 'end') sample();
        else pending = setTimeout(() => {
          clearTimeout(progress);
          progress = pending = undefined;
          sample();
        }, 120);
        return;
      }
      if (pending) return;
      pending = setTimeout(() => { pending = undefined; sample(); }, 60);
    };
    const visibility = () => sample();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      observe.current = null;
      clearTimeout(settle);
      clearTimeout(pending);
      clearTimeout(progress);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [automatic, animate, inspecting, detail, stable, regional, shared, frame, magnification, observe, live, x, y, revision, motion, limited, quality, full, meshes, accents, all]);

  const finish = (tile: Layer, state: 'ready' | 'failed', terrain = false) => {
    const commit = terrain ? setGround : setLayers;
    commit(current => {
      if (!current.includes(tile)) return current;
      return reconcileLayers(current.map(t => t === tile ? { ...t, state } : t),
        terrain ? groundPlan.current : plan.current, terrain ? 2 : slots.current);
    });
  };

  const renderTile = (tile: Layer) => {
    const { id, level, state } = tile;
    const model = TERRA_LANDMARKS[id];
    const neighbor = !automatic && detail !== id;
    if (!model || (model.localOnly && (automatic ? !regional : neighbor))) return null;
    const { size } = model;
    const full = level === 'full';
    const promotes = full && layers.some(t => t.id === id && t.level === 'medium' && t.state === 'ready');
    const src = art(`sites/${full ? '' : 'medium/'}${id}.webp`);
    return <ContentImg crossOrigin="anonymous" key={src} src={src} ref={tile === selection ? story.tile : undefined}
      width={size} height={size} alt="" aria-hidden="true" draggable={false}
      data-neighbor={neighbor ? id : undefined} data-detail={neighbor ? undefined : id}
      data-replaced={animate && requiresMapBacking(running[id]) || undefined}
      data-level={level} data-state={state} data-shown=""
      style={{ position: 'absolute', left: 0, top: 0, transform: tileTransform(model),
        visibility: model.localOnly && (building || scanning.includes(id)) ? 'hidden' : undefined,
        zIndex: id === subject ? 6 : model.localOnly ? 3 : full ? 2 : 1, opacity: state === 'ready' ? 1 : 0 }}
      onError={() => finish(tile, 'failed')}
      onLoad={async e => {
        const image = e.currentTarget;
        try {
          await image.decode();
          if (!image.isConnected) return;
          if (promotes && slots.current > 2 && !reducedMotion()) {
            await image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, fill: 'forwards' }).finished;
          }
          if (image.isConnected) finish(tile, 'ready');
        } catch { finish(tile, 'failed'); }
      }} />;
  };

  return <>
    <div className={styles.relief} data-terra-relief="">
      {(swapping ? [displayed, current] : [current]).map(source => <picture key={source.large + source.small}
        data-art-revision={source === current && revision || undefined}>
        <source media="(max-width: 700px)" srcSet={url(source.small)} />
        <ContentImg crossOrigin="anonymous" data-shown="" ref={source === current ? atlas : undefined} src={source.large} onError={source === current ? failBase : undefined}
          onLoad={source === current ? event => void showBase(event.currentTarget) : undefined}
          alt="" aria-hidden="true" draggable={false} width={TERRA_WIDTH} height={1600}
          style={{ display: 'block', position: 'absolute', top: -400, left: 0, maxWidth: 'none' }} />
      </picture>)}
      {stable && ground.map(tile => {
        const { id, state } = tile;
        const { x, y } = GROUND.find(cell => cell.id === id)!;
        const src = art(`terrain/${id}.webp`);
        return <ContentImg crossOrigin="anonymous" key={src} src={src} data-terrain={id} data-state={state} data-shown=""
          width={GROUND_SPAN} height={GROUND_SPAN} alt="" aria-hidden="true" draggable={false}
          style={{ position: 'absolute', left: x - GROUND_SPAN / 2, top: y - GROUND_SPAN / 2,
            opacity: state === 'ready' ? 1 : 0 }}
          onError={() => finish(tile, 'failed', true)}
          onLoad={event => {
            const image = event.currentTarget;
            void image.decode().then(() => { if (image.isConnected) finish(tile, 'ready', true); },
              () => finish(tile, 'failed', true));
          }} />;
      })}
      {stable && !automatic && !inspecting && layers.filter(t => t.id !== detail).map(renderTile)}
    </div>
    {useGrid && <ContentImg crossOrigin="anonymous" ref={gridImage} key={source} src={source} alreadyPinned eager data-local-grid={automatic ? '' : undefined} data-state={sheet}
      alt="" aria-hidden="true" draggable={false} width={1} height={1} style={{ position: 'absolute', opacity: 0 }}
      onError={() => setSheet('failed')}
      onLoad={async event => {
        const image = event.currentTarget;
        try {
          await image.decode();
          if (image.isConnected) setSheet(image.naturalWidth === grid.columns * grid.tilePixels &&
            image.naturalHeight === grid.rows * grid.tilePixels ? 'ready' : 'failed');
        } catch { if (image.isConnected) setSheet('failed'); }
      }} />}
    {/* One decoded sprite covers the entire moving map. The browser clips
        it to the viewport every frame. Only hit targets and sharper tiles
        depend on sampled visibility, even after a fling across empty land. */}
    {building && gridReady && phase === 'scanning' && <TerraConstruction opening={regional} sheet={gridImage} finish={finishBuild} />}
    {gridReady && (!building || departing) && (automatic ? grid.keys : carry ? [carry] : []).map(id => {
      const index = cells.get(id);
      const model = TERRA_LANDMARKS[id];
      if (index === undefined || !model?.localOnly || scanning.includes(id)) return null;
      if (!departing && ((animate && requiresMapBacking(running[id])) || layers.some(t => t.id === id && t.state === 'ready'))) return null;
      const { tileSpan: size, columns, rows } = grid;
      return <span key={id} data-preview={automatic ? id : undefined} data-carry={carry} aria-hidden="true" style={{
        position: 'absolute', zIndex: id === subject ? 6 : 3, width: size, height: size, left: 0, top: 0, transform: tileTransform(model),
        overflow: 'hidden',
      }}>
        {/* Reuse the anonymous image request that canvas samples. CSS backgrounds
            issue a second, non-CORS request for the entire sheet. */}
        <ContentImg crossOrigin="anonymous" src={source} alreadyPinned eager alt="" draggable={false}
          style={{ position: 'absolute', maxWidth: 'none', width: columns * size, height: rows * size,
            left: -(index % columns) * size, top: -Math.floor(index / columns) * size }} />
      </span>;
    })}
    {stable && layers.filter(t => automatic || t.id === detail).map(renderTile)}
    {story.scans.map(scan => <TerraStoryConstruction key={scan.id} scan={scan} finish={story.finish} listen={story.listen} />)}
    {animate && all && <TerraMotionAtlas moving={cameraMoving} panning={panning} sites={sharedSites} subject={subject} onRunning={onRunning} />}
    {animate && !all && (!automatic || regional) && moving.slice(0, meshes).map(({ id, pixels }) =>
      !scanning.includes(id) && (!building || !TERRA_LANDMARKS[id].localOnly) && (automatic ? inView.includes(id) : id === detail) && layers.some(t => t.id === id && t.state === 'ready') &&
      <TerraMotion moving={cameraMoving} selected={id === subject} key={id} id={id} pixels={pixels} onRunning={onRunning} />)}
    {stable && motion && effects.map(key => {
      const [id, index] = key.split(':');
      const model = TERRA_LANDMARKS[id];
      const effect = LANDMARK_ACCENTS[id]?.[Number(index)];
      if (!effect || scanning.includes(id) || (building && model.localOnly) || ((model.localOnly || !automatic || closeEffect(effect.kind)) &&
        !layers.some(tile => tile.id === id && tile.state === 'ready'))) return null;
      const { kind, x, y, angle, width, height, color, cascade, secondPuff } = effect;
      // Retire a fallback only after that same effect has drawn in 3D.
      // Atmospheric accents without a mesh equivalent stay on the map.
      const active = animate && running[id];
      if (active && ((kind === 'steam' && /steam|smoke/.test(active)) ||
        ((kind === 'water' || kind === 'wake') && /waterfall|ripples/.test(active)) ||
        (kind === 'glow' && active.includes(effect.cue ?? kind)))) return null;
      const beacon = kind === 'beacon';
      // Offset nearby stacks and release the second puff half a cycle later.
      const phase = kind === 'steam' ? (x * .2 + y * .01) % 3.3 + (secondPuff ? 1.65 : 0) : (x + y * 2) % 4;
      // Keep fractional coordinates in the transform. Rounding left/top
      // to whole map pixels can displace an entire stream at high zoom.
      return <span key={key} aria-hidden="true" className={styles.effect} data-effect-site={id} data-subject={id === subject || undefined} data-cascade={cascade} style={{
        left: 0, top: 0, width: width * 12, height: height * 12, color,
        opacity: !automatic && id !== detail ? .48 : undefined,
        transformOrigin: beacon ? 'left center' : undefined,
        transform: `translate(${x}px, ${y}px) translate(${beacon ? 0 : -50}%, -50%) rotate(${angle}deg) scale(${1 / 12})`,
        '--phase': -Math.abs(phase) + 's',
      } as CSSProperties}>{beacon && <b />}<i data-terra-effect={kind} data-terra-cue={automatic && !regional ? undefined : effect.cue} /></span>;
    })}
  </>;
});
