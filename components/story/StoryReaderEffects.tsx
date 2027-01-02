import { useState, type CSSProperties } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { sceneImage, type StoryMotionCue } from '@/lib/story/nativeStory';
import { particlePhase, particleTiming, sustainedAtmosphere } from '@/lib/story/storyMotifs';
import { clamp, type storyPictures } from '@/lib/story/storyPicture';
import { easing } from '@/lib/story/storyViewTimeline';
import StoryParticles from './StoryParticles';
import styles from './StoryReader.module.css';

type Picture = ReturnType<typeof storyPictures>[number];
type Props = { picture:Picture; index:number; turn:boolean };

export { easing };

const offset = (x = 0, y = 0) => x / 12.8 + '% ' + (-y / 7.2) + '%';
const seconds = (value = 0) => Math.max(0, value) + 's';

function plane(cue: StoryMotionCue, layer:number) {
  return {
    zIndex:layer + 1,
    translate:offset(cue.xTo ?? cue.x, cue.yTo ?? cue.y),
    '--fx-origin':offset(cue.x, cue.y),
    '--fx-move':seconds(cue.moveTime),
  } as CSSProperties;
}

function Weather({ item, index, turn, passing }: Pick<Props,'index' | 'turn'> & {
  item:Picture['ambient'][number]; passing:boolean;
}) {
  const { cue, layer, type, line, until, fadeOut } = item;
  const timing = particleTiming('ambient', cue.motif!);
  const phase = particlePhase('ambient',cue.motif!);
  // A new cue may travel for many dialogue turns. Keys change when
  // seeking, so restored layers never restart an earlier entrance.
  const [started] = useState(() => turn && line === index);
  const local = turn && line === index;
  const start = local ? cue.start + (timing.delay ?? 0) : 0;
  const fleeting = passing && (!sustainedAtmosphere(cue.motif!) || until == null || until <= start);
  const duration = Math.max(0, timing.duration - (timing.delay ?? 0));
  // A held scan may span turns. Keep its original delay while it is
  // running, but never fire an inherited scan after a seek.
  const scan = type === 'signal' && started;
  const rise = phase?.alpha?.[0] === 0 && !timing.lifetime ? phase.alpha[3] : 0;
  return <div className={styles.effectPlane} data-effect-layer={layer}
    data-story-drift={started && !!cue.moveTime || undefined}
    data-story-leaving={passing && until != null && until > start || undefined}
    style={{ ...plane(cue, layer), '--fx-start':seconds(cue.start),
      '--fx-off':seconds((until ?? 0) - (fadeOut ?? 0)), '--fx-out':seconds(fadeOut) } as CSSProperties}>
    <div className={styles.atmosphere} data-story-ambient={type} data-motif={cue.motif}
      data-story-scan={scan || undefined}
      data-story-passing={fleeting || undefined} data-story-in={local && !fleeting || undefined}
      data-story-hold={phase?.hold || undefined}
      style={{ transform:'scale(' + (cue.flip ? -1 : 1) + ',' + (cue.flipY ? -1 : 1) + ')',
        '--fx-in':seconds(cue.duration ?? (cue.fadeEffect ? .5 : rise)),
        '--fx-aperture':seconds(phase?.scale?.[3] || duration),
        '--fx-alpha':phase?.alpha?.[1], '--fx-tint':phase?.tint && 'rgb(' + phase.tint.join(' ') + ')',
        '--hit-delay':seconds(scan ? cue.start + (timing.delay ?? 0) : start), '--hit-time':seconds(duration) } as CSSProperties}>
      <StoryParticles cue={cue} type={type} duration={duration} />
    </div>
  </div>;
}

export function StoryEffects({ picture, index, turn }:Props) {
  const { ambient, passing } = picture;
  const layers = turn ? [...ambient, ...passing] : ambient;
  return <>
    {layers.map((item, n) => <Weather item={item} index={index} turn={turn} passing={n >= ambient.length}
      key={[turn, item.line, item.layer, item.order].join('/')} />)}
    {turn && <Impacts picture={picture} index={index} />}
  </>;
}

