import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { preload } from 'react-dom';
import { ContentImg, type ContentImgProps } from '@/components/content/ContentImage';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { camera, cameraCover, clamp, colorFilter, dimPortrait, paddedPortrait, panoramaGrid, storyPictures } from '@/lib/story/storyPicture';
import type { PortraitTrack, BackdropTrack } from '@/lib/story/storyStage';
import { cachedPortraitScale, measurePortrait, portraitCors } from '@/lib/story/portraitFraming';
import { actorOrigin, actorPosition, portraitFrames } from '@/lib/story/storyActorFrames';
import { castJumpFrames, shakeFrames, shakeSpan } from '@/lib/story/storyMotionFrames';
import { loadParticleData } from '@/lib/story/storyParticles';
import { viewEndDelay, viewKeyframes } from '@/lib/story/storyViewTimeline';
import { StoryBlockers, StoryCurtains, StoryEffects } from './StoryReaderEffects';
import StoryReaderPanels, { Panorama } from './StoryReaderPanels';
import { sceneImage, type StoryLine, type StoryEpisode, type StoryStats,
  type StoryFrame, type StorySlot } from '@/lib/story/nativeStory';
import styles from './StoryReader.module.css';

// These square portraits are drawn closer to the camera. Match their face
// size to the regular cast, keeping the correction on the decoded image
// during a swap, independent of the slot, chapter or speaker.
function closePortrait(src?: string) {
  return src?.endsWith('/char_101_sora_summer.png') || src?.endsWith('/char_196_sunbr_summer.png') || undefined;
}

function actorCors(src:string) {
  return !paddedPortrait(src) && !closePortrait(src) ? portraitCors(src) : undefined;
}

function dimFilter(focus?: { grayscale?:boolean; blur?:boolean }) {
  return focus ? 'brightness(.6) grayscale(' + Number(!!focus.grayscale) + ') blur(' + (focus.blur ? 2 : 0) + 'px)'
    : 'brightness(.6)';
}

type Mask = [number, number];
type Loaded = { src: string; mount: number; mask?: Mask; compact?: number; scale?: number };
// Props and small creatures use half- or quarter-size NPC canvases. Inspect
// the decoded image so expressions and mirror files follow the same rule.
// Full-size NPCs can be larger than 1024. Keep those on the standard stage.
function compactCanvas(img: HTMLImageElement) {
  const { naturalWidth, naturalHeight } = img;
  // Miss Christine's eight expressions use a full operator canvas for
  // the cat that sits on Lucian's knees.
  if (img.src.includes('/avg_4198_christ_1/')) return 512;
  if (naturalHeight === naturalWidth && (naturalWidth === 512 || naturalWidth === 256)
      && img.src.includes('/avg_npc_')) return naturalWidth;
}
function portraitMask(mask?:Mask) {
  if (!mask || !mask[0] && !mask[1]) return;
  const start = clamp(mask[0], 0, 1);
  const end = clamp(mask[1], start, 1);
  // Portraits are square, but object-fit can leave space below the PNG on
  // narrow screens. Measure mask stops against the painted height.
  const stop = (value: number) => 'min(' + 100 * value + '%, calc(var(--portrait-width) * ' + value + '))';
  return 'linear-gradient(transparent ' + stop(start) + ', black ' + stop(end) + ')';
}

// Keep a solid silhouette below the fading colour layer. Both use the same
// decoded PNG, so transparent hair and costume edges never fill the frame.
function PaintedImage({ src, mask, slot, enter, out, waiting, scale, padded, compact, onLoad, onAnimationEnd, onError }:
  Pick<ContentImgProps, 'onLoad' | 'onAnimationEnd' | 'onError'> & {
    src:string; mask?:Mask; slot?:StorySlot; enter?:boolean; out?:'swap'|'leave';
    waiting?:boolean; scale?:number; padded?:boolean; compact?:number;
  }) {
  const [plain, setPlain] = useState<string>();
  const crossOrigin = plain !== src ? actorCors(src) : undefined;
  const framing = {
    crossOrigin,
    'data-close-portrait':scale && scale < 1 || undefined,
    'data-padded-portrait':padded,
    'data-story-compact':compact,
    style:{ '--portrait-scale':scale, visibility:waiting ? 'hidden' : undefined, aspectRatio:waiting ? '1' : undefined } as CSSProperties,
  } as const;
  const maskImage = portraitMask(mask);
  const paint = <ContentImg key={crossOrigin ?? "paint"} {...framing} src={src} alt="" data-slot={slot} data-story-enter={enter} data-story-out={out}
    style={{ ...framing.style, maskImage }} onLoad={onLoad} onAnimationEnd={onAnimationEnd}
    onError={crossOrigin ? () => setPlain(src) : onError} />;
  if (!maskImage) return paint;
  return <>
    <ContentImg key={crossOrigin ? "mask-cors" : "mask"} {...framing} src={src} alt="" data-story-silhouette="" data-story-enter={enter} data-story-out={out}
      onError={event => { event.currentTarget.hidden = true; }} />
    {paint}
  </>;
}

