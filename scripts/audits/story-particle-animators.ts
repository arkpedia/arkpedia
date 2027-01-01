// Scalar observations from the approved effect metadata. Do not retain
// artwork, asset paths, clips, keys, segment coefficients or shader code.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { EffectPhase } from '../../lib/story/storyMotifs';

type Channel = number[][];
type Track = { prop:string; key?:string; at?:number; node?:number; segs?:Channel[] };
type Clip = { length:number; loop:boolean; tracks:Track[] };
type Transition = {
  to:number; duration:number; offset:number;
  hasExit:boolean; exitTime:number; fixed:boolean;
  conds:{ mode:number; threshold:number }[];
};
type State = { clip:number | null; loop:boolean; speed:number; transitions:Transition[] };
type Controller = { enabled:boolean; node:number; default:number; any:Transition[]; states:State[] };
type Node = { active:boolean; parent:number | null };
export type Source = {
  systems:{ node?:number }[];
  anim?:{ animators:Controller[]; nodes:Node[]; clips:Clip[] };
};
const cache = '.cache/particles-animators.json';
const round = (n:number) => Math.round(n*1e4)/1e4;

/** Project each cubic segment onto its interval. Very negative times are
 * the constant lead-in sentinel. Never evaluate that sentinel as a cubic. */
export function extrema(segments:Channel, duration:number) {
  let low = Infinity, high = -Infinity, peak = 0, trough = 0, first = 0, last = 0;
  const include = (v:number,t:number) => {
    assert(Number.isFinite(v) && Number.isFinite(t));
    if (v < low) { low = v; trough = t; }
    if (v > high) { high = v; peak = t; }
    if (!t) first = v;
    if (t === duration) last = v;
  };
  for (const [i,[start,a,b,c,d]] of segments.entries()) {
    const stop = Math.min(duration,segments[i+1]?.[0] ?? duration);
    if (stop < 0 || start > duration || (stop === 0 && start < 0)) continue;
    assert(stop >= start && [start,a,b,c,d].every(Number.isFinite));
    const at = (u:number) => ((a*u + b)*u + c)*u + d;
    const left = Math.max(start,0);
    include(start < -1e20 ? d : at(left-start),left);
    include(start < -1e20 ? d : at(stop-start),stop);
    const det = b*b-3*a*c;
    if (det < 0 || start < -1e20) continue;
    const roots = a ? [(-b-Math.sqrt(det))/(3*a),(-b+Math.sqrt(det))/(3*a)] : b ? [-c/(2*b)] : [];
    for (const u of roots) if (u+start > left && u+start < stop) include(at(u),u+start);
  }
  if (low <= high) return { low:round(low), high:round(high), atLow:round(trough), atHigh:round(peak),
    first:round(first), last:round(last) };
}

function activity(node:number | undefined, nodes:Node[], tracks:Track[], duration:number) {
  if (node == null || !nodes[node]) return;
  let start = 0, stop = duration;
  let enabled = true, held = true;
  for (let id:number | null = node, n = 0; id != null && nodes[id]; id = nodes[id].parent) {
    assert(++n <= nodes.length, 'Cyclic effect hierarchy');
    const curve = tracks.find(t => t.prop === 'active' && t.node === id)?.segs?.[0];
    if (!curve?.length) {
      // The story command activates the effect root. Some templates
      // (073 smoke) are stored with that root off and every child on.
      // Inactive descendants, including their children, stay dormant.
      if (!nodes[id].active && nodes[id].parent != null) enabled = false;
      continue;
    }
    const windows = curve.flatMap(([t,,,,v],i) => {
      const a = Math.max(0,t), b = Math.min(duration,curve[i+1]?.[0] ?? duration);
      return v >= .5 && b > a ? [[a,b]] : [];
    });
    if (!windows.length) enabled = false;
    else {
      start = Math.max(start,windows[0][0]);
      stop = Math.min(stop,windows.at(-1)![1]);
    }
    if (curve.at(-1)![4] < .5) held = false;
  }
  return { enabled:enabled && stop > start, start:round(start), stop:round(stop), held:held && enabled };
}

function summarize(clip:Clip) {
  const ranges:Record<string, NonNullable<ReturnType<typeof extrema>>> = {};
  const counts:Record<string,number> = {};
  for (const track of clip.tracks) {
    const property = ['euler','active','scale','pos','rot'].includes(track.prop) ? track.prop :
      track.prop !== 'mat' ? 'unknown' : /color|tint/i.test(track.key ?? '') ? 'color' :
      /alpha|opacity/i.test(track.key ?? '') ? 'alpha' : 'other';
    counts[property] = (counts[property] ?? 0)+1;
    if (property === 'other' || property === 'unknown') continue;
    for (const [i,curve] of (track.segs ?? []).entries()) {
      const range = extrema(curve,clip.length);
      if (!range) continue;
      const key = property + (track.prop === 'mat' ? track.at ?? i : i);
      const prior = ranges[key];
      // Keep the most dynamic layer per channel, not individual tracks.
      if (!prior || range.high-range.low > prior.high-prior.low) ranges[key] = range;
    }
  }
  return { length:round(clip.length), loop:clip.loop, tracks:clip.tracks.length, counts, ranges };
}

function transition(t:Transition) {
  return { to:t.to, time:t.exitTime, timed:t.hasExit, duration:t.duration,
    fixed:t.fixed, offset:t.offset, conditions:t.conds.length };
}

