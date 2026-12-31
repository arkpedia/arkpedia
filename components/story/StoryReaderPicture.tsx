import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { preload } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { camera, clamp, storyPictures } from '@/lib/story/storyPicture';
import { sceneImage, type StoryLine, type StoryEpisode, type StoryStats,
  type StoryMotionCue, type StorySlot } from '@/lib/story/nativeStory';
import styles from './StoryReader.module.css';

/** Reuse the live img through source changes. A browser keeps its last
 * decoded image until the replacement arrives. Fade that one out above the
 * replacement, never above a later seek or a failed download. */
function Layer({ src, fallback, slot, dim, turn, action, opacity }: {
  src?: string; fallback?: string; slot?: StorySlot; opacity?: number; dim?: boolean; turn: boolean; action?: StoryMotionCue & { start:number };
}) {
  const [failed, setFailed] = useState(() => new Set<string>());
  const [loaded, setLoaded] = useState<string>();
  const [outgoing, setOutgoing] = useState<string>();
  const [entering, setEntering] = useState(false);
  const image = src && !failed.has(src) ? src : fallback && !failed.has(fallback) ? fallback : undefined;
  const previous = turn && (image ? outgoing : loaded);
  useEffect(() => {
    if (!outgoing && (image || !loaded)) return;
    const timer = setTimeout(() => {
      setOutgoing(undefined);
      if (!image) setLoaded(undefined);
    }, previous ? 270 : 0);
    return () => clearTimeout(timer);
  }, [previous, image, loaded, outgoing]);
  if (!image && !previous) return null;
  const effect = turn && action?.action;
  const properties = action ? {
    opacity,
    '--actor-delay': action.start + 's',
    '--actor-opacity': action.opacityFrom ?? 1,
    '--actor-repeat': clamp(action.times ?? 1, 1, 4),
    '--actor-time': clamp(action.duration ?? .36, .18, .8) + 's',
    '--actor-x': clamp(((action.xFrom ?? 0) - (action.x ?? 0)) / 4, -60, 60) + 'px',
    '--actor-y': clamp(((action.y ?? 0) - (action.yFrom ?? 0)) / 4, -45, 45) + 'px',
    '--actor-power': clamp(Math.abs(action.power ?? 8), 3, 18) + 'px',
  } as CSSProperties : { opacity };
  return <div className={slot ? styles.actor : styles.backdrop} data-performer={slot}
    data-dim={dim || undefined} data-story-actor={effect || undefined} style={properties}>
    {image && <ContentImg src={image} alt="" data-slot={slot} data-story-enter={turn && entering || undefined}
      onAnimationEnd={() => setEntering(false)}
      onLoad={() => {
        setEntering(turn && !!slot && !loaded && !action);
        setOutgoing(turn && loaded !== image ? loaded : undefined);
        setLoaded(image);
      }}
      onError={() => {
        setOutgoing(undefined);
        setLoaded(undefined);
        setFailed(old => new Set(old).add(image));
      }} />}
    {previous && previous !== image && <ContentImg src={previous} alt="" data-story-out={image ? 'swap' : 'leave'}
      onError={event => { event.currentTarget.hidden = true; }} />}
  </div>;
}