/** Keep the decoded actor above the incoming one until its scale is
 * known, then fade it away. Seeks and failed downloads clear it. */
function Layer({ src, slot, dim, turn, track, focus, still, crossfade }: {
  focus?: { grayscale?:boolean; blur?:boolean }; track?:PortraitTrack; still?:StoryFrame;
  src?:string; slot?:StorySlot; dim?:boolean; turn:boolean; crossfade?:boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => new Set<string>());
  const [loaded, setLoaded] = useState<Loaded>();
  const [outgoing, setOutgoing] = useState<Loaded>();
  const [entering, setEntering] = useState(false);
  const frame = track?.frame ?? still;
  const mask = slot && frame?.mask?.[slot];
  const image = src && !failed.has(src) ? src : undefined;
  const timeline = useMemo(() => turn && track && portraitFrames(track), [track, turn]);
  const automatic = turn && crossfade && !track?.authored && !timeline;
  // Preserve the React key when the current actor becomes the outgoing
  // layer, so it retains its decoded pixels during a slow replacement.
  const mount = (loaded?.mount ?? 0) + (!automatic && loaded?.src !== image ? 1 : 0);
  const pending = !!slot && automatic && !!image && !!loaded && image !== loaded.src;
  const previous = automatic && (image && !pending ? outgoing : loaded);
  const decoded = image === loaded?.src ? loaded : undefined;
  useClientLayoutEffect(() => {
    if (!timeline || !node.current || reducedMotion()) return;
    for (const effect of node.current.getAnimations()) {
      if (!(effect instanceof CSSAnimation) || !(effect.effect instanceof KeyframeEffect)) continue;
      effect.effect.setKeyframes(timeline.frames);
      effect.currentTime = 0;
    }
  }, [timeline]);
  useClientLayoutEffect(() => {
    if (loaded && loaded.src === image && loaded.mask !== mask) setLoaded({ ...loaded, mask });
  }, [loaded, image, mask]);
  useEffect(() => {
    if (!outgoing && (image || !loaded)) return;
    const timer = setTimeout(() => {
      setOutgoing(undefined);
      if (!image) setLoaded(undefined);
    }, previous ? 270 : 0);
    return () => clearTimeout(timer);
  }, [previous, image, loaded, outgoing]);
  if (!image && !previous) return null;
  const action = track?.actions.at(-1);
  const { x, y, zoom, opacity } = track?.pose ?? {};
  const lowAngle = (y ?? 0) > .4 * 1080 && (zoom?.zoom ?? 1) > 1;
  // Authored zoom pivots are calculated against the original full canvas.
  const authoredZoom = zoom || track?.initial.zoom || track?.actions.some(cue => cue.action === 'zoom');
  const portraitSize = (src:string, loaded?:Loaded) => closePortrait(src) ? .72
    : authoredZoom ? 1 : loaded?.scale ?? cachedPortraitScale(src);
  const tile = !slot && still?.tiled && image;
  const properties = {
    opacity:track?.end != null ? 0 : opacity,
    translate:slot && (x || y) ? actorPosition(slot, x ?? 0, y ?? 0) : undefined,
    scale:zoom?.zoom,
    transformOrigin:slot && zoom && actorOrigin(slot, zoom),
    filter:dim && focus ? dimFilter(focus) : undefined,
    '--actor-delay':(track?.start ?? 0) + 's',
    '--actor-repeat':timeline && timeline.repeat ? 'infinite' : 1,
    '--actor-time':(timeline ? timeline.duration : 0) + 's',
    '--tile-image':tile ? 'url("' + image + '")' : undefined,
    '--art-width':!slot && still?.size ? still.size[0] * 100 + '%' : undefined,
    '--art-height':!slot && still?.size ? still.size[1] * 100 + '%' : undefined,
  } as CSSProperties;
  return <div ref={node} className={slot ? styles.actor : styles.backdrop} data-performer={slot}
    data-story-front={track?.front} data-story-low-angle={lowAngle || undefined}
    data-story-tiled={tile ? true : undefined}
    data-story-glitch={slot && frame?.glitch?.includes(slot) || undefined}
    data-story-material={slot && frame?.material?.[slot]} data-story-copy={slot && frame?.copy?.includes(slot) || undefined}
    data-story-entry={turn && track?.enter || undefined} data-story-exit={turn && track?.exit || undefined}
    data-dim={dim || undefined} data-story-actor={timeline && action?.action || undefined}
    data-story-track={timeline ? track?.actions.length : undefined} style={properties}>
    {image && <PaintedImage key={slot ? image : mount} src={image} mask={mask} slot={slot}
      enter={automatic && entering || undefined}
      waiting={!!slot && !decoded && (pending || !portraitSize(image) && !paddedPortrait(image))}
      scale={slot && portraitSize(image, decoded)}
      padded={slot && paddedPortrait(image)}
      compact={slot && decoded?.compact}
      onAnimationEnd={() => setEntering(false)}
      onLoad={event => {
        setEntering(!!automatic && !!slot && !loaded);
        setOutgoing(automatic && loaded?.src !== image ? loaded : undefined);
        const compact = slot && compactCanvas(event.currentTarget);
        const scale = slot && !compact && !paddedPortrait(image) && !closePortrait(image)
          ? measurePortrait(event.currentTarget) : undefined;
        setLoaded({ src:image, mount, mask, compact, scale });
      }}
      onError={() => {
        setOutgoing(undefined);
        setLoaded(undefined);
        setFailed(old => new Set(old).add(image));
      }} />}
    {previous && previous.src !== image && <PaintedImage src={previous.src} mask={previous.mask}
      key={slot ? previous.src : 'old'} out={pending ? undefined : image ? 'swap' : 'leave'}
      scale={slot && portraitSize(previous.src, previous)}
      padded={slot && paddedPortrait(previous.src)}
      compact={slot && previous.compact}
      onError={event => { event.currentTarget.hidden = true; }} />}
  </div>;
}

