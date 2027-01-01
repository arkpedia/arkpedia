import { useRef } from 'react';
import type { StoryMotionCue } from '@/lib/story/nativeStory';
import { emissions, loadParticleData } from '@/lib/story/storyParticles';
import { fieldStrength, particlePhase, particleTiming } from '@/lib/story/storyMotifs';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { particlePainter } from './storyParticlePaint';
import styles from './StoryReader.module.css';

interface Props { cue: StoryMotionCue; type: string; duration: number }

export default function StoryParticles({ cue, type, duration }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const name = cue.motif ?? '';
  const kind = cue.kind === 'impact' ? 'impact' : 'ambient';
  const timing = particleTiming(kind,name);
  const phase = particlePhase(kind,name);
  useClientLayoutEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    // The effect plane is keyed across ordinary dialogue turns and
    // replaced on a seek. Capture its start once, even on a slow import.
    const active = !!host.closest('[data-story-turn]') && !reducedMotion();
    const fresh = host.matches('[data-story-in], [data-story-passing], [data-story-impact]') ||
      !!host.closest('[data-story-panel-turn], [data-story-panel-passing]');
    const loop = kind === 'ambient' && timing.loop && !host.hasAttribute('data-story-passing');
    const delay = parseFloat(getComputedStyle(host).getPropertyValue('--hit-delay')) || 0;
    const start = performance.now() + delay * 1000;
    const still = Math.max(duration * .42, loop && !phase?.cycle && phase?.entry ? phase.entry : 0);
    let frame = 0, timer = 0, finished = false;
    let observer:ResizeObserver | undefined;
    const stop = () => {
      finished = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      observer?.disconnect();
    };
    const leave = (event:AnimationEvent) => {
      if (event.animationName === 'story-clear' || event.animationName.startsWith('story-panel-pass') ||
        event.animationName === 'story-panel-leave') stop();
    };
    const plane = host.parentElement;
    plane?.addEventListener('animationend', leave);
    void loadParticleData().then(table => {
      if (finished) return;
      const entries = emissions(table, kind, name);
      if (!entries.length) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      let draw:ReturnType<typeof particlePainter>;
      let next = 0;
      const paint = (now:number) => {
        const time = active && (loop || fresh) ? (now - start) / 1000 + (fresh ? 0 : still) : still;
        if (time < entries[0][0]) return;
        if (active && !loop && time >= duration) {
          ctx.clearRect(0,0,canvas.width,canvas.height);
          stop();
          return;
        }
        draw(time);
        if (phase?.alpha) canvas.style.opacity = String(fieldStrength(phase,time));
        canvas.dataset.painted = '';
      };
      const tick = (now:number) => {
        if (finished) return;
        if (now >= next) {
          paint(now);
          next = now + (loop ? 32 : 15);
        }
        if (!finished) frame = requestAnimationFrame(tick);
      };
      const prepare = () => {
        if (finished) return;
        draw = particlePainter(ctx, entries, type, name, kind === 'impact');
        paint(performance.now());
      };
      prepare();
      if (finished) return;
      observer = new ResizeObserver(prepare);
      observer.observe(canvas);
      if (active && (loop || fresh)) {
        const first = start + (fresh ? entries[0][0]*1000 : 0);
        timer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, Math.max(0, first - performance.now()));
      }
    });
    return () => {
      stop();
      plane?.removeEventListener('animationend', leave);
    };
  }, [kind, name, type, duration, timing.loop, phase]);
  // Controller-only overlays have a CSS treatment and no emitter canvas.
  if (!timing.lifetime) return null;
  return <canvas ref={ref} className={styles.particles} aria-hidden="true"
    data-particle-type={type} data-particle-name={name} data-particle-duration={duration} />;
}
