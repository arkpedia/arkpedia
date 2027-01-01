// Optional measurements for the timing audit. Only numeric observations
// leave this module. Never retain the descriptor, resource names or artwork.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { bounds } from './story-particle-timing';
import { accumulated, record, type Source } from './story-particle-animators';
import type { ParticleProfile } from '../../lib/story/storyParticles';

type Parameter = Parameters<typeof bounds>[0];
type Color = { r:number; g:number; b:number; a:number };
type Gradient = Color & { min?:Color; max?:Color; stops?:(Color & { t:number })[] };
type Point = { t:number; v:number; x:number; y:number };
type System = {
  duration:number; delay?:number; looping:boolean; lifetime:Parameter;
  emission:{ enabled:boolean; rate:Parameter; bursts:{ t:number; count:number }[] };
  startSize:Parameter; startSpeed:Parameter; gravity:Parameter; startRotation:Parameter;
  rotOverLifeDegPerSec?:Parameter; renderMode:string; blend:string; maxParticles:number;
  startColor:Gradient; colorOverLife?:Gradient; tint?:number[];
  shape:{ unityType?:number; angleDeg?:number; radius?:number; arcDeg?:number; radiusThickness?:number;
    box?:number[]; posOffset?:number[]; rotDeg?:number; scale?:number[] };
  spawn3?:{ lin:number[]; rot:number[]; scale:number[]; unit:number; pos:number[] };
  cue?:{ dir3?:number[]; axes3?:number[][] };
  trail?:{ unitPx:number; lifetime:Parameter; widthOverTrail:Parameter; colorOverTrail?:Gradient };
  pos:number[]; pivot?:number[]; rot:number; zRel?:number;
  velocityOverLife?:{ curve?:Point[]; curveMin?:Point[] };
  velocityClamp?:{ magnitude:Parameter; dampen:number };
  noise?:{ strength:number; strengthY?:number; frequency:number };
  sizeOverLife?:Point[];
  stretch?:{ lengthScale:number; velocityScale:number };
};
const cache = '.cache/particles-measurements.json';
const round = (n:number) => Math.round(n * 10000) / 10000;
const vector = (v?:number[]) => v?.every(Number.isFinite) ? v.map(round) : undefined;
const range = (p?:Parameter) => p && ['range','const','curve','rangeCurve'].includes(p.mode)
  ? vector(bounds(p)) : undefined;
const rgba = (c:Color) => vector([c.r,c.g,c.b,c.a]);
const colors = (g?:Gradient) => {
  if (!g) return;
  if (Array.isArray(g.stops)) return g.stops.map(c => vector([c.t,c.r,c.g,c.b,c.a]));
  if (g.min && g.max) return [rgba(g.min),rgba(g.max)];
  return rgba(g);
};
// Sample a fixed number of points, never retain underlying keyframes.
function samples(curve:Point[] | undefined, fields:('x'|'y'|'v')[]) {
  if (!Array.isArray(curve) || !curve.length) return;
  return Array.from({ length:9 }, (_, i) => {
    const p = curve[Math.round((curve.length - 1) * i / 8)];
    return vector([p.t, ...fields.map(field => p[field])]);
  });
}

export function measure(s:System) {
  const shape = s.shape, vol = s.velocityOverLife, spawn = s.spawn3;
  const size = range(s.startSize), speed = range(s.startSpeed);
  const needDirection = !spawn && speed?.some(Boolean);
  const trail = size?.[1] === 0 && s.trail;
  return {
    size, speed, gravity:range(s.gravity),
    roll:range(s.startRotation), spin:range(s.rotOverLifeDegPerSec),
    color:colors(s.startColor), tint:vector(s.tint), fade:colors(s.colorOverLife),
    position:vector(s.pos), rotation:s.rot, pivot:vector(s.pivot), depth:s.zRel,
    shape:shape?.unityType, box:vector(shape?.box), scale:vector(shape?.scale),
    offset:vector(shape?.posOffset), shapeRotation:shape?.rotDeg, angle:shape?.angleDeg,
    radius:shape?.radius, arc:shape?.arcDeg, thickness:shape?.radiusThickness,
    axes:vector(spawn?.lin), orientation:vector(spawn?.rot), extent:vector(spawn?.scale),
    origin:vector(spawn?.pos), unit:spawn?.unit,
    forward:needDirection ? vector(s.cue?.dir3) ?? null : undefined,
    basis:needDirection ? vector(s.cue?.axes3?.flat()) : undefined,
    trail:size?.[1] !== 0 ? undefined : trail ? {
      unit:trail.unitPx, life:range(trail.lifetime), width:range(trail.widthOverTrail), color:colors(trail.colorOverTrail),
    } : null,
    velocity:samples(vol?.curve,['x','y']), velocityMin:samples(vol?.curveMin,['x','y']),
    clamp:range(s.velocityClamp?.magnitude), dampen:s.velocityClamp?.dampen,
    length:s.stretch?.lengthScale, stretch:s.stretch?.velocityScale, growth:samples(s.sizeOverLife,['v']),
    noise:s.noise && vector([s.noise.strength,s.noise.strengthY ?? s.noise.strength,s.noise.frequency]),
    additive:Number(s.blend === 'additive'), limit:s.maxParticles,
  };
}