function Backdrop({ shot, turn, revision, soft, fallback, fresh, lens }: {
  shot:BackdropTrack; turn:boolean; revision?:string; soft?:number; fallback?:string; fresh?:boolean; lens?:string;
}) {
  const { frame, start, entrance, pan, angleFrom, rotate, end, travel, spin } = shot;
  const matte = /\/bg_(black|white)\.png$/i.exec(frame.bg ?? '')?.[1];
  const grid = useMemo(() => frame.panorama && panoramaGrid(frame.panorama), [frame.panorama]);
  const transform = grid?.transform ?? camera;
  const node = useRef<HTMLDivElement>(null);
  const exposure = useRef<HTMLDivElement>(null);
  const cover = travel ? Math.max(...travel.spans.flatMap(span => [span.from, span.to])
    .map(p => cameraCover(p.x, p.y, p.zoom, p.scaleY))) : cameraCover(pan?.x, pan?.y, pan?.zoom, pan?.scaleY);
  useClientLayoutEffect(() => {
    // Let long camera moves continue over dialogue. Seeking settles them
    // and advancing from that seek must not restart a historical move.
    const camera = node.current;
    if (!camera || !exposure.current) return;
    if (!turn || !travel || !travel.duration && !travel.start) camera.removeAttribute('data-story-pan');
    else if (fresh) camera.setAttribute('data-story-pan', '');
    if (!turn || !spin || !spin.duration && !spin.start) camera.removeAttribute('data-story-rotate');
    else if (rotate) camera.setAttribute('data-story-rotate', '');
    if (!turn || reducedMotion()) return;
    for (const animation of exposure.current.getAnimations()) animation.currentTime = 0;
    for (const animation of camera.getAnimations()) {
      if (!(animation instanceof CSSAnimation) || !(animation.effect instanceof KeyframeEffect)) continue;
      if (fresh && travel && animation.animationName === 'story-pan') {
        animation.effect.setKeyframes(viewKeyframes(travel, p => ({ transform:transform(p.x, p.y, p.zoom, p.scaleY) })));
        if (end != null) animation.effect.updateTiming({ endDelay:viewEndDelay(travel, end) });
      } else if (rotate && spin && animation.animationName === 'story-rotate') {
        animation.effect.setKeyframes(viewKeyframes(spin, p => ({ rotate:p.angle + 'deg' })));
        if (end != null) animation.effect.updateTiming({ endDelay:viewEndDelay(spin, end) });
      } else continue;
      animation.currentTime = 0;
    }
  }, [shot, turn, fresh, travel, spin, rotate, transform, end]);
  const entering = turn && (start || entrance);
  return <div ref={exposure} className={styles.exposure} data-story-backdrop={frame.bg ?? ''}
    data-story-layer={frame.layer} data-story-dissolve={entering ? true : undefined}
    data-story-backdrop-until={turn && end != null ? end : undefined}
    style={{ zIndex:frame.layer, '--show-at':start + 's', '--show-time':entrance + 's',
      '--hide-at':(end ?? 0) + 's' } as CSSProperties}>
    <div className={styles.camera} ref={node} data-story-matte={matte} data-story-fit={frame.fit}
      data-story-focus={lens === 'screen' ? soft : undefined}
      data-story-lens={turn && !matte ? lens : undefined} data-story-lens-end={end}
      style={{
        rotate:frame.rotate && frame.rotate.angle + 'deg',
        filter:soft && !matte ? 'blur(' + soft * 5 + 'px)' : undefined,
        '--pan-start':transform(pan?.xFrom, pan?.yFrom, pan?.zoomFrom, pan?.scaleYFrom),
        '--pan-end':pan || grid ? transform(pan?.x, pan?.y, pan?.zoom, pan?.scaleY) : 'none',
        '--angle-from':angleFrom + 'deg', '--angle-time':(spin?.duration ?? 0) + 's',
        '--angle-delay':(spin?.start ?? 0) + 's', '--angle-ease':'linear',
        '--pan-cover':frame.tiled ? 1 : cover, '--pan-time':(travel?.duration ?? 0) + 's',
        '--pan-ease':'linear', '--pan-delay':(travel?.start ?? 0) + 's',
      } as CSSProperties}>
      {frame.panorama ? <Panorama scene={frame.panorama} revision={revision} /> :
        !matte && <Layer src={sceneImage(revision, frame.bg) ?? fallback} still={frame} turn={turn} />}
    </div>
  </div>;
}