// A strike launched after a complete blackout plays against the black
// field. Earlier strikes are covered together with the underlying scene.
function Impacts({ picture, index, foreground = false }:Pick<Props,'picture'|'index'> & { foreground?:boolean }) {
  const { hits, cover, veil } = picture;
  const cut = veil.opacity === 1 ? (cover?.start ?? 0) + (cover?.duration ?? 0) : Infinity;
  return hits.map(({ type, cue }, n) => {
      if ((cue.start >= cut) !== foreground) return null;
      const timing = particleTiming('impact', cue.motif!);
      const phase = particlePhase('impact',cue.motif!);
      const duration = Math.max(0, timing.duration - (timing.delay ?? 0));
      const simple = phase && !timing.lifetime;
      const rise = clamp(phase?.alpha?.[3] ?? duration*.24,0,duration);
      const peak = simple && phase.alpha ? clamp(phase.alpha[1],.18,.7) : .7;
      // Widen the band on nearly edge-on arcs. Without this correction
      // the projected stroke at 89 degrees is thinner than a device pixel.
      const projection = (angle = 0) => Math.abs(Math.cos(angle*Math.PI/180));
      const band = simple && type === 'slash'
        ? 6 / Math.max(.125,projection(cue.rotationX)*projection(cue.rotationY)) + '%' : undefined;
      const simultaneous = hits.filter(hit => Math.abs(hit.cue.start - cue.start) < .12).length;
      // Preserve pitch, yaw and camera depth independently from roll,
      // mirroring and the particle scale.
      const transform = 'perspective(100cqw) translateZ(' + clamp(cue.z ?? 0, -960, 960) / 12.8 + 'cqw) ' +
        'rotateY(' + (cue.rotationY ?? 0) + 'deg) rotateX(' + (cue.rotationX ?? 0) + 'deg) ' +
        'scale(' + (cue.flip ? -1 : 1) + ',' + (cue.flipY ? -1 : 1) * (cue.scaleY ?? 1) + ')';
      return <div key={index + '-hit-' + n} className={styles.effectPlane} data-effect-layer={cue.layer ?? 1}
        data-story-drift={!!cue.moveTime || undefined} data-story-foreground={foreground || undefined}
        style={{ ...plane(cue, cue.layer ?? 1), '--fx-start':seconds(cue.start) } as CSSProperties}>
        <div className={styles.impact} data-story-impact={type} data-motif={cue.motif}
          data-story-overlay={simple || undefined}
          style={{ left:'50%', top:'50%', '--hit-delay':seconds(cue.start + (timing.delay ?? 0)),
            '--hit-time':seconds(duration), '--hit-angle':(cue.rotation ?? (type === 'slash' ? -28 : 0)) + 'deg',
            '--hit-peak':peak / Math.sqrt(simultaneous), '--hit-flip':transform,
            '--hit-rise':seconds(rise), '--hit-sweep':(phase?.turn ?? 0) + 'deg', '--hit-width':band,
            '--hit-origin':offset(phase?.travel?.[0],phase?.travel?.[1]),
            '--hit-target':offset(phase?.travel?.[2],phase?.travel?.[3]),
            '--hit-tint':phase?.tint && 'rgb(' + phase.tint.join(' ') + ')' } as CSSProperties}>
          <StoryParticles cue={cue} type={type} duration={duration} />
        </div>
      </div>;
    });
}

