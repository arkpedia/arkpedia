import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { getFactionIconPath } from '@/lib/operators/classBranchIcons';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { LANDMARK_FILL, terraYaw, scenePlace, COMPACT_PINS, countryLabel, nearestLandmark, YAN_SCROLL, TERRA_ANCHORS, TERRA_LANDMARKS, TERRA_HEIGHT, TERRA_WIDTH, TERRA_PLACES, TERRA_STORY_SITES, TERRA_LABELS } from '@/lib/story/terraAtlas';
import type { TerraBudget } from '@/lib/story/terraSettings';
import { modelLens } from '@/lib/story/terraOrbit';
import { previewCamera } from '@/lib/story/terraLocal';
import { linkedStory } from '@/lib/story/terraNavigation';
import { ROUTE_ARROW, connector, crosses, focusLandmark, storyDetailScale, storyline, type Point } from '@/lib/story/terraLayout';
import type { buildTerraGraph, TerraArc, TerraNode } from '@/lib/story/terraGraph';
import type { StoryLibraryEntry } from '@/lib/story/storyLibrary';
import { TerraLayerBadge, TerraLayerPins } from './TerraLayerPins';
import type { TerraLayerState } from './useTerraLayers';
import { TerraReticle } from './TerraReticle';
import { TerraIntro } from './TerraIntro';
import { TerraLocal } from './TerraLocal';
import { TerraAtlas, type TerraArt } from './TerraAtlas';
import { useStoryWords } from './useStoryWords';
import { useTerraCamera, useTerraFrame, useTerraStops } from './useTerraCamera';
import type { ChapterOpener } from './StoryMapView';
import styles from './TerraMap.module.css';

const TerraEnvironment = dynamic(() => import('./TerraEnvironment').then(module => module.TerraEnvironment), { ssr: false });
const TerraModel = dynamic(() => import('./TerraModel').then(module => module.TerraModel), { ssr: false });

interface Props {
  recenter: number; marks: TerraLayerState['marks'];
  motion: boolean; budget: TerraBudget;
  intro: boolean; replay: number; onIntroChange: (active: boolean) => void;
  selectExtra: (id: string) => void; extras: StoryLibraryEntry[];
  standalone: boolean;
  graph: ReturnType<typeof buildTerraGraph>; active: TerraNode; arc: TerraArc; focused: boolean;
  title: (n: TerraNode) => string; arcLabel: (a: TerraArc) => string; choose: (node?: TerraNode) => void;
  homeAction: React.RefObject<(() => void) | null>; preview?: string; chapters: ChapterOpener; enter: (owner: TerraArc, start: TerraNode) => void;
}

// Chernobog is an Ursus city. Kazdel's emblem is published as a nation mark.
const emblems: Record<string, string> = {
  chernobog: 'Ursus', sami: 'Sami', ursus: 'Ursus', lungmen: 'Lungmen', 'lungmen-outskirts': 'Lungmen', sui: 'Yan', higashi: 'Higashi',
  kazimierz: 'Kazimierz', kjerag: 'Kjerag', columbia: 'Columbia', 'rhine-lab': 'Rhine Lab',
  bolivar: 'Bolívar', leithania: 'Leithanien', victoria: 'Victoria', siracusa: 'Siracusa',
  laterano: 'Laterano', 'rim-billiton': 'Rim Billiton', siesta: 'Siesta', minos: 'Minos',
  sargon: 'Sargon', iberia: 'Iberia', aegir: 'Ægir', tara: 'Tara', 'rhodes-island': 'Rhodes Island',
};
const transform = (p: Point, scale: number) => `translate(${-p.x * scale}px, ${-p.y * scale}px) scale(${scale})`;
const routeColor = (kind: string) => kind === 'optional' ? 'var(--context-ink)' : kind === 'bright' ? 'var(--signal)' : 'var(--scrim-ink-bright)';

