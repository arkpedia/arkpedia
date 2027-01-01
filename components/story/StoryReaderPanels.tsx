import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { SequenceContext, SequenceFrame } from './StoryReaderPanelSequence';
import { ContentImg } from '@/components/content/ContentImage';
import { sceneImage, type StoryFrame } from '@/lib/story/nativeStory';
import { storyFracture, storyKeyArt, storyKeyArtCover } from '@/lib/story/storyKeyArt';
import { fractureTimeline } from '@/lib/story/storyFracture';
import { particleTiming } from '@/lib/story/storyMotifs';
import { easing } from '@/lib/story/storyViewTimeline';
import { atmosphere, clamp, paddedPortrait, panoramaGrid, type StoryPanel } from '@/lib/story/storyPicture';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import StoryParticles from './StoryParticles';
import styles from './StoryReader.module.css';
import channels from './StoryReaderPanels.module.css';

type Art = { revision?:string };
const units = (value:number) => 'calc(' + value + ' * var(--stage-unit))';

export function Panorama({ scene, revision }: Art & { scene:NonNullable<StoryFrame['panorama']> }) {
  const { columns, rows, width, height } = panoramaGrid(scene);
  const tracks = (sizes:number[]) => sizes.map(n => n + 'fr').join(' ');
  return <div className={styles.panorama} data-story-panorama={columns.length} style={{
    width:units(width), height:units(height), gridTemplateColumns:tracks(columns), gridTemplateRows:tracks(rows),
  }}>
    {scene.files.map((file, i) => <ContentImg key={i} alt="" src={sceneImage(revision, file)} />)}
  </div>;
}

// The recorder's long timeout caps elapsed time. It never advances dialogue.
function Recorder({ live, limit, delay }: { live:boolean; limit:number; delay:number }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!live) return;
    const start = performance.now() + delay * 1000;
    const clock = setInterval(() => {
      const elapsed = clamp(Math.floor((performance.now() - start) / 1000), 0, limit);
      setElapsed(elapsed);
      if (elapsed === limit) clearInterval(clock);
    }, 1000);
    return () => clearInterval(clock);
  }, [live, limit, delay]);
  const time = live ? elapsed : 0;
  const digits = (n:number) => String(n).padStart(2, '0');
  return <>{digits(Math.floor(time / 60))}:{digits(time % 60)}</>;
}

type Playback = Art & { index:number; turn:boolean; itemFocus:Map<string,number> };

// The static signal mark stays legible with motion and sound disabled.
const signal = [6, 12, 8, 24, 40, 16, 8, 32, 70, 100, 54, 18, 30, 78, 42, 22, 12, 38, 58, 24, 10, 14, 6];
function Transmission({ label, y = 0 }: Pick<StoryPanel,'label' | 'y'>) {
  return <div className={channels.transmission} data-story-transmission={y < 0 ? 'lower' : ''}>
    <div className={channels.signal}>
      {signal.map((height, i) => <i key={i} style={{ height:height + '%' }} />)}
    </div>
    {label && <span>{label}</span>}
  </div>;
}

function CutIn({ panel, src }: { panel:StoryPanel; src:string }) {
  const art = panel.art!;
  const position = (x = art.spriteX ?? 0, y = art.spriteY ?? 0) =>
    (x - (panel.x ?? 0)) / 12.8 + 'cqw ' + ((panel.y ?? 0) - y) / 7.2 + 'cqh';
  const time = (duration = art.duration ?? 0) => Math.max(duration, 0) + 's';
  return <ContentImg alt="" src={src} data-panel-art="" data-panel-entry={art.spriteDirection}
    onLoad={({ currentTarget }) => currentTarget.style.setProperty('--art-height', String(currentTarget.naturalHeight))}
    style={{
      opacity:art.opacity ?? 1,
      '--panel-alpha-start':art.opacityFrom ?? (art.opacityTime ? 0 : 1),
      '--panel-fade':time(art.opacityTime),
      '--panel-delay':art.start + 's',
      '--panel-offset-delay':art.start + 's',
      '--panel-scale':art.zoom ?? 1,
      '--panel-scale-start':art.zoomFrom ?? 1,
      '--panel-zoom':time(art.zoomTime),
      '--panel-move':time(art.moveTime),
      '--panel-offset':position(art.xTo, art.yTo),
      '--panel-start':position(art.xFrom, art.yFrom),
    } as CSSProperties} />;
}