function Curtain({ cue, entering }: { cue:Picture['edges'][number]; entering:boolean }) {
  // Keep the original CSS clock on the next line. Mounting a historical
  // edge after a seek must never start its entrance again.
  const [started, setStarted] = useState(entering);
  const active = started && (entering || !cue.block);
  const leaving = !cue.amount || !cue.opacity;
  if (leaving && !active) return null;
  const edge = (v = 0) => (clamp(v, 0, 1) - 1) * 100 + '%';
  return <div data-story-window={active && !cue.inherited && !!cue.start || undefined}
    data-story-until={active && cue.until != null || undefined}
    style={{ '--edge-delay':seconds(cue.start), '--edge-until':seconds(cue.until) } as CSSProperties}>
    <div className={styles.curtain} data-story-curtain={cue.direction} data-gradient={cue.gradient}
      data-story-opening={active && cue.duration !== 0 || undefined}
      onAnimationEnd={leaving ? () => setStarted(false) : undefined}
      style={{ '--edge-angle':cue.direction! * 45 + 'deg', '--curtain-time':seconds(cue.duration ?? .6),
        '--edge-open':edge(cue.amount), '--edge-start':edge(cue.amountFrom),
        '--edge-alpha':cue.opacityFrom, opacity:cue.opacity } as CSSProperties} />
  </div>;
}

export function StoryCurtains({ picture, index, turn }:Props) {
  return (turn ? [...picture.curtainExits, ...picture.edges] : picture.curtains).map((cue, n) =>
    <Curtain key={(turn ? cue.line : 'still') + '-' + cue.direction + '-' + (cue.until == null ? 'end' : n)}
      cue={cue} entering={turn && cue.line === index} />);
}

const inset = (reverse?:boolean) => reverse ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
function BlockerLayers({ picture, turn, revision }: Pick<Props, 'picture' | 'turn'> & { revision?:string }) {
  const { veil } = picture;
  const [{ cover, startVeil, washes }] = useState(() => ({
    cover:picture.cover, startVeil:picture.startVeil, washes:picture.washes,
  }));
  return <>
    {!!veil.opacity && <div className={styles.wash} data-story-veil=""
      data-cover={turn && (cover?.duration || cover?.start) ? cover.style ?? 'fade' : undefined}
      style={{ backgroundColor:veil.image ? undefined : veil.color, opacity:veil.opacity,
        '--cover-from':washes.length ? 0 : cover?.opacityFrom ?? startVeil.opacity,
        '--cover-color':cover?.colorFrom ?? startVeil.color, '--wipe-origin':inset(cover?.inverse),
        '--fade-ease':easing(cover), '--fade-time':seconds(cover?.duration), '--fade-delay':seconds(cover?.start),
      } as CSSProperties}>
      {veil.image && <ContentImg alt="" src={sceneImage(revision, veil.image)} />}
    </div>}
    {turn && washes.map((wash, i) => {
      const { close, open } = wash;
      const end = wash.start + wash.duration;
      const clear = Math.min(end, open.start);
      return <div key={i} data-story-clear={wash.slider ? 'slider' : 'fade'}
        className={styles.effectPlane} style={{ '--clear-delay':seconds(clear), '--clear-time':seconds(end - clear),
          '--clear-ease':easing(open), '--wipe-end':inset(wash.inverse) } as CSSProperties}>
        <div className={styles.wash} data-story-fade={wash.slider ? 'slider' : wash.reveal ? 'reveal' : 'wash'}
          style={{ backgroundColor:wash.image ? undefined : wash.color, opacity:wash.peak,
            '--cover-from':close?.opacityFrom ?? wash.peak, '--cover-color':close?.colorFrom ?? wash.color,
            '--fade-ease':easing(close), '--fade-time':seconds(close?.duration),
            '--fade-delay':seconds(wash.start), '--wipe-origin':inset(close?.inverse),
          } as CSSProperties}>
          {wash.image && <ContentImg alt="" src={sceneImage(revision, wash.image)} />}
        </div>
      </div>;
    })}
  </>;
}

export function StoryBlockers({ picture, index, turn, revision }:Props & { revision?:string }) {
  // Only an uninterrupted nonblocking fade owns multiple reader turns.
  // Seeking settles the picture and discards the old motion.
  return <>
    <BlockerLayers key={turn ? picture.blockerLine ?? index : 'still'}
      picture={picture} turn={turn} revision={revision} />
    {turn && <Impacts picture={picture} index={index} foreground />}
  </>;
}
