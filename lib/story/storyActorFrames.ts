import type { StoryDirection, StorySlot } from './nativeStory';
import type { Motion } from './storyPicture';
import type { PortraitTrack } from './storyStage';

const unit = (value:number) => Math.min(1, Math.max(0, value));
const span = (cue:Motion) => Math.max(0, cue.duration ?? .36);
const cycles = (cue:Motion) => Math.min(720, Math.max(1, Math.round(cue.times ?? 1)));
const progress = (at:number, start:number, duration:number) => duration > 0 ? unit((at - start) / duration) : Number(at >= start);
const lerp = (a:number, b:number, t:number) => a + (b - a) * t;
const push = (direction:StoryDirection, t:number) => {
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'down' ? -1 : 1;
  return horizontal ? [sign * t * 204.8, 0] : [0, sign * t * 115.2];
};

export const slotIndex = { l:-1, m:0, r:1 };
export const slotStep = 200;
// EN places adjacent slots 200 units apart. For example, main_13/22
// reveals the same man at left +460 and right +60. Project the whole
// coordinate so overlaid poses stay together at every viewport width.
// The outer interval fits a third speaker. Travel past it and vertical
// placement use the 1920 × 1080 camera frame. Temporary shakes and exits
// use the separate 1280 × 720 motion frame.
export function actorPosition(slot:StorySlot, x:number, y:number, dx = 0, dy = 0) {
  const home = slotIndex[slot];
  const position = home + x / slotStep;
  const inner = Math.min(1, Math.max(-1, position));
  const outer = Math.min(1, Math.max(-1, position - inner));
  const travel = (position - inner - outer) * slotStep / 19.2 + dx / 12.8;
  const horizontal = inner === home && !outer ? travel + '%'
    : 'calc(' + (inner - home) + ' * var(--slot-spacing) + ' + outer + ' * var(--slot-edge) + ' + travel + '%)';
  return horizontal + ' ' + (-y / 10.8 - dy / 7.2) + '%';
}
export function actorOrigin(slot:StorySlot, zoom?:Motion) {
  // Zoom around the named actor. A vertical pivot moves from the centre
  // toward the face on a portrait extending below the camera window.
  const [x,y] = zoom?.pivot ?? [.5,.5];
  const origin = slot === 'm' ? x * 100 + '%' : 'calc(' + x * 100 + '% + ' + slotIndex[slot] + ' * var(--slot-spacing))';
  // Scaling by z multiplies a layout shift by z and an origin shift by
  // 1-z. Compensate fully at 2× and above, easing in below that point.
  const scale = zoom?.zoom ?? 1;
  const correction = scale > 1 ? Math.min(2, scale / (scale - 1)) : 0;
  return origin + ' calc(' + (50 - (y - .5) * 200) + '% - ' + correction + ' * var(--zoom-shift, 0%))';
}

/** Sample only source boundaries and shake/jump extrema. A new endpoint
 * replaces that channel alone, so a shake need not interrupt a slide,
 * zoom or independent alpha ramp. No frame-by-frame React updates. */
export function portraitFrames(track:PortraitTrack) {
  const { initial, start, entrance, actions, end, departure = 0 } = track;
  const times = new Set([start, start + entrance]);
  if (end != null) { times.add(end); times.add(end - departure); }
  for (const cue of actions) {
    const duration = span(cue);
    // An explicit new origin (including a zero-second placement) is a
    // step at this cue. Do not tween across the preceding wait.
    if (cue.start > start) times.add(cue.start - .000001);
    times.add(cue.start);
    times.add(cue.start + duration);
    if (cue.opacityTime != null) times.add(cue.start + cue.opacityTime);
    // Both endpoints are at rest. A single shake still needs a midpoint.
    const count = cue.action === 'shake' ? Math.max(2, cycles(cue)) : cue.action === 'jump' ? cycles(cue) * 2 : cue.ease ? 16 : 1;
    for (let i = 1; i < count; i++) times.add(cue.start + duration * i / count);
  }
  const until = end ?? Math.max(...times);
  const duration = Math.max(0, until - start);
  const repeat = !end && actions.some(cue => cue.repeat);
  if (!duration && !start) return;
  const frames:Keyframe[] = [];
  if (start) frames.push({ offset:0, opacity:0 });
  for (const at of [...times].sort((a,b) => a - b)) {
    if (at < start || at > until) continue;
    let { x, y, opacity } = initial;
    let zoom = initial.zoom?.zoom ?? 1, origin = actorOrigin(track.slot, initial.zoom);
    let dx = 0, dy = 0;
    for (const cue of actions) {
      if (at < cue.start) continue;
      const t = progress(at, cue.start, span(cue));
      const k = cue.ease === 'outquad' ? 1 - (1 - t) ** 2 : t;
      if (cue.xFrom != null) x = lerp(cue.xFrom, cue.x ?? 0, k);
      if (cue.yFrom != null) y = lerp(cue.yFrom, cue.y ?? 0, k);
      if (cue.opacityFrom != null) {
        opacity = lerp(cue.opacityFrom, cue.opacity ?? 1, cue.opacityTime == null ? k : progress(at, cue.start, cue.opacityTime));
      }
      if (cue.action === 'zoom') {
        origin = actorOrigin(track.slot, cue);
        zoom = lerp(cue.zoomFrom ?? 1, cue.zoom ?? 1, k);
      }
      if (cue.action === 'exit') {
        const [u,v] = push(cue.exit ?? 'down', t);
        dx += u; dy += v; opacity *= 1 - t;
      }
      if (cue.action === 'jump' && t > 0 && t < 1) dy += (cue.power ?? 8) * Math.abs(Math.sin(cycles(cue) * Math.PI * t));
      if (cue.action === 'shake' && t > 0 && t < 1) {
        // Vary the angle deterministically so replay and scrubbing agree.
        const step = Math.round(t * cycles(cue));
        const angle = Math.sin(step * 2.4) * (cue.randomness ?? 90) * Math.PI / 180;
        const distance = (step % 2 ? 1 : -1) * (cue.power ?? 8) * (1 - t);
        dx += distance * Math.cos(angle); dy += distance * Math.sin(angle);
      }
    }
    const enter = progress(at, start, entrance);
    opacity *= enter;
    if (track.enter) {
      const [u,v] = push(track.enter, 1 - enter);
      dx += u; dy += v;
    }
    if (end != null && departure > 0) {
      const leave = progress(at, end - departure, departure);
      opacity *= 1 - leave;
      if (track.exit && !actions.some(c => c.action === 'exit')) {
        const [u,v] = push(track.exit, leave);
        dx += u; dy += v;
      }
    }
    const offset = duration ? unit((at - start) / duration) : 1;
    frames.push({ offset:start ? Math.max(.000001, offset) : offset, translate:actorPosition(track.slot, x, y, dx, dy),
      opacity:unit(opacity), scale:String(zoom), transformOrigin:origin });
  }
  return { frames, duration, repeat };
}