export default function StoryReaderPicture({ chapter, section, lines, index, turn }: {
  chapter: StoryStats; section: StoryEpisode; lines: StoryLine[]; index: number; turn: boolean;
}) {
  const pictures = useMemo(() => storyPictures(lines), [lines]);
  // The first silent shot can last less than a second. Warm only the
  // next turn's transient cast while the preceding line is being read.
  const upcoming = pictures[index + 1]?.tableaux;
  if (upcoming?.length && !reducedMotion()) {
    for (const { cue } of upcoming) for (const slot of ['l', 'm', 'r'] as const) {
      const src = sceneImage(chapter.artRevision, cue[slot], true);
      if (src) preload(src, { as:'image', referrerPolicy:'no-referrer' });
    }
  }
  const { frame, pan, shakes, fade, actors, tableaux, filter, from, to, soft, portraitSoft,
    focusTime, curtainTime, curtains, hits, ambient, opacity, passing, veil, startVeil } = pictures[index];
  const transient = turn && tableaux.length > 0 && !reducedMotion();
  const arrival = transient ? Math.max(...tableaux.map(item => item.end)) : 0;
  const shake = shakes[0];
  const matte = /\/bg_(black|white)\.png$/i.exec(frame.bg ?? '')?.[1];
  const art = (!matte && sceneImage(chapter.artRevision, frame.bg)) || section.art || chapter.cover;
  const canvas = useRef<HTMLDivElement>(null);
  const cameraNode = useRef<HTMLDivElement>(null);
  const newPan = pan && pan !== pictures[index - 1]?.pan;
  useClientLayoutEffect(() => {
    // Keep a live pan through subsequent dialogue but never restart an old
    // one when advancing after a seek. Adjacent identical cues restart.
    const node = cameraNode.current;
    if (node) {
      if (!turn || !pan) node.removeAttribute('data-story-pan');
      else if (newPan && pan.duration !== 0) node.setAttribute('data-story-pan', '');
      else if (newPan) node.removeAttribute('data-story-pan');
    }
    if (!turn || !canvas.current || typeof CSSAnimation === 'undefined') return;
    const selector = '[data-story-shake], [data-story-actor], [data-story-filter]' + (newPan ? ', [data-story-pan]' : '');
    for (const layer of canvas.current.querySelectorAll(selector)) {
      for (const animation of layer.getAnimations()) if (animation instanceof CSSAnimation) animation.currentTime = 0;
    }
  }, [index, turn, newPan, pan]);
  const properties = {
    '--pan-start': camera(pan?.xFrom, pan?.yFrom, pan?.zoomFrom),
    '--pan-end': pan ? camera(pan.x, pan.y, pan.zoom) : 'none',
    '--pan-time': clamp(pan?.duration ?? 3, .3, 40) + 's',
    '--pan-delay': (pan?.start ?? 0) + 's',
    '--shake-x': clamp(Math.abs(shake?.x ?? 3), 0, 8) + 'px',
    '--shake-y': clamp(Math.abs(shake?.y ?? 3), 0, 8) + 'px',
    '--shake-time': clamp(shake?.duration ?? .42, .22, .8) + 's',
    '--shake-delay': (shake?.start ?? 0) + 's',
    '--shake-repeat': shakes.length,
    '--tone-from': from,
    '--tone-time': clamp(filter?.duration ?? .4, .25, 3) + 's',
    '--tone-to': to,
    '--focus-time': clamp(focusTime, 0, 2) + 's',
    '--curtain-time': clamp(curtainTime, 0, 2) + 's',
    '--fade-time': Math.min(clamp(fade?.duration || .8, .42, 1.5), transient ? tableaux[0].start : Infinity) + 's',
    '--fade-color': /^#[a-f\d]{6}$/i.test(fade?.color ?? '') ? fade?.color : startVeil.color,
    '--fade-peak': Math.min(fade?.color && fade.color !== '#000000' ? .19 : .68, Math.max(startVeil.opacity, fade?.opacity ?? 0)),
  } as CSSProperties;
  return <div className={styles.canvas} ref={canvas} style={properties} aria-hidden="true" data-story-turn={turn || undefined}>
    <div className={styles.layers} data-story-filter={turn && filter && from !== to ? filter.effect : undefined}>
      <div className={styles.shake} data-story-shake={turn && !!shake || undefined}>
        <div className={styles.camera} ref={cameraNode} data-story-matte={matte}
          data-story-focus={soft} style={{ filter:soft ? 'blur(' + soft * 5 + 'px)' : undefined }}>
          <Layer src={art} fallback={chapter.cover} turn={turn} />
        </div>
        {transient && tableaux.map(({ cue, start, end }, n) =>
          <div className={styles.figures} data-story-tableau={n} key={index + '-' + n}
            style={{ '--tableau-start': start + 's', '--tableau-duration': (end - start) + 's' } as CSSProperties}>
            {(['l', 'm', 'r'] as const).map(slot => cue[slot] && <Layer key={slot} slot={slot}
              src={sceneImage(chapter.artRevision, cue[slot], true)} turn={false} />)}
          </div>)}
        <div className={styles.figures} data-story-focus={portraitSoft} data-story-arrival={transient || undefined}
          style={{ filter:portraitSoft ? 'blur(' + portraitSoft * 4 + 'px)' : undefined,
            '--arrival-delay': arrival + 's' } as CSSProperties}>
          {(['l', 'm', 'r'] as const).map(slot => <Layer key={slot} slot={slot}
            dim={frame.focus && frame.focus !== slot} turn={turn} action={actors[slot]} opacity={opacity[slot]}
            src={sceneImage(chapter.artRevision, frame[slot], true)} />)}
        </div>
        {ambient.map(({ layer, type, cue }) => <div key={layer + '-' + type} className={styles.atmosphere}
          data-story-ambient={type} data-motif={cue.motif} />)}
        {turn && passing.map(({ type, cue }, n) => <div className={styles.atmosphere} data-story-ambient={type}
          data-story-passing="" key={'passing-' + index + '-' + n} style={{ '--hit-delay':cue.start + 's' } as CSSProperties} />)}
        {turn && hits.map(({ type, cue }, n) => <div className={styles.impact} data-story-impact={type} key={index + '-' + n}
          data-motif={cue.motif} style={{ '--hit-delay':cue.start + 's', '--hit-angle':clamp(cue.rotation ?? -28, -360, 360) + 'deg',
            left:clamp(50 + (cue.x ?? 0) / 12.8, 5, 95) + '%', top:clamp(50 - (cue.y ?? 0) / 7.2, 8, 92) + '%' } as CSSProperties} />)}
      </div>
    </div>
    {curtains.map(cue => <div key={cue.direction} className={styles.curtain} data-story-curtain={cue.direction}
      data-story-opening={turn && !pictures[index - 1]?.curtains.includes(cue) || undefined}
      style={{ '--edge-angle':cue.direction! * 45 + 'deg',
        '--edge-open':(1 - clamp(cue.amount ?? 0, 0, 1) * .82) * -100 + '%',
        '--edge-start':(1 - clamp(cue.amountFrom ?? 0, 0, 1) * .82) * -100 + '%' } as CSSProperties} />)}
    {!!veil.opacity && <div className={styles.wash} data-story-veil="" style={{
      backgroundColor:veil.color, opacity:Math.min(veil.opacity, veil.color === '#000000' ? .85 : .4),
    }} />}
    {turn && fade && <div key={index} className={styles.wash} data-story-fade="" />}
  </div>;
}
