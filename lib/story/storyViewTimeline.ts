import type { StoryMotionCue } from './nativeStory';

const ease:Record<NonNullable<StoryMotionCue['ease']>, string> = {
  linear:'linear', insine:'cubic-bezier(.12,0,.39,0)', outsine:'cubic-bezier(.61,1,.88,1)',
  // Equal x spacing makes the cubic trace 1 - (1 - t)^2, shared by a
  // camera and its independently moving CG items (act51side/2).
  inoutsine:'cubic-bezier(.37,0,.63,1)', outquad:'cubic-bezier(.333333,.666667,.666667,1)', inoutquad:'cubic-bezier(.45,0,.55,1)',
  outcubic:'cubic-bezier(.33,1,.68,1)', inoutcubic:'cubic-bezier(.65,0,.35,1)',
  inquart:'cubic-bezier(.5,0,.75,0)', inoutquart:'cubic-bezier(.76,0,.24,1)',
  outquint:'cubic-bezier(.22,1,.36,1)', inoutquint:'cubic-bezier(.83,0,.17,1)',
  inexpo:'cubic-bezier(.7,0,.84,0)', incirc:'cubic-bezier(.55,0,1,.45)', outcirc:'cubic-bezier(0,.55,.45,1)',
  outback:'cubic-bezier(.34,1.56,.64,1)', outbounce:'linear(0,.25 18%,1 36%,.75 55%,1 73%,.94 82%,1 91%,.98 95%,1)',
  inoutbounce:'linear(0,.03,.01,.12,.02,.5,.98,.88,.99,.97,1)', outflash:'linear(0,1,.65,1)',
};
export const easing = (cue?:Pick<StoryMotionCue, 'ease'>) => cue?.ease ? ease[cue.ease] : undefined;

// One track per independently changing property. Its timestamps are
// absolute on this turn's cue clock. Explicit starts can jump, while
// omitted starts inherit the position reached at the interruption.
type State = Record<string,number>;
export type ViewChange<T extends State> = {
  start:number; duration:number; easing?:string; from?:Partial<T>; to:Partial<T>;
};
type Span<T extends State> = {
  start:number; duration:number; easing:string; from:T; to:T;
};
export type ViewTimeline<T extends State> = {
  start:number; duration:number; initial:T; final:T; spans:Span<T>[];
};

// A negative end delay cuts off an animation without changing the speed
// of the portion before a passing exposure disappears. Timelines use
// seconds, while the Web Animations API takes milliseconds.
export function viewEndDelay(track:{ start:number; duration:number }, until?:number) {
  return until == null ? 0 : Math.min(0, Math.round((until - track.start - track.duration) * 1000));
}

const cubic = (a:number, b:number, t:number) =>
  3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
const mix = (a:number, b:number, t:number) => a + (b - a) * t;

// CSS normally performs the interpolation. When another command cuts
// a curve short, evaluate the same easing at the actual interruption.
function fraction(curve:string, t:number) {
  if (t <= 0 || t >= 1 || curve === 'linear') return t;
  if (curve.startsWith('linear(')) {
    const points = curve.slice(7, -1).split(',');
    let x = 0, y = +points[0];
    for (let i = 1; i < points.length; i++) {
      const [value, percent] = points[i].split(' ');
      const right = percent ? parseFloat(percent) / 100 : i / (points.length - 1);
      if (t <= right) return mix(y, +value, (t - x) / (right - x));
      x = right;
      y = +value;
    }
    return y;
  }
  const [x1,y1,x2,y2] = curve === 'ease-out' ? [0,0,.58,1] : curve.slice(13,-1).split(',').map(Number);
  let low = 0, high = 1;
  for (let i = 0; i < 22; i++) {
    const mid = (low + high) / 2;
    if (cubic(x1, x2, mid) < t) low = mid;
    else high = mid;
  }
  return cubic(y1, y2, (low + high) / 2);
}

function sample<T extends State>(span:Span<T>, time:number):T {
  if (time >= span.start + span.duration) return span.to;
  if (time <= span.start) return span.from;
  const t = fraction(span.easing, (time - span.start) / span.duration);
  return Object.fromEntries(Object.keys(span.from).map(k => [k, mix(span.from[k], span.to[k], t)])) as T;
}

export function viewTimeline<T extends State>(initial:T, changes:ViewChange<T>[]):ViewTimeline<T> | undefined {
  if (!changes.length) return;
  const spans:Span<T>[] = [];
  for (const change of [...changes].sort((a,b) => a.start - b.start)) {
    const last = spans.at(-1);
    const before = !last ? initial : change.start === last.start ? last.to : sample(last, change.start);
    const from = { ...before, ...change.from };
    spans.push({ start:change.start, duration:Math.max(0, change.duration), easing:change.easing ?? 'ease-out',
      from, to:{ ...from, ...change.to } });
  }
  const first = spans[0];
  // Backwards fill shows a tween's starting keyframe before its delay.
  // A later explicit jump needs a distinct hold at the inherited value.
  const cut = !first.duration || Object.keys(initial).some(k => initial[k] !== first.from[k]);
  const start = cut ? 0 : first.start;
  const last = spans.at(-1)!;
  const duration = Math.max(0, last.start + last.duration - start);
  return { initial, final:last.to, start, duration:Math.round(duration * 1e6) / 1e6, spans };
}

/** One browser animation per track. Duplicate offsets retain instantaneous
 * cuts and the space between two cues holds the previous destination.
 * Full segments keep their native CSS easing. Only a curve interrupted
 * partway through needs a short series of intermediate samples. */
export function viewKeyframes<T extends State>(timeline:ViewTimeline<T>, paint:(value:T)=>Keyframe):Keyframe[] {
  const { start, duration, spans, final } = timeline;
  const first = spans[0];
  if (!duration) return [
    { ...paint(first.from), offset:0 },
    { ...paint(final), offset:1 },
  ];
  const frames:Keyframe[] = [];
  const append = (at:number, value:T, easing = 'linear') => {
    const offset = Math.max(0, Math.min(1, (at - start) / duration));
    frames.push({ ...paint(value), easing, offset });
  };
  if (first.start > start) {
    append(start, timeline.initial);
    append(first.start, timeline.initial);
  }
  for (const [i, span] of spans.entries()) {
    const end = span.start + span.duration;
    const next = spans[i + 1]?.start ?? end;
    const until = Math.min(end, next);
    const clipped = end > until && until > span.start && span.easing !== 'linear';
    if (span.duration) {
      append(span.start, span.from, clipped ? 'linear' : span.easing);
      if (clipped) for (let j = 1; j < 32; j++) {
        const at = mix(span.start, until, j / 32);
        append(at, sample(span, at));
      }
    }
    const value = sample(span, until);
    append(until, value);
    if (next > until) append(next, value);
  }
  return frames;
}
