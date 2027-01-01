/** Projection into the reader's 1280 × 720, Y-up effect plane. Ranges
 * describe sampled extrema. A missing measurement leaves the field unset. */
export interface ParticleProfile {
  pos?:number[];
  box?:number[];
  disc?:number[];
  axis?:number[];
  speed?:number[];
  gravity?:number[];
  drift?:number[];
  drag?:number[];
  noise?:number[];
  size?:number[];
  stretch?:number;
  trail?:number[];
  growth?:number[];
  roll?:number[];
  spin?:number[];
  tint?:number[];
  cap?:number;
  stop?:number;
  additive?:number;
}

// Seconds relative to the first emission. A positive span emits at the
// stated rate. Zero span releases a burst at one moment.
export type Emission = [start:number, span:number, low:number, high:number, period:number, amount:number, profile?:ParticleProfile];
type Schedules = Record<string, Emission[]>;
let pending:Promise<Schedules> | undefined;

/** Only the scene view requests this same-origin chunk. A failed transfer
 * leaves CSS treatments in place and the next cue can retry. */
export function loadParticleData() {
  return pending ??= import('./storyParticleEmissions.json').then(chunk => chunk.default as unknown as Schedules)
    .catch(():Schedules => { pending = undefined; return {}; });
}

export function emissions(schedules:Schedules, kind:string, name:string) {
  const key = kind + '/' + name;
  if (Object.hasOwn(schedules, key)) return schedules[key];
  if (Object.hasOwn(schedules, name)) return schedules[name];
  return [];
}

/** Skip dead particles, even after a long pause. Thin dense streams
 * uniformly in time and reserve space for sparse late arrivals. */
export function particleStreams(entries:Emission[], budget:number) {
  const source = entries.map(([start, span, low, high, period, amount, profile]) => {
    const window = span && !period ? Math.min(high, span) : high;
    const overlap = !span && period ? Math.ceil(high / period) : 1;
    const demand = Math.ceil(amount * (span ? window : overlap));
    const size = Math.min(demand, profile?.cap ?? demand);
    return { start, span, low, high, period, amount, profile, window, overlap, size };
  });
  const minimum = Number(source.length <= budget);
  const desired = source.reduce((sum, item) => sum + item.size - minimum, 0);
  const extra = Math.min(budget - minimum * source.length, desired);
  let assigned = 0, running = 0;
  return source.map(item => {
    running += item.size - minimum;
    const next = desired ? Math.round(running / desired * extra) : 0;
    const count = minimum + next - assigned;
    assigned = next;
    const spacing = item.span && count ? Math.max(1 / item.amount, item.window / count) : 0;
    return { ...item, count, spacing };
  }).filter(item => item.count);
}

/** A stable fraction from particle index + lane. Dropping a frame
 * never changes the random sequence of the next burst. */
export function variation(index:number, lane:number) {
  let value = Math.imul(index + 1, 0x9e3779b1) + Math.imul(lane + 1, 0x27d4eb2d);
  value = Math.imul(value ^ value >>> 16, 0x7feb352d);
  value = Math.imul(value ^ value >>> 15, 0x846ca68b);
  return ((value ^ value >>> 16) >>> 0) / 4294967296;
}

type Streams = ReturnType<typeof particleStreams>;
type Draw = (seed:number, progress:number, age:number, profile?:ParticleProfile) => void;

export function sampleParticles(streams:Streams, time:number, draw:Draw) {
  for (let k = 0; k < streams.length; ++k) {
    const { start, span, period, low, high, spacing, overlap, count, profile } = streams[k];
    const elapsed = time - start;
    if (elapsed < 0 || !period && elapsed >= span + high || profile?.stop != null && time >= profile.stop) continue;
    const last = spacing ? Math.floor(elapsed / spacing) : 0;
    const cycle = period ? Math.floor(elapsed / period) : 0;
    for (let n = 0; n < count; ++n) {
      // Stagger the slots across overlapping cycles of a burst. A
      // continuous looping stream has no idle gap at its cycle boundary.
      const step = spacing ? last - n : cycle - n % overlap;
      if (step < 0) continue;
      const born = step * (spacing || period);
      if (span && !period && born >= span) continue;
      const age = elapsed - born;
      const seed = k + 257 * (spacing ? step : step * count + n);
      const life = low + (high - low) * variation(seed, 0);
      if (age >= 0 && age < life) draw(seed, age / life, age, profile);
    }
  }
}