export function TerraScene({ recenter, marks, graph, selectExtra, extras, standalone, active, arc, focused, title, arcLabel, choose, chapters, enter, preview, homeAction, motion, budget, intro, replay, onIntroChange }: Props) {
  const router = useRouter();
  const { t } = useStoryWords();
  const names = useOfficialRecordNames();
  const { arcs, nodes, edges } = graph;
  const place = scenePlace(active.link?.story ?? '', arc.id);
  const home = TERRA_ANCHORS[place] ?? TERRA_ANCHORS[arc.id];
  const [area, setArea] = useState(0);
  const [art, setArt] = useState<TerraArt>({ atlas: 'loading', ready: [] });
  // A region frames the reading group. Only the story that owns a miniature
  // can open its references, even when the regional artwork is a fallback.
  const sceneSite = TERRA_STORY_SITES[active.link?.story ?? ''];
  const requested = focused ? TERRA_LANDMARKS[sceneSite] : undefined;
  const missing = requested?.localOnly && (art.failed === sceneSite || art.atlas === 'fallback');
  const siteId = missing ? (sceneSite === YAN_SCROLL ? 'sui' : '') : sceneSite;
  const model = focused && art.atlas !== 'failed' ? TERRA_LANDMARKS[siteId] : undefined;
  // A reversal reuses the decoded hologram immediately. Its replacement
  // tile may still be loading, but the first reversed frame is visible.
  const shown = model?.localOnly ? art.ready.includes(siteId) || art.lift?.id === siteId
    : art.atlas === 'ready' || art.atlas === 'fallback';
  const [inspection, setInspection] = useState('');
  const inspectable = model && model.story === active.link?.story;
  const inspecting = !!inspectable && active.id === inspection;
  const shaded = focused && !inspecting && !intro;
  // Keep the opening and subject together until the shade has faded
  // out. Dropping either first darkens the selection on dismissal.
  const [lastSubject, setLastSubject] = useState<string>();
  useClientLayoutEffect(() => {
    if (shaded || !motion) setLastSubject(shaded ? model?.key : undefined);
  }, [shaded, model, motion]);
  const subject = shaded ? model?.key : motion ? lastSubject : undefined;
  // The relief image starts 400 atlas units above the map origin.
  const spot = subject ? TERRA_LANDMARKS[subject].focus : undefined;
  const { frame, surface } = useTerraFrame(focused, inspecting);
  const observeStop = useTerraStops(frame);
  const compact = frame.width < 560;
  // Use the space below both bars. At 320×568 keep Iberia above the
  // bottom controls. In short landscape keep Minos clear of the picker.
  const overview = useMemo(() => compact ? { x: Math.max(687, TERRA_ANCHORS.lungmen.x - (frame.width / 2 - 58) / 0.9), y: frame.height < 460 ? 364 : 426 }
    : { x: 598, y: frame.height < 460 ? 352 : 418 }, [compact, frame]);
  const detailScale = storyDetailScale(frame);
  const scale = compact ? 0.9 : Math.max(0.9, Math.min(frame.width / 1060, (frame.height - 32) / 614));
  const panel = useMediaQuery('(min-width: 886px) and (min-height: 560px)');
  useClientLayoutEffect(() => { if (!inspecting && inspection) setInspection(''); }, [inspecting, inspection]);
  const [orbit, setOrbit] = useState('');
  const interactive = !!orbit && model?.key === orbit && inspecting && shown;
  const { layout, site } = useMemo(() => {
    const layout = storyline(arc, active, compact, nodes, standalone ? [] : edges, frame);
    const site = model && (inspecting
      ? modelLens(frame, panel, true)
      : focusLandmark(frame, layout, detailScale, compact, place));
    return { layout, site };
  }, [arc, active, compact, nodes, edges, standalone, frame, model, inspecting, panel, detailScale, place]);
  const magnification = site && model ? site.radius * LANDMARK_FILL / model.focus.radius
    : focused && home ? Math.max(1.85, scale * 2) : scale;
  const center = useMemo(() => site && model ? { x: model.focus.x - site.x / magnification, y: model.focus.y - site.y / magnification }
    : focused && home ? home : overview, [site, model, magnification, focused, home, overview]);
  const x = layout.points.map(p => (p.x - layout.center.x) * detailScale);
  const y = layout.points.map(p => (p.y - layout.center.y) * detailScale);
  const bounds = inspecting && site ? {
    left: site.x - site.radius, right: site.x + site.radius, top: site.y - site.radius, bottom: site.y + site.radius,
  } : focused ? {
    left: Math.min(...x) - layout.width * detailScale / 2, right: Math.max(...x) + layout.width * detailScale / 2,
    top: Math.min(...y) - layout.height * detailScale / 2, bottom: Math.max(...y) + layout.height * detailScale / 2,
  } : { left: (52 - center.x) * magnification, right: (1078 - center.x) * magnification,
    top: (64 - center.y) * magnification, bottom: (750 - center.y) * magnification };
  const panBounds = inspecting && site ? {
    left: Math.min(0, site.x), right: Math.max(0, site.x), top: Math.min(0, site.y), bottom: Math.max(0, site.y),
  } : site ? {
    left: Math.min(bounds.left, site.x - site.radius), right: Math.max(bounds.right, site.x + site.radius),
    top: Math.min(bounds.top, site.y - site.radius), bottom: Math.max(bounds.bottom, site.y + site.radius),
  } : focused ? bounds : {
    left: -center.x * magnification, right: (TERRA_WIDTH - center.x) * magnification,
    top: (-400 - center.y) * magnification, bottom: (1200 - center.y) * magnification,
  };
  const world = !focused;
  const maxZoom = world ? 7.5 : Math.min(2.8, Math.max(1.25, 12 / magnification));
  const { plane, holdAtlas, moving, panning, zoom, reset, home: resetWorld, apply, events, observe, live, updateStories } = useTerraCamera(inspecting ? 'inspect' : focused ? active.id : '',
    surface, frame, center, magnification, bounds, panBounds, maxZoom, interactive);
  useImperativeHandle(homeAction, () => resetWorld, [resetWorld]);
  useClientLayoutEffect(() => {
    if (!preview || !world) return;
    const destination = previewCamera(preview, frame, scale);
    if (!destination) return;
    const at = {
      x: (destination.x - overview.x) * scale,
      y: (destination.y - overview.y) * scale,
    };
    apply({ x: -at.x * destination.zoom, y: -at.y * destination.zoom, scale: destination.zoom }, true);
  }, [world, preview, recenter, scale, overview.x, overview.y, frame, apply]);
  const inspectButton = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<HTMLButtonElement | null>(null);
  const bindLens = useCallback((el: HTMLButtonElement | null) => {
    inspectButton.current = el;
    setTarget(el);
  }, []);
  useClientLayoutEffect(() => {
    if (target?.closest('[data-site]')) return observeStop(target);
  }, [target, observeStop]);
  const toggleInspection = () => {
    setInspection(inspecting ? '' : active.id);
    requestAnimationFrame(() => inspectButton.current?.focus({ preventScroll: true }));
  };
  const previouslyFocused = useRef(false);
  const returnTo = useRef('');
  const enterRegion = (id: string, owner: TerraArc, start: TerraNode) => {
    if (world) returnTo.current = `[data-pin="${id}"]`;
    enter(owner, start);
  };
  const leave = () => {
    if (inspecting) toggleInspection();
    else if (focused) choose();
    else {
      resetWorld();
      if (preview) choose();
    }
  };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || intro) return;
      const { scale, x, y } = live.current;
      if (world && !preview && scale === 1 && !x && !y) return;
      if (event.target !== document.body && event.target !== surface.current?.closest('#page-content')
          && !(event.target instanceof Element && event.target.closest('[data-inspecting], [data-selected-story], [data-terra-back]'))) return;
      if (document.querySelector('dialog[open], [aria-modal="true"], [aria-expanded="true"][aria-haspopup]')) return;
      event.preventDefault();
      leave();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  });
  const openStory = (node: TerraNode) => {
    const comic = chapters.manga.get(node.id);
    if (comic) void router.push(comic.url);
    else if (node.link?.story && chapters.has(node.link.story)) chapters.open(node.link.story);
    else if (node.link?.url) window.open(node.link.url, '_blank', 'noopener,noreferrer');
  };
  const follow = (event: React.KeyboardEvent, node: TerraNode) => {
    if (event.key === 'Enter' && node !== active && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      choose(node);
      openStory(node);
      return;
    }
    if (!event.key.startsWith('Arrow') || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const target = linkedStory(node, event.key, compact, layout.points, edges);
    if (target) choose(target);
  };
  useClientLayoutEffect(() => {
    const returning = !focused && previouslyFocused.current;
    previouslyFocused.current = focused;
    if ((!focused && !returning) || document.querySelector('dialog[open], [aria-modal="true"]')) return;
    const root = surface.current!;
    const destination = focused ? root.querySelector<HTMLElement>('[data-node][aria-current]')
      : returnTo.current && root.querySelector<HTMLElement>(returnTo.current);
    (destination || root).focus({ preventScroll: true });
    if (returning && destination) returnTo.current = '';
  }, [active.id, focused, surface]);
  useClientLayoutEffect(() => {
    // A regional tile can finish decoding after the return flight. Restore
    // the original button only while focus is still parked on the map.
    if (focused || !returnTo.current) return;
    const root = surface.current!;
    if (document.activeElement !== root) { returnTo.current = ''; return; }
    const button = root.querySelector<HTMLElement>(returnTo.current);
    if (button) {
      button.focus({ preventScroll: true });
      returnTo.current = '';
    }
  }, [art.ready, focused, surface]);

  const byNode = new Map(layout.points.map(p => [p.node.id, p]));
  const routes = focused && !standalone ? edges.flatMap(edge => {
    const a = byNode.get(edge.from), b = byNode.get(edge.to);
    const path = a && b && connector(a, b, layout, edge.directed);
    return path ? [{ path, ...edge, bright: active.id === edge.from || active.id === edge.to }] : [];
  }) : [];

  const ensureVisible = (event: React.FocusEvent) => {
    // The just-selected story and the returning pin are already framed.
    // Measuring either mid-flight would pan based on its previous position.
    if (event.target === surface.current || (returnTo.current && !focused) || event.target.matches('[data-node][aria-current]')) return;
    if (!event.target.matches(':focus-visible') || event.target.hasAttribute('data-inspect')) return;
    const box = event.target.getBoundingClientRect(), view = surface.current!.getBoundingClientRect();
    const controls = surface.current!.closest('[data-terra]')!.querySelectorAll(`.${styles.zoom}, .${styles.ribbon}`);
    const obscured = Array.from(controls).some(control => {
      const rect = control.getBoundingClientRect();
      return box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
    });
    if (obscured || box.left < view.left || box.right > view.right || box.top < view.top || box.bottom > view.bottom) {
      zoom(1, { x: (box.left + box.right - view.left - view.right) / 2, y: (box.top + box.bottom - view.top - view.bottom) / 2 }, { x: 0, y: 0 });
    }
  };

  // Keep authored order in the picker. Geographic pins open a local
  // chapter even when a reading group begins elsewhere.
  const pins = arcs.map(a => ({
    id: a.id, arc: a,
    start: a.nodes.find(n => (TERRA_PLACES[n.link?.story ?? ''] ?? a.id) === a.id) ?? a.nodes[0],
  }));
  const lungmen = nodes.find(n => TERRA_PLACES[n.link?.story ?? ''] === 'lungmen');
  if (lungmen) pins.push({ id: 'lungmen', arc: arcs.find(a => a.id === lungmen.arcId)!, start: lungmen });
  const region = (id: string, owner: TerraArc) => {
    const name = id === 'rhine-lab' ? undefined : TERRA_LABELS[id];
    const emblem = id === 'kazdel' ? '/nation-marks/kazdel.webp' : getFactionIconPath(emblems[id]);
    return <>
      {emblem && <ContentImg src={emblem} draggable={false} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
      <span>{name ? names.faction(name) ?? name : arcLabel(owner)}</span>
    </>;
  };
  const selectBuilding = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('button, a, [data-region]')) return;
    if (focused) {
      if (!inspecting) {
        // The original pin may now be far offscreen. Keep keyboard
        // focus on the map, with Back and Escape as explicit returns.
        returnTo.current = '';
        holdAtlas();
      }
      leave();
      return;
    }
    const atlas = event.currentTarget.querySelector('picture img')?.getBoundingClientRect();
    if (!atlas?.width || art.atlas !== 'ready') return;
    const x = (event.clientX - atlas.left) * TERRA_WIDTH / atlas.width;
    const y = (event.clientY - atlas.top) * TERRA_WIDTH / atlas.width - 400;
    const id = nearestLandmark(x, y);
    const source = id && TERRA_LANDMARKS[id].story;
    const exact = source && TERRA_STORY_SITES[source] === id ? source : undefined;
    const pin = pins.find(item => item.id === id);
    if (exact) {
      const story = nodes.find(n => n.link?.story === exact);
      if (story) choose(story);
      else if (extras.some(entry => entry.id === exact)) selectExtra(exact);
    } else if (pin) enterRegion(pin.id, pin.arc, pin.start);
  };
  const inspectProps = {
    ref: bindLens, 'aria-label': t('terra.inspect'), 'aria-pressed': inspecting, 'data-inspect': '',
    title: t(inspecting ? 'terra.restore' : 'terra.inspect'), onClick: toggleInspection,
    // Escape restores the lens for keyboard users. The next arrow follows
    // the selected story again, while the map surface keeps its pan keys.
    onKeyDown: (event: React.KeyboardEvent) => { if (!inspecting) follow(event, active); },
  };
  const lens = <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="10" cy="10" r="7.3" /><path d="M15 15l7 7M6 10h8" />{!inspecting && <path d="M10 6v8" />}
  </svg>;
  return <div className={styles.scene} data-inspecting={inspecting} data-model-lens={inspecting} data-regional={!!area && world} onKeyDown={event => {
    if (world && preview && event.defaultPrevented && (event.key === 'Home' || event.key === '0')) choose();
  }}>
    {<TerraIntro autoPlay={budget.meshes > 0} enabled={motion && world && !preview} ready={art.atlas === 'ready'} replay={replay}
      viewBox={{ width: frame.width, height: frame.height + frame.top, x: center.x - live.current.x / (magnification * live.current.scale),
        y: center.y - (live.current.y + frame.top / 2) / (magnification * live.current.scale), k: magnification * live.current.scale }}
      onActiveChange={onIntroChange} />}
    {!interactive && <div inert={intro} className={styles.zoom} role="group" aria-label={t('map.zoom')} onKeyDown={events.onKeyDown}>
      <button className="btn-bare" type="button" aria-label={t('map.zoomIn')} title={t('map.zoomIn')} onClick={() => zoom(1.25)}>+</button>
      <button className="btn-bare" type="button" onClick={() => { reset(); if (preview) choose(); }} aria-label={t('map.fit')} title={t('map.fit')}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" /></svg>
      </button>
      <button className="btn-bare" type="button" aria-label={t('map.zoomOut')} title={t('map.zoomOut')} onClick={() => zoom(0.8)}>−</button>
    </div>}
    {inspectable && shown && !site && <button type="button" className={`btn-bare ${styles.inspectFallback}`} {...inspectProps}>{lens}</button>}
    {focused && !site && <div className={styles.region} data-region={place}>{region(place, arcs.find(a => a.id === place) ?? arc)}</div>}
    <span hidden id="terra-map-keys">{t('terra.mapKeys')}</span>
    <span hidden id="terra-route-keys">{t('terra.routeKeys')}</span>
    <div inert={intro} aria-describedby={interactive ? 'terra-model-help' : 'terra-map-keys'} ref={surface} {...events} onClick={selectBuilding}
      onClickCapture={event => {
        events.onClickCapture(event);
        const landmark = (event.target as Element).closest<HTMLElement>('[data-landmark]');
        if (!event.defaultPrevented && landmark) returnTo.current = '#' + landmark.id;
      }} className={styles.surface} tabIndex={interactive ? -1 : 0} role="region" aria-label={t('page.mapHeading')} onFocus={ensureVisible}>
      <div ref={plane} className={styles.layers}>
        <div className={styles.world} data-terra-motion="atlas" data-focused={focused}
          style={{ width: TERRA_WIDTH, height: TERRA_HEIGHT, opacity: interactive ? .56 : undefined }}>
          <TerraAtlas subject={subject} moving={moving} panning={panning} inspecting={inspecting} motion={motion && !interactive && !intro} budget={budget} setArt={setArt} detail={requested?.key} automatic={world} regional={!!area} observe={observe} live={live} frame={frame}
            center={center} magnification={magnification} />
          {(!world || !!area) && art.atlas === 'ready' && <TerraEnvironment moving={moving} motion={motion && !intro && !inspecting} budget={budget}
            ready={art.ready} scanning={art.scanning} world={world} regional={!!area} subject={subject} />}
          <div aria-hidden="true" className={styles.shade} data-terra-shade={shaded} data-fade={motion}
            onTransitionEnd={() => { if (!shaded) setLastSubject(undefined); }}
            data-spotlight={subject} style={spot ? {
              '--spot-x': spot.x + 'px', '--spot-y': 400 + spot.y + 'px', '--spot-radius': spot.radius + 'px',
            } as CSSProperties : undefined} />
          {/* The targets ride on the same projection as their artwork, even mid-flight. */}
          {world && !!area && <TerraLayerPins marks={marks.sites} ready={art.ready} scale={scale} />}
          {world && <TerraLocal observeStop={observeStop} marks={marks} area={area} setArea={setArea} ready={art.ready}
            extras={extras} open={selectExtra}
            surface={surface} scale={scale} live={live} update={updateStories}
            nodes={nodes} title={title}
            select={choose} />}
        </div>
        {/* The map glides behind the inspector. Its interactive plane and
            reticle must use their final transform on the first paint. */}
        <div className={styles.crop} data-instant={inspecting ? '' : undefined}><div key={world ? 'world' : 'story'} className={styles.plane} data-terra-motion="" data-terra-plane="">
          {site && shown && <div className={styles.site} data-terra-motion="" data-horizontal={site.horizontal} data-site={siteId}
            data-small={site.radius < 68}
            style={{ '--site-inverse': 100 / site.radius,
              transform: `translate(${site.x}px, ${site.y}px) translate(-50%, -50%) scale(${site.radius / 100})` } as CSSProperties}>
            {inspectable && <button type="button" className={`btn-bare ${styles.inspect}`} {...inspectProps}>
              <span data-terra-motion="">{lens}</span>
            </button>}
            {inspectable && <TerraReticle key={model.key} lift={art.lift} motion={motion} model={model} inspecting={inspecting} />}
            <div className={styles.region} data-terra-motion="" data-region={place}>{region(place, arcs.find(a => a.id === place) ?? arc)}</div>
          </div>}
          {!focused && !area && [
            { ...terraYaw(529, 30), name: 'Infy Icefield' }, { ...terraYaw(305, 727), name: 'Foehn Hotlands' },
            { ...TERRA_ANCHORS.tara, name: 'Tara' },
          ].map(({ x, y, name }) => <span className={styles.terrainName} key={name} data-terra-fade=""
            style={{ left: (x - center.x) * magnification, top: (y - center.y) * magnification }}>{names.faction(name) ?? name}</span>)}
          {!inspecting && pins.map(({ id, arc: owner, start }) => {
            const pin = TERRA_ANCHORS[id];
            if (!pin) return null;
            const left = (pin.x - center.x) * magnification, top = (pin.y - center.y) * magnification;
            const label = countryLabel(id, world && !!area);
            // Use translate independently of the camera transform so the
            // motion rule cannot glide a label through a miniature.
            const translate = pin === label ? undefined : `${(label.x - pin.x) * scale}px ${(label.y - pin.y) * scale}px`;
            // Suppress labels that would collide with the expanded story graph.
            // Neighbouring countries remain interactive in the surrounding terrain.
            if (site && Math.abs(top - site.y) < site.radius + 60 &&
              left > site.x - site.radius - 90 && left < site.x + site.radius + 290) return null;
            if (focused && (id === place || id === arc.id || x.some((px, i) =>
              Math.abs(px - left) < layout.width * detailScale / 2 + 96 && Math.abs(y[i] - top) < layout.height * detailScale / 2 + 42))) return null;
            if (focused && layout.segments.some(([a, b]) => crosses(a, b,
              { x: layout.center.x + left / detailScale, y: layout.center.y + top / detailScale },
              90 / detailScale, 28 / detailScale))) return null;
            const description = world && !area ? marks.describe(marks.countries.get(id), true) : undefined;
            return <button type="button" key={id} tabIndex={-1} ref={world ? observeStop : undefined} className={`btn-bare ${styles.pin}`} data-terra-motion="" data-terra-fade="" data-pin={id} data-compact={COMPACT_PINS.has(id)}
              aria-describedby={description ? 'layer-pin-' + id : undefined}
              title={world ? undefined : id === 'lungmen' ? title(start) : owner.name} onClick={() => enterRegion(id, owner, start)}
              style={{ translate, transform: `translate(${left}px, ${top}px) translate(-50%, -50%) scale(var(--pin-scale, var(--label-scale, 1)))` }}>{region(id, owner)}
              {description && <i hidden id={'layer-pin-' + id}>{description}</i>}
              {world && !area && <TerraLayerBadge mark={marks.countries.get(id)} />}
            </button>;
          })}
          <div key={focused ? arc.id : ''} inert={inspecting} data-terra-fade="" data-terra-motion="" className={styles.overlay} style={{ transform: focused ? transform(layout.center, detailScale) : transform(overview, scale) }}>
            {focused && !standalone && <svg className={styles.routes} data-focus="true" aria-hidden="true" width="1" height="1">
              <defs>
                {['normal', 'bright', 'optional'].map(id => <marker key={id} id={`route-${id}`} markerUnits="userSpaceOnUse" markerWidth="20" markerHeight="20"
                  viewBox="0 0 20 20" refX={ROUTE_ARROW.notch} refY="10" orient="auto">
                  <path d={`M2 2L${ROUTE_ARROW.tip} 10L2 18L${ROUTE_ARROW.notch} 10Z`} fill={routeColor(id)} stroke="var(--scrim-ground)" strokeWidth="1.5" strokeLinejoin="round" />
                </marker>)}
              </defs>
              {routes.map(({ path, dashed, bright, directed }) => {
                const kind = dashed ? 'optional' : bright ? 'bright' : 'normal';
                const weight = bright ? 4.5 : 3.2;
                const dash = dashed ? '8 6' : undefined;
                return <g key={path} data-connected={bright} fill="none">
                  <path d={path} stroke="var(--scrim-ground)" opacity="0.9" strokeWidth={weight + 3} strokeDasharray={dash} />
                  <path data-route="" d={path} strokeWidth={weight} strokeDasharray={dash} stroke={routeColor(kind)}
                    markerEnd={directed ? `url(#route-${kind})` : undefined} />
                  {bright && !dashed && <path key={active.id} data-terra-trace="" d={path}
                    stroke="var(--scrim-ink-bright)" strokeWidth={weight} opacity="0" />}
                </g>;
              })}
            </svg>}
            {focused && layout.points.map(({ x, y, node }) => {
              const exit = node.arcId !== arc.id;
              const comic = chapters.manga.get(node.id);
              const mark = marks.stories.get(comic?.comic.id ?? node.link?.story ?? node.id);
              const description = marks.describe(mark);
              const read = comic ? comic.status.kind === 'read' : chapters.isRead?.(node.link?.story);
              return <button type="button" key={node.id} tabIndex={-1} ref={observeStop} className={`btn-bare ${styles.node}`} data-node={node.id} data-story-id={node.link?.story ?? comic?.comic.id} onKeyDown={event => follow(event, node)}
                aria-describedby={description ? 'layer-node-' + node.id : node === active && !standalone ? 'terra-route-keys' : undefined} data-read={read} data-exit={exit} title={title(node)} aria-current={node === active || undefined}
                style={{ left: x, top: y, width: layout.width, height: layout.height }}
                onClick={() => {
                  if (node === active) openStory(node);
                  else choose(node);
                }}>
                {node.image && <ContentImg src={`/${node.image}`} alt="" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />}
                {exit && <small>{arcLabel(arcs.find(item => item.id === node.arcId)!)}</small>}
                <span>{read && !mark?.progress && '✓ '}{title(node)}</span>
                {description && <i hidden id={'layer-node-' + node.id}>{description}</i>}
                <TerraLayerBadge mark={mark} />
              </button>;
            })}
          </div>
        </div></div>
      </div>
    </div>
    {inspecting && model && shown && site && target &&
      <TerraModel key={'model-' + model.key} id={model.key} lens={target} beside={site.horizontal} diameter={site.radius * 2}
        motion={motion && budget.meshes > 0} surface={surface} onReady={setOrbit} />}
  </div>;
}