// Mask a softened copy of the existing background outside its central
// 16:9 window. This keeps the cast and dialogue sharp without refetching
// the picture or depending on backdrop-filter support in mobile WebKit.
function Scenery({ blurSides, children }:{ blurSides:boolean; children:ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState(0);
  useClientLayoutEffect(() => {
    const node = box.current;
    if (!blurSides || !node || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(([{ contentRect:{ width, height } }]) => {
      setEdge(width && height ? Math.max(0, (1 - height * 16 / 9 / width) / 2) : 0);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [blurSides]);
  const wide = blurSides && edge > 0;
  return <>
    {wide && <svg width="0" height="0" aria-hidden="true">
      <filter id={id} colorInterpolationFilters="sRGB" primitiveUnits="objectBoundingBox">
        <feGaussianBlur in="SourceGraphic" stdDeviation=".008 .016" edgeMode="duplicate" result="soft" />
        <feFlood x={edge} width={1 - 2 * edge} y="-.1" height="1.2" result="middle" />
        <feGaussianBlur in="middle" stdDeviation=".006 0" result="mask" />
        <feComposite in="soft" in2="mask" operator="out" result="sides" />
        <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="sides" /></feMerge>
      </filter>
    </svg>}
    <div className={styles.scenery} ref={box} data-story-sides={wide ? edge : undefined}
      style={wide ? { filter:'url(#' + id + ')' } : undefined}>{children}</div>
  </>;
}

export default function StoryReaderPicture({ chapter, section, lines, index, turn, blurSides }: {
  chapter: StoryStats; section: StoryEpisode; lines: StoryLine[]; index: number; turn: boolean; blurSides:boolean;
}) {
  const pictures = useMemo(() => storyPictures(lines), [lines]);
  // A chapter cover can be taken from much later in the script. It
  // belongs only to a transcript without any authored backdrops.
  const fallback = useMemo(() => lines.some(line => line.frame?.bg ||
    line.cues?.some(c => c.kind === 'scene' && c.plane === 'backdrop')) ? undefined : section.art ?? chapter.cover,
  [lines, section.art, chapter.cover]);
  // The first silent shot can last less than a second. Warm only the
  // next turn's transient cast while the preceding line is being read.
  const upcoming = pictures[index + 1];
  if (upcoming && !reducedMotion()) {
    if (upcoming.ambient.length || upcoming.passing.length || upcoming.hits.length ||
      [...upcoming.panels, ...upcoming.fleeting].some(item => item.motif)) void loadParticleData();
    for (const { frame } of upcoming.backdrops) {
      if (!frame.bg || /\/bg_(black|white)\.png$/i.test(frame.bg)) continue;
      const src = sceneImage(chapter.artRevision, frame.bg);
      if (src) preload(src, { as:'image', referrerPolicy:'no-referrer' });
    }
    for (const { frame, slot } of upcoming.passingCast) {
      const src = sceneImage(chapter.artRevision, frame[slot], true);
      if (src) preload(src, { as:'image', crossOrigin:actorCors(src), referrerPolicy:'no-referrer' });
    }
    for (const panel of upcoming.fleeting) {
      const src = sceneImage(chapter.artRevision, panel.art?.sprite, true);
      if (src) preload(src, { as:'image', referrerPolicy:'no-referrer' });
    }
    for (const { cue } of upcoming.tableaux) for (const slot of ['l', 'm', 'r'] as const) {
      const src = sceneImage(chapter.artRevision, cue[slot], true);
      if (src) preload(src, { as:'image', crossOrigin:actorCors(src), referrerPolicy:'no-referrer' });
    }
  }
  const { frame, screen, backdrops, pan, shakes, washes, tracks, passingCast, tableaux, filter, from, to, soft,
    portraitSoft, backdropSoft, lenses, tint, groupJumps, castFocus, panels, fleeting, itemFocus } = pictures[index];
  const play = turn && !reducedMotion();
  const focus = panels.find(panel => panel.group === 'focusparam');
  // The seven chiyu01 commands have no position, wait or linked media.
  // Leave the opening Blocker and background in control of playback.
  const warp = panels.find(panel => panel.group === 'warp' && panel.line === index)?.motif;
  const transient = play && tableaux.length > 0;
  const cast = Object.values(tracks);
  const arrival = transient && cast.length ? Math.min(...cast.map(track => track.authored ? track.start :
    Math.max(...tableaux.map(item => item.end)))) : 0;
  const wipe = turn && washes.find(wash => wash.slider && !wash.reveal);
  const prior = pictures[index - 1];
  const shake = shakes[0];
  const castJump = useMemo(() => castJumpFrames(groupJumps), [groupJumps]);
  const canvas = useRef<HTMLDivElement>(null);
  const liveFocus = useRef(new Map<HTMLElement,Animation>());
  const focusBlocks = lines[index].cues?.some(c => c.kind === 'focus' && c.block);
  useClientLayoutEffect(() => {
    const active = liveFocus.current;
    return () => {
      for (const animation of active.values()) animation.cancel();
      active.clear();
    };
  }, []);
  useClientLayoutEffect(() => {
    if (!play || !canvas.current || !castFocus.length) return;
    const active:Animation[] = [];
    for (const actor of canvas.current.querySelectorAll<HTMLElement>('[data-performer]')) {
      if (actor.closest('[data-story-previous]')) continue;
      const slot = actor.dataset.performer as StorySlot;
      for (const change of castFocus) {
        const filter = dimPortrait(change.focus, slot) ? dimFilter(focus) : 'none';
        active.push(actor.animate([{ filter }, { filter }], {
          id:'story-cast-focus', delay:change.start * 1000,
          duration:change.end == null ? 0 : (change.end - change.start) * 1000,
          fill:change.end == null ? 'forwards' : 'none',
        }));
      }
    }
    return () => { for (const animation of active) animation.cancel(); };
  }, [castFocus, play, focus]);
  useClientLayoutEffect(() => {
    // A nonblocking blur can share a long pan or item reveal. Keep it only
    // on the same exposure and mounted panel, until replaced or settled.
    const lensKey = (node:HTMLElement) => node.dataset.storyLens ?? 'cgitem/' + node.dataset.panelId;
    for (const [node, animation] of liveFocus.current) {
      const key = lensKey(node);
      if (!play || !canvas.current?.contains(node) || lenses.has(key) || key === 'screen' && !screen.inherited) {
        animation.cancel();
        liveFocus.current.delete(node);
      }
    }
    if (!play || !canvas.current || !lenses.size) return;
    const active:Animation[] = [];
    for (const node of canvas.current.querySelectorAll<HTMLElement>('[data-story-lens], [data-story-panel="cgitem"]')) {
      if (node.closest('[data-story-previous]')) continue;
      const key = lensKey(node);
      const timeline = lenses.get(key);
      if (!timeline || !timeline.start && !timeline.duration) continue;
      const radius = key === 'cast' ? 4 : 5;
      const end = node.dataset.storyLensEnd;
      const animation = node.animate(viewKeyframes(timeline, p => ({ filter:'blur(' + p.amount * radius + 'px)' })), {
        id:'story-focus', delay:timeline.start * 1000, duration:timeline.duration * 1000, fill:'backwards',
        endDelay:viewEndDelay(timeline, end == null ? undefined : Number(end)),
      });
      if (!focusBlocks && end == null && (key === 'screen' || key.startsWith('cgitem/'))) {
        liveFocus.current.set(node, animation);
      } else active.push(animation);
    }
    return () => { for (const animation of active) animation.cancel(); };
  }, [lenses, play, screen.inherited, focusBlocks]);
  useClientLayoutEffect(() => {
    if (!turn || !canvas.current || typeof CSSAnimation === 'undefined') return;
    const selector = '[data-story-shake], [data-story-cast-jump], [data-story-filter]';
    for (const layer of canvas.current.querySelectorAll(selector)) {
      let n = 0;
      for (const animation of layer.getAnimations()) {
        if (!(animation instanceof CSSAnimation)) continue;
        if (animation.effect instanceof KeyframeEffect) {
          if (animation.animationName === 'story-shake' && layer.hasAttribute('data-story-shake') && shakes[n]) {
            animation.effect.setKeyframes(shakeFrames(shakes[n++]));
          }
          if (animation.animationName === 'story-cast-jump') animation.effect.setKeyframes(castJump.frames);
          if (animation.animationName === 'story-tone' && tint) {
            animation.effect.setKeyframes(viewKeyframes(tint, value => ({ filter:colorFilter(value) })));
          }
        }
        animation.currentTime = 0;
      }
    }
  }, [index, turn, shakes, castJump, tint]);
  const properties = {
    '--shake-x': clamp(Math.abs(shake?.x ?? 3), 0, 8) + 'px',
    '--shake-y': clamp(Math.abs(shake?.y ?? 3), 0, 8) + 'px',
    '--shake-names': shakes.map(() => 'story-shake').join(','),
    '--cast-time':castJump.duration + 's',
    '--shake-times': shakes.map(cue => shakeSpan(cue) + 's').join(','),
    '--shake-cycles': shakes.map(cue => (cue.duration ?? 0) < 0 ? 'infinite' : 1).join(','),
    '--shake-decay':shake?.fadeout === false ? 1 : .3,
    '--shake-scatter':clamp((shake?.randomness ?? 90) / 90, 0, 1),
    '--shake-delays': shakes.map(cue => cue.start + 's').join(','),
    '--tone-from': from,
    '--tone-time': (tint?.duration ?? 0) + 's',
    '--tone-delay':(tint?.start ?? 0) + 's',
    '--tone-to': to,
  } as CSSProperties;
  return <div className={styles.canvas} ref={canvas} style={properties} aria-hidden="true" data-story-turn={turn || undefined}
    data-story-warp={warp}>
    <div className={styles.layers} data-story-filter={play && tint && (tint.duration || tint.start) ? filter?.effect : undefined}>
      <div className={styles.shake} data-story-shake={turn && !!shake || undefined}>
        <Scenery blurSides={blurSides}>
          {play && backdrops.map((shot, n) => <Backdrop key={index + '-' + n} shot={shot} turn
            lens={'backdrop/' + n} soft={backdropSoft[n]} revision={chapter.artRevision}
            fresh={!!shot.travel && shot.travel !== prior?.screen.travel} />)}
          <Backdrop shot={screen} turn={play} revision={chapter.artRevision} soft={soft} lens="screen" fresh={!!pan && pan !== prior?.pan}
            fallback={fallback} />
        </Scenery>
        <StoryReaderPanels behindCast panels={panels} fleeting={fleeting} itemFocus={itemFocus} revision={chapter.artRevision} index={index} turn={play} />
        {play && passingCast.length > 0 && <div className={styles.figures} data-story-passing-cast="" key={'cast-' + index}
          data-story-lens="cast" data-story-lens-end={Math.max(...passingCast.map(t => t.end ?? 0))}
          style={{ filter:portraitSoft ? 'blur(' + portraitSoft * 4 + 'px)' : undefined }}>
          {passingCast.map((track,n) => <Layer key={n} slot={track.slot} track={track} turn
            src={sceneImage(chapter.artRevision, track.frame[track.slot], true)} />)}
        </div>}
        {transient && tableaux.map(({ cue, start, end, tracks:cast }, n) =>
          <div className={styles.figures} data-story-tableau={n} key={index + '-' + n}
            data-story-timed={Object.values(cast).some(t => t.authored) || undefined}
            data-story-lens="cast" data-story-lens-end={end}
            style={{ '--tableau-start': start + 's', '--tableau-duration': (end - start) + 's',
              filter:portraitSoft ? 'blur(' + portraitSoft * 4 + 'px)' : undefined } as CSSProperties}>
            {(['l', 'm', 'r'] as const).map(slot => cue[slot] && <Layer key={slot} slot={slot} track={cast[slot]} still={cue}
              src={sceneImage(chapter.artRevision, cue[slot], true)} turn />)}
          </div>)}
        <div className={styles.figures} data-story-focus={portraitSoft} data-story-lens={play ? 'cast' : undefined}
          data-story-arrival={arrival > 0 || undefined}
          data-story-cast-jump={play && !!castJump.duration || undefined}
          style={{ filter:portraitSoft ? 'blur(' + portraitSoft * 4 + 'px)' : undefined,
            '--arrival-delay': arrival + 's' } as CSSProperties}>
          {(['l', 'm', 'r'] as const).map(slot => <Layer key={slot} slot={slot} track={tracks[slot]} focus={focus}
            crossfade={!passingCast.some(t => t.slot === slot) && !transient}
            dim={dimPortrait(frame, slot)} turn={play}
            src={sceneImage(chapter.artRevision, tracks[slot]?.frame[slot], true)} />)}
        </div>
        <StoryReaderPanels panels={panels} fleeting={fleeting} itemFocus={itemFocus} revision={chapter.artRevision} index={index} turn={turn && !reducedMotion()} />
        <StoryEffects picture={pictures[index]} index={index} turn={turn} />
      </div>
    </div>
    <StoryCurtains picture={pictures[index]} index={index} turn={play} />
    {wipe && prior && <div key={'previous-' + index} className={styles.layers} data-story-previous=""
      style={{ '--cutover': (wipe.start + (wipe.close?.duration ?? 0)) + 's', filter:prior.to } as CSSProperties}>
      <Backdrop shot={prior.screen} revision={chapter.artRevision} soft={prior.soft} turn={false} />
      <StoryReaderPanels behindCast panels={prior.panels} itemFocus={prior.itemFocus} revision={chapter.artRevision} index={index - 1} turn={false} />
      <div className={styles.figures}>
        {(['l','m','r'] as const).map(slot => prior.tracks[slot] && <Layer key={slot} slot={slot} turn={false}
          track={prior.tracks[slot]} dim={dimPortrait(prior.frame, slot)}
          src={sceneImage(chapter.artRevision, prior.frame[slot], true)} />)}
      </div>
      <StoryReaderPanels panels={prior.panels} itemFocus={prior.itemFocus} revision={chapter.artRevision} index={index - 1} turn={false} />
    </div>}
    <StoryBlockers picture={pictures[index]} index={index} turn={play} revision={chapter.artRevision} />
  </div>;
}
