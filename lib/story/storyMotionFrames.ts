import { clamp, type Motion } from './storyPicture';

// Amplitudes are bounded on narrow screens. The number of direction
// changes and the envelope come from each individual shake command.
export function shakeSpan(cue:Motion) {
  const total = cue.duration ?? .42;
  return total < 0 ? 1 : total;
}
export function shakeFrames(cue:Motion) {
  const span = shakeSpan(cue);
  const steps = clamp(Math.round(span * (cue.vibrato ?? 30)), 2, 720);
  const magnitude = (n = 3) => clamp(Math.abs(n), 0, 24) / 2;
  const x = magnitude(cue.x), y = magnitude(cue.y);
  const angle = clamp(cue.randomness ?? 90, 0, 180) * Math.PI / 180;
  const frames:Keyframe[] = [{ translate:'0 0' }];
  for (let i = 1; i < steps; i++) {
    const decay = cue.fadeout === false ? 1 : 1 - i / steps;
    const sign = i % 2 ? 1 : -1;
    // Castle-3 and Rockrock request a vertical stroke with no scatter.
    // A zero angle from the horizontal would erase the only active axis.
    const spread = !x && !angle ? Math.PI / 2 : Math.sin(i * 2.4) * angle;
    frames.push({ translate:sign * x * decay * Math.cos(spread) + 'px ' + sign * y * decay * Math.sin(spread) + 'px' });
  }
  frames.push({ translate:'0 0' });
  return frames;
}

// Unnamed jumps operate on the cast together. Keep the offset from the
// preceding jump during intervening blockers, even at zero jump power.
export function castJumpFrames(jumps:Motion[]) {
  const duration = jumps.reduce((end, cue) => Math.max(end, cue.start + (cue.duration ?? 0)), 0);
  const frames:Keyframe[] = [];
  if (duration <= 0) return { duration, frames };
  let x = 0, y = 0;
  for (const cue of jumps) {
    const count = clamp(Math.round(cue.times ?? 1), 1, 100);
    const time = Math.max(0, cue.duration ?? 0);
    for (let i = 0; i <= count * 2; i++) {
      const t = i / (count * 2);
      const offset = (cue.start + time * t) / duration;
      const dx = x + (cue.x ?? 0) * t;
      const dy = y + (cue.y ?? 0) * t + (i % 2 ? cue.power ?? 0 : 0);
      frames.push({ offset, translate:dx / 12.8 + '% ' + (-dy / 7.2) + '%' });
    }
    x += cue.x ?? 0;
    y += cue.y ?? 0;
  }
  return { duration, frames };
}