function Panel({ panel, revision, index, turn, itemFocus }: Playback & { panel:StoryPanel }) {
  const { group, x = 0, y = 0, width, height, shape, motif, start, end } = panel;
  // This component is keyed by the command, so long moves survive ordinary
  // dialogue turns. Seeking settles them and never starts a historical one.
  const [entered, setEntered] = useState(() => turn && panel.line === index);
  const started = useRef(0);
  useClientLayoutEffect(() => { started.current = performance.now(); }, []);
  useClientLayoutEffect(() => { if (!turn) setEntered(false); }, [turn]);
  const strip = group === 'cutin' || group === 'interlude';
  const square = shape === 'square' && !width && !height;
  const timer = group === 'timer';
  const matte = /\/bg_(black|white)\.png$/i.exec(panel.bg ?? '')?.[1];
  const bg = panel.animeKv ? storyKeyArt(revision, panel) : sceneImage(revision, panel.item ?? panel.bg);
  const sequence = useContext(SequenceContext);
  const selected = panel.animeKv && (sequence?.current?.players.get(panel.animeKv) ?? sequence?.local.get(panel.animeKv));
  const [failed, setFailed] = useState<typeof selected>();
  const local = failed === fractureTimeline ? undefined :
    selected && !selected.closed && failed !== selected ? selected :
    storyFracture(revision, panel) ? fractureTimeline : undefined;
  const mask = useRef<HTMLDivElement>(null);
  const exit = panel.shapeExit;
  useClientLayoutEffect(() => {
    if (!turn || !exit || !mask.current) return;
    // Close around the mask's own centre. Keep the signal or portrait
    // intact until the width collapses, including a delayed dismissal.
    const opacity = panel.opacity ?? 1;
    const closing = mask.current.animate([
      { opacity, scale:(exit.shapeScaleFrom ?? panel.shapeScale ?? 1) + ' ' + (exit.shapeScaleYFrom ?? panel.shapeScaleY ?? 1) },
      { opacity, scale:(exit.shapeScale ?? 1) + ' ' + (exit.shapeScaleY ?? 1) },
    ], { id:'story-panel-close', duration:(exit.duration ?? 0) * 1000, delay:exit.start * 1000, easing:'ease-in', fill:'backwards' });
    return () => closing.cancel();
  }, [turn, exit, panel]);
  if (panel.animeKv && !bg && !local) return null;
  const sprite = sceneImage(revision, panel.sprite, true);
  if (strip && !sprite && !bg && !panel.transmission || group === 'focusparam' || group === 'trigger' || group === 'warp') return null;
  const motion = strip ? .5 : 0;
  const duration = (value?:number) => Math.max(value ?? panel.duration ?? motion, 0) + 's';
  const offset = (a = strip ? x : 0, b = strip ? y : 0) => {
    // Square portrait insets crop the head from a 720-unit portrait.
    // Keep the offset proportional to that portrait on narrow screens.
    if (square) return (a - x) / 7.2 + '% ' + (y - b - 130) / 7.2 + '%';
    if (strip) return (a - x - (panel.povX ?? 0)) / 12.8 + 'cqw ' + (y - b) / 7.2 + 'cqh';
    return units(a) + ' ' + units(-b);
  };
  const ambient = atmosphere(motif);
  const cover = storyKeyArtCover(panel);
  const timing = ambient && motif ? particleTiming('ambient', motif) : undefined;
  const lifetime = timing ? timing.duration - (timing.delay ?? 0) : 0;
  const properties = {
    backgroundColor:matte,
    fontSize:timer && panel.size ? 'clamp(13px, ' + panel.size / 12.8 + 'cqw, 3.2cqh)' : undefined,
    maxWidth:timer && width ? 'max(70px, ' + width / 12.8 + 'cqw)' : undefined,
    filter:group === 'cgitem' && itemFocus.get(panel.id) ? 'blur(' + itemFocus.get(panel.id)! * 5 + 'px)' : undefined,
    scale:panel.shapeScale == null && panel.shapeScaleY == null ? undefined : (panel.shapeScale ?? 1) + ' ' + (panel.shapeScaleY ?? 1),
    transformOrigin:strip ? '0 0' : undefined,
    '--shape-start':(panel.shapeScaleFrom ?? 1) + ' ' + (panel.shapeScaleYFrom ?? 1),
    left:timer ? x / 12.8 + '%' : strip ? (50 + x / 12.8) + '%' : undefined,
    top:timer ? y / 7.2 + '%' : strip ? (50 - y / 7.2) + '%' : undefined,
    width:square ? 'min(28cqw, 36cqh)' : strip ? 'max(' + (width ?? 200) / 12.8 + '%, ' +
      (panel.art ? 'min(54cqw, 36cqh)' : 'min(32cqw, 22cqh)') + ')' : undefined,
    height:strip && !square ? (height ?? 720) / 7.2 + '%' : undefined,
    aspectRatio:square ? 1 : undefined,
    opacity:panel.timerExit?.to ?? (end ? 0 : panel.opacity),
    '--panel-alpha':panel.timerExit?.from ?? panel.opacity ?? 1,
    '--panel-ease':easing(panel),
    '--panel-offset':panel.animeKv || ambient ? offset(panel.xTo ?? x, panel.yTo ?? y) : offset(panel.xTo, panel.yTo),
    '--panel-start':offset(panel.xFrom, panel.yFrom),
    '--panel-rotation':(panel.rotation ?? 0) + 'deg',
    '--panel-rotation-start':(panel.rotationFrom ?? 0) + 'deg',
    '--panel-cover':cover,
    '--panel-scale':panel.zoom ?? panel.zoomFrom ?? 1,
    '--panel-scale-start':panel.zoomFrom ?? 1,
    '--panel-alpha-start':panel.opacityFrom ?? 0,
    '--panel-move':duration(panel.moveTime),
    '--panel-spin':duration(panel.rotationTime),
    '--panel-zoom':duration(panel.zoomTime),
    '--panel-fade':duration(local ? 0 : panel.entryTime ?? panel.opacityTime),
    '--shape-time':duration(panel.shapeTime),
    '--panel-delay':(panel.timerExit?.at ?? start) + 's',
    '--panel-offset-delay':(start + (panel.moveDelay ?? 0)) + 's',
    '--panel-zoom-delay':(start + (panel.animeKv ? panel.moveDelay ?? 0 : 0)) + 's',
    '--panel-lifetime':(panel.timerExit?.duration ?? (end ?? start) - start) + 's',
  } as CSSProperties;
  return <div ref={mask} className={styles.panel} style={properties}
    data-story-focus={group === 'cgitem' ? itemFocus.get(panel.id) : undefined}
    data-story-panel={group} data-story-key-art={panel.animeKv} data-panel-id={panel.id} data-panel-shape={shape}
    data-panel-camera={cover ? true : undefined}
    data-story-fracture={local === fractureTimeline || undefined}
    data-panel-plane={panel.plane} data-panel-layer={panel.layer} data-timer-clear={panel.timerExit && true}
    data-story-lens-end={group === 'cgitem' ? end : undefined}
    data-panel-style={panel.panelStyle} data-panel-fade={panel.fadeStyle}
    data-story-panel-turn={entered && (!end || exit && !panel.leaving && !panel.art) || undefined}
    data-story-panel-passing={end ? panel.leaving ? 'leave' : panel.art || local ? 'swap' : 'pass' : undefined}>
    {timer && <Recorder live={turn && entered && (!end || !!panel.timerExit)} limit={panel.seconds ?? 9999}
      delay={panel.timerExit?.start ?? start} />}
    {local && <SequenceFrame player={local} panel={panel} play={entered && turn} started={started} onFailure={setFailed} />}
    {!local && bg && <ContentImg alt="" src={bg} data-panel-bg="" onLoad={({ currentTarget }) => {
      if (group === 'cgitem') currentTarget.style.setProperty('--art-width', units(currentTarget.naturalWidth));
    }} />}
    {sprite && (panel.art ? <CutIn panel={panel} src={sprite} /> :
      <ContentImg alt="" src={sprite} data-panel-sprite={shape === 'horizontal' ? 'horizontal' : ''}
        data-padded-portrait={paddedPortrait(sprite)} />)}
    {ambient && timing && <div className={styles.atmosphere} data-story-ambient={ambient} data-motif={motif}
      data-story-scan={ambient === 'signal' && entered || undefined}
      style={{ '--hit-delay':(entered ? start + (timing.delay ?? 0) : 0) + 's', '--hit-time':lifetime + 's' } as CSSProperties}>
      <StoryParticles key={String(turn)} cue={{ kind:'ambient', motif }} type={ambient} duration={lifetime} />
    </div>}
    {panel.transmission ? <Transmission label={panel.label} y={y} /> :
      group === 'interlude' && panel.label && <span className={styles.panelSpeaker}>{panel.label}</span>}
  </div>;
}

export default function StoryReaderPanels({ panels, fleeting, behindCast = false, ...props }: Playback & {
  panels:StoryPanel[]; fleeting?:StoryPanel[]; behindCast?:boolean;
}) {
  const sequence = useContext(SequenceContext);
  const replay = sequence?.replay;
  const playing = replay?.line === props.index && !sequence?.reduced;
  // BGOver sits between the backdrop and the cast. CGOver and CharOver
  // sit above their subjects. Keep insertion order when layer numbers tie.
  return [...panels, ...fleeting ?? []].filter(p => (p.plane === 'bgover') === behindCast)
    .sort((a,b) => (a.layer ?? 10) - (b.layer ?? 10)).map((panel, i) => {
      const turn = props.turn || !!panel.animeKv && playing;
      if (panel.end != null && !turn) return null;
      const line = panel.timerExit?.line ?? panel.line;
      const key = panel.end != null && !panel.timerExit ? 'passing-' + props.index + '-' + i : panel.key + '-' + line;
      return <Panel key={key + '-' + (panel.animeKv ? replay?.key : 0)} panel={panel} {...props} turn={turn} />;
    });
}