// Verify the numeric survey and timing observations refer to the same
// ordered emitters. Resume interrupted runs without re-requesting a file.
export async function collect(effects:Record<string,{ resource:string; dir:string; systems:unknown[] }>) {
  const data = fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, 'utf8')) : {};
  const animations = accumulated();
  for (const [key, { resource, dir, systems }] of Object.entries(effects)) {
    if (Object.hasOwn(animations,key) && Object.hasOwn(data, key) && data[key].every((f:Facts) =>
      (f.axes || !f.speed?.some(Boolean) || 'forward' in f) && (f.size?.[1] !== 0 || 'trail' in f))) continue;
    assert(/^avg_[a-z0-9_']+$/.test(resource) && ['fx','background','image'].includes(dir));
    const name = resource.replaceAll("'", '%27');
    const url = 'https://assets.eltik.net/myrtle/en/spine/avg/effects/' + dir + '/' + name + '/' + name + '%5Bparticles%5D.json';
    await wait(300);
    const response = await fetch(url, {
      headers:{ Accept:'application/json' }, redirect:'error', signal:AbortSignal.timeout(20000),
    });
    assert(response.ok && response.headers.get('content-type')?.includes('application/json'), key);
    const json:{ anim:Source['anim']; systems:(System & Source['systems'][number])[] } = await response.json();
    assert.deepEqual(json.systems.map(s => ({
      duration:s.duration, delay:s.delay ?? 0, loop:s.looping, lifetime:bounds(s.lifetime),
      emits:s.emission.enabled, rate:bounds(s.emission.rate),
      bursts:s.emission.bursts.map(b => [b.t,b.count]),
    })), systems, key + ' timing changed');
    data[key] = json.systems.map(measure);
    record(animations,key,json);
    fs.writeFileSync(cache + '.tmp', JSON.stringify(data));
    fs.renameSync(cache + '.tmp', cache);
    console.log(Object.keys(animations).length, key, systems.length);
  }
}

export function measurements() {
  return JSON.parse(fs.readFileSync(cache, 'utf8')) as Record<string,ReturnType<typeof measure>[]>;
}

type Facts = ReturnType<typeof measure>;
const trim = (n:number) => Math.round(n * 1000) / 1000;
const nonzero = (v?:number[]) => v?.map(trim).some(Boolean) ? v.map(trim) : undefined;
const mean = (v:number[]) => v.reduce((sum, n) => sum + n, 0) / v.length;
const rows = (values?: (number[]|undefined)[]) => values?.filter((v):v is number[] => !!v) ?? [];
const color = (v:Facts['color']) => {
  if (!v?.length) return;
  if (typeof v[0] === 'number') return v as number[];
  const list = rows(v as number[][]).map(stop => stop.slice(-4));
  if (list.length) return [0,1,2,3].map(i => mean(list.map(stop => stop[i])));
};

/** Combine the base colour, material tint and sampled over-life gradient.
 * Preserve relative channel strengths when the HDR peak exceeds one.
 * Each stop carries its age and a packed 8-bit RGBA colour. */
function palette(facts:Facts) {
  const base = color(facts.color);
  if (!base) return;
  const tint = facts.tint ?? [1,1,1,1];
  const stops = rows(Array.isArray(facts.fade?.[0]) ? facts.fade as number[][] : [])
    .filter(stop => stop.length === 5);
  if (!stops.length) stops.push([0,...(color(facts.fade) ?? [1,1,1,1])]);
  return stops.flatMap(([age,...fade]) => {
    const c = base.map((value,i) => value * tint[i] * fade[i]);
    const peak = Math.max(1,c[0],c[1],c[2]);
    // A material can leave alpha at zero (e.g. birds). Without its shader
    // we retain the particle's own alpha track in the browser.
    if (tint[3] === 0) c[3] = base[3] * fade[3];
    const packed = c.reduce((rgba, n, i) => rgba * 256 +
      Math.round(Math.max(0, Math.min(1, n / (i === 3 ? 1 : peak))) * 255), 0);
    return [trim(age),packed];
  });
}

// Project the emitter's local basis into the XY plane. A box can span
// the camera's Z axis too (e.g. snow); keep all three projected vectors.
function geometry(f:Facts):ParticleProfile {
  const { axes, extent, orientation:r, shape } = f;
  const box = shape === 5 || shape === 15 || shape === 16;
  const cone = shape === 4 || shape === 8;
  const angle = box || shape == null ? 0 : cone ? f.angle ?? 0 : 90;
  if (!axes || !extent || !r) {
    const basis = f.basis ?? [1,0,0,0,1,0];
    const scale = f.scale ?? [1,1];
    const radius = f.radius ?? 0;
    return {
      box:box && f.box ? nonzero([f.box[0],0,0,f.box[1],0,0]) : undefined,
      disc:!box && shape != null ? nonzero([basis[0]*radius*scale[0], basis[1]*radius*scale[0],
        basis[3]*radius*scale[1], basis[4]*radius*scale[1],f.arc ?? 360,f.thickness ?? 1]) : undefined,
      axis:f.forward ? nonzero([f.forward[0],f.forward[1],angle]) : undefined,
    };
  }
  const p = [0,1,2].flatMap(i => [0,3].map(j =>
    (axes[j] * r[i] + axes[j+1] * r[i+3] + axes[j+2] * r[i+6]) / (f.unit || 100)));
  const spread = p.map((n,i) => n * extent[Math.floor(i/2)]);
  return {
    box:box ? nonzero(spread.map(n => n * (f.unit || 100) / 2)) : undefined,
    disc:!box && shape != null ? nonzero([...spread.slice(0,4).map(n => n * (f.radius ?? 0)), f.arc ?? 360, f.thickness ?? 1]) : undefined,
    axis:nonzero([p[4],p[5],angle]),
  };
}

/** Compact browser approximation. Rate, speed and size curves use sampled
 * bounds. Drift uses the mean projected velocity and growth uses samples. */
export function project(f:Facts):ParticleProfile {
  const speeds = (curve:Facts['velocity']) => {
    const list = rows(curve);
    return list.length ? [1,2].map(i => mean(list.map(v => v[i]))) : [];
  };
  const growth = rows(f.growth).filter((v,i,a) => !i || v[0] !== a[i-1][0]);
  const roll = f.roll?.map(n => n + (f.rotation ?? 0));
  const pos = f.position?.map((v,i) => v + (f.offset?.[i] ?? 0));
  const trail = f.trail;
  return {
    ...geometry(f), pos:nonzero(pos), speed:nonzero(f.speed), gravity:nonzero(f.gravity),
    drift:nonzero([...speeds(f.velocity), ...speeds(f.velocityMin)]),
    drag:f.dampen && f.clamp ? nonzero([mean(f.clamp),f.dampen]) : undefined,
    noise:nonzero(f.noise ?? undefined), size:f.size?.map(trim), stretch:f.length && trim(f.length),
    growth:growth.length ? growth.flat().map(trim) : undefined,
    roll:nonzero(roll), spin:nonzero(f.spin), tint:palette(trail?.color ? { ...f, fade:trail.color } : f),
    trail:trail?.width ? nonzero([mean(trail.width)*trail.unit, trail.life ? mean(trail.life) : 0]) : undefined,
    cap:f.limit > 0 && f.limit < 1000 ? f.limit : undefined, additive:f.additive || undefined,
  };
}