export function observeAnimation({ anim, systems }:Source) {
  if (!anim) return {};
  const { animators, clips, nodes } = anim;
  const controls = animators.map(a => ({
    enabled:a.enabled, active:activity(a.node,nodes,[],1)?.enabled, entry:a.default, any:a.any.map(transition),
    states:a.states.map(s => ({ clip:s.clip, loop:s.loop, speed:s.speed, transitions:s.transitions.map(transition) })),
  }));
  const index = controls.findIndex(c => c.enabled && c.active);
  const current = controls[index];
  const clip = clips[current?.states[current?.entry]?.clip ?? -1];
  const gates = systems.flatMap((system,systemIndex) => {
    // A static hierarchy can have dormant branches too. A positive
    // inspection span is needed to evaluate a zero-duration entry pose.
    const gate = activity(system.node,nodes,clip?.tracks ?? [],clip?.length || 1);
    return gate && (!gate.enabled || !gate.held || gate.start > 0) ? [{ index,systemIndex,...gate }] : [];
  });
  return { controls, summaries:clips.map(summarize), gates,
    assigned:systems.filter(s => s.node != null && !!nodes[s.node]).length };
}

export type Measurements = Record<string,ReturnType<typeof observeAnimation>>;
export function observations():Measurements {
  return JSON.parse(fs.readFileSync(cache,'utf8'));
}
export function record(data:Measurements, key:string, source:Source) {
  data[key] = observeAnimation(source);
  fs.writeFileSync(cache+'.tmp',JSON.stringify(data));
  fs.renameSync(cache+'.tmp',cache);
}
export function accumulated():Measurements { return fs.existsSync(cache) ? observations() : {}; }

/** Entry starts at the enabled controller's default. Follow unconditional
 * transitions only. A conditional destination is a possible exit on clear,
 * never an automatic second half of a blink, mask, or looping layer. */
export function effectPhase(facts:Measurements[string], name:string):EffectPhase | undefined {
  const c = facts.controls?.find(controller => controller.enabled && controller.active);
  const phase:EffectPhase = {};
  // The six picture-tube cues and the two screen panels are removed by
  // script, without a controller. These are holds, not measured loops.
  if (name === 'eb_picturetube' || name === 'ib_screendistortion') phase.hold = true;
  if (c) {
    const state = c.states[c.entry];
    const clip = facts.summaries?.[state?.clip ?? -1];
    const speed = state?.speed;
    if (!clip || !speed) return;
    phase.entry = round(clip.length / Math.abs(speed));
    const visited = new Set<number>();
    let which = c.entry, from = 0;
    while (!visited.has(which)) {
      visited.add(which);
      const current = c.states[which];
      const segment = facts.summaries?.[current?.clip ?? -1];
      if (!segment || !current.speed) break;
      const length = segment.length/Math.abs(current.speed);
      const next = current.transitions.find(t => !t.conditions);
      if (next) {
        const overlap = next.duration * (next.fixed ? 1 : length);
        from += (next.timed ? length * next.time : 0);
        phase.entry = round(from + overlap);
        which = next.to;
        continue;
      }
      if (current.loop && length) phase.cycle = round(length);
      if (!current.loop && from > 0) phase.entry = round(Math.max(phase.entry,from+length));
      const exit = current.transitions.find(t => t.conditions > 0);
      if (exit) {
        const nextState = c.states[exit.to];
        const release = facts.summaries?.[nextState?.clip ?? -1];
        if (release?.length && nextState.speed && (!nextState.loop || nextState.transitions.some(t => !t.conditions))) {
          phase.release = round(release.length / Math.abs(nextState.speed));
        }
        if (!length && !current.loop) phase.hold = true;
      }
      break;
    }
    const { color0:r, color1:g, color2:b, color3:a, euler2:roll, scale1:scale, pos0:x, pos1:y } = clip.ranges;
    if (a && a.high > a.low) {
      phase.alpha = [a.first,a.high,a.last,round(a.atHigh/Math.abs(speed))];
    }
    if (roll && roll.first !== roll.last) phase.turn = round(roll.last - roll.first);
    if (scale && scale.high > scale.low) phase.scale = [scale.first,scale.high,scale.last,round(scale.atHigh/Math.abs(speed))];
    if (x && y && (x.last !== x.first || y.last !== y.first)) phase.travel = [x.first,y.first,x.last,y.last];
    if (r && g && b) phase.tint = [r.high,g.high,b.high].map(n => Math.round(Math.max(0, Math.min(1,n))*255));
    // The closed aperture and the lit pair each stay visible until the
    // matching inverse command. Neither has a default state transition.
    if (name === 'eb_073_blink_02' || name === 'eb_wlfmster_eye_01') phase.hold = true;
  }
  return Object.keys(phase).length ? phase : undefined;
}

/** Gate a particle system by its node and all ancestor nodes. A source
 * activation delay is independent of the emitter's local start delay. */
export function systemWindow(facts:Measurements[string], index:number) {
  const gate = facts.gates?.find(g => g.systemIndex === index);
  if (!gate) return;
  if (!gate.enabled || gate.index < 0) return { enabled:false };
  const c = facts.controls![gate.index];
  const speed = Math.abs(c.states[c.entry].speed);
  if (!speed) return { enabled:false };
  return { enabled:true, start:round(gate.start/speed), stop:gate.held ? undefined : round(gate.stop/speed) };
}
