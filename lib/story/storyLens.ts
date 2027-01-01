import type { StoryMotionCue } from './nativeStory';
import type { Motion, StoryPanel } from './storyPicture';
import type { BackdropTrack } from './storyStage';
import { cueDuration } from './storyCueTiming';
import { viewTimeline, type ViewChange, type ViewTimeline } from './storyViewTimeline';

type Tone = Record<NonNullable<StoryMotionCue['effect']>, number>;
type Target = NonNullable<StoryMotionCue['target']>;
type Focus = ViewTimeline<{ amount:number }>;
type Scene = { screen:BackdropTrack; backdrops:BackdropTrack[] };
const strength = (value = 0) => Math.max(0, Math.min(1, value));

export function colorFilter(tone:Tone) {
  const { grayscale, colorinverse, chaos } = tone;
  if (!grayscale && !colorinverse && !chaos) return 'none';
  return 'grayscale(' + grayscale + ') invert(' + colorinverse + ') saturate(' + (1 + chaos) + ') hue-rotate(' + chaos * -32 + 'deg)';
}

// Derive the settled values and all intervening transitions together.
// An ID belongs to one named surface. When that surface disappears its
// local focus cannot transfer to a different file or a later reuse.
export function storyLens() {
  let tone:Tone = { grayscale:0, colorinverse:0, chaos:0 };
  const global = { char:0, bg:0, cg:0, lbg:0, cgitem:0 };
  let local = new Map<string,number>();
  return function lens(scene:Scene, active:StoryPanel[], fleeting:StoryPanel[], commands:Motion[]) {
    const filters:ViewChange<Tone>[] = [];
    const moves:Motion[] = [];
    let filter:Motion | undefined;
    let previousInverse:{ cue:Motion; change:ViewChange<Tone> } | undefined;
    for (const cue of commands.sort((a,b) => a.start - b.start)) {
      if (cue.kind === 'filter' && cue.effect) {
        filter = cue;
        const change:ViewChange<Tone> = { start:cue.start, duration:cueDuration(cue),
          from:cue.amountFrom == null ? undefined : { [cue.effect]:strength(cue.amountFrom) },
          to:{ [cue.effect]:strength(cue.amount) } };
        if (cue.effect === 'colorinverse') {
          // Soften both sides of a rapid reversal on this turn only. A
          // 30 ms flash interrupts the first ramp well before full contrast.
          if (previousInverse && Math.round((cue.start - previousInverse.cue.start) * 1000) < 1000) {
            if (previousInverse.cue.duration == null) previousInverse.change.duration = .4;
            if (cue.duration == null) change.duration = .4;
          }
          previousInverse = { cue, change };
        }
        filters.push(change);
      } else if (cue.kind === 'focus' && cue.target) moves.push(cue);
    }
    const tint = viewTimeline(tone, filters);
    const from = colorFilter(tint?.spans.at(-1)?.from ?? tone);
    tone = tint?.final ?? tone;

    const retained = new Map<string,number>();
    const lenses = new Map<string,Focus>();
    function surface(key:string, target:Target, id?:string, keep = true) {
      const scope = target + '/' + id;
      const initial = local.get(scope) ?? global[target];
      const steps = moves.filter(c => c.target === target && (!c.focusId || c.focusId === id));
      const timeline = viewTimeline({ amount:initial }, steps.map(c => ({
        start:c.start, duration:cueDuration(c), easing:'cubic-bezier(.2,.7,.2,1)',
        from:c.amountFrom == null ? undefined : { amount:strength(c.amountFrom) },
        to:{ amount:strength(c.amount) },
      })));
      if (timeline) lenses.set(key, timeline);
      const value = timeline?.final.amount ?? initial;
      if (keep && id && (steps.length ? steps.at(-1)?.focusId : local.has(scope))) retained.set(scope, value);
      return value;
    }
    function backdrop(shot:BackdropTrack, index?:number) {
      const file = shot.frame.bg;
      const stem = file?.split('/').pop()?.replace(/\.png$/, '');
      const target = shot.frame.panorama ? 'lbg' : file?.startsWith('images/') ? 'cg' : 'bg';
      return surface(index == null ? 'screen' : 'backdrop/' + index, target, stem, index == null);
    }
    const portraitSoft = surface('cast', 'char');
    const backdropSoft = scene.backdrops.map(backdrop);
    const soft = backdrop(scene.screen);
    const itemFocus = new Map<string,number>();
    for (const panel of [...fleeting,...active]) if (panel.group === 'cgitem') {
      itemFocus.set(panel.id, surface(panel.key, 'cgitem', panel.id, !panel.end));
    }
    for (const cue of moves) if (cue.target && !cue.focusId) global[cue.target] = strength(cue.amount);
    local = retained;
    return { from, to:colorFilter(tone), filter, tint, soft, portraitSoft, itemFocus, backdropSoft, lenses };
  };
}