const radians = Math.PI / 180;
const mix = (a:number, b:number, t:number) => a + (b - a) * t;
const between = (v:number[] | undefined, t:number) => v ? mix(v[0], v[1], t) : 0;

/** Project an emitted particle into the Y-up reference frame. The drag
 * approximation decays velocity in excess of the observed limit. */
export function trajectory(f:ParticleProfile, seed:number, age:number) {
  const { pos, box, disc, axis, drift, drag, noise } = f;
  const u = variation(seed,1), v = variation(seed,2);
  let x = pos?.[0] ?? 0, y = pos?.[1] ?? 0;
  const phi = u * (disc?.[4] ?? 360) * radians;
  const dx = Math.cos(phi), dy = Math.sin(phi);
  if (box) {
    const w = 2 * variation(seed,3) - 1;
    x += (2*u-1)*box[0] + (2*v-1)*box[2] + w*box[4];
    y += (2*u-1)*box[1] + (2*v-1)*box[3] + w*box[5];
  } else if (disc) {
    const radius = 1 - disc[5] * (1 - Math.sqrt(v));
    x += radius * (dx*disc[0] + dy*disc[2]);
    y += radius * (dx*disc[1] + dy*disc[3]);
  }
  const angle = axis ? axis[2] * radians : 0;
  const speed = between(f.speed, variation(seed,4));
  const excess = drag ? Math.max(0, Math.abs(speed) - drag[0]) * Math.sign(speed) : 0;
  const damping = (drag?.[1] ?? 0) * 60;
  const travel = (speed - excess) * age + (damping ? excess * (1 - Math.exp(-damping * age)) / damping : 0);
  const tx = (axis?.[0] ?? 0) * Math.cos(angle) + dx * Math.sin(angle);
  const ty = (axis?.[1] ?? 0) * Math.cos(angle) + dy * Math.sin(angle);
  const gravity = between(f.gravity, variation(seed,5)) * 9.81;
  const scale = variation(seed,6);
  const vx = drift ? mix(drift[0],drift[2] ?? drift[0],scale) : 0;
  const vy = drift ? mix(drift[1],drift[3] ?? drift[1],scale) : 0;
  x += travel * tx + vx * age;
  y += travel * ty + (vy - gravity * age / 2) * age;
  if (noise) {
    const t = age * noise[2] * Math.PI * 2;
    x += noise[0] * (Math.sin(t + phi) - dy) / 4;
    y += noise[1] * (Math.cos(t + phi) - dx) / 4;
  }
  return { x, y, direction:Math.atan2(speed * ty + vy - gravity * age, speed * tx + vx) };
}

// Piecewise linear sampling of size or a channel of packed RGBA.
function sample(list:number[], t:number, shift?:number) {
  const value = (i:number) => shift == null ? list[i] : list[i] >>> shift & 255;
  for (let i = 2; i < list.length; i += 2) {
    if (t <= list[i]) {
      const progress = (t - list[i-2]) / (list[i] - list[i-2] || 1);
      return mix(value(i-1),value(i+1),Math.max(0, progress));
    }
  }
  return value(list.length-1);
}

export function appearance(f:ParticleProfile, seed:number, progress:number, age:number) {
  const { tint, growth } = f;
  const channel = (shift:number) => tint ? Math.round(sample(tint, progress, shift)) : 255;
  const size = between(f.size,variation(seed,7)) * (growth ? sample(growth, progress) : 1);
  const rotation = between(f.roll,variation(seed,8)) + age * between(f.spin,variation(seed,9));
  return { size, rotation:rotation*radians, alpha:channel(0)/255,
    red:channel(24), green:channel(16), blue:channel(8) };
}
