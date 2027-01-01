import { prepareStoryMask, storyMaterialPlan, type StoryMaterial } from './storyPanelMaterials';
import type { StorySampler } from './storyPanelSampler';
import { particleStreams, sampleParticles, trajectory, variation, type Emission, type ParticleProfile } from './storyParticles';

type Key = { time:number; value:number };
type Curve = { minMaxState:number; scalar:number; minScalar:number; minCurve?:{m_Curve:Key[]}; maxCurve?:{m_Curve:Key[]} };
type Color = { r:number; g:number; b:number; a:number };
type Stops = Record<string,number | Color>;
type Gradient = { minMaxState:number; minColor:Color; maxColor:Color; maxGradient:Stops; minGradient:Stops };
type Vec = { x:number; y:number; z:number };
type Burst = { time:number; countCurve:Curve; cycleCount:number; repeatInterval:number; probability:number };
type Axes = { x:Curve; y:Curve };
export interface StoryEmitter {
  system:{
    lengthInSec:number; looping:boolean; startDelay:Curve; simulationSpeed:number; prewarm:boolean;
    InitialModule:{ startLifetime:Curve; startSpeed:Curve; startSize:Curve; startSizeY:Curve; size3D:boolean;
      startRotation:Curve; startColor:Gradient; maxNumParticles:number; gravityModifier:Curve };
    EmissionModule?:{ enabled:boolean; rateOverTime:Curve; m_Bursts:Burst[] };
    ShapeModule?:{ type:number; angle:number; m_Scale:Vec; m_Position:Vec; m_Rotation:Vec;
      radius:{value:number}; arc:{value:number}; radiusThickness:number };
    VelocityModule?:Axes; ForceModule?:Axes;
    NoiseModule?:{ strength:Curve; strengthY:Curve; separateAxes:boolean; frequency:number };
    ClampVelocityModule?:{ magnitude:Curve; dampen:number };
    SizeModule?:{ curve:Curve; separateAxes:boolean; y:Curve };
    RotationModule?:{ curve:Curve };
    ColorModule?:{ gradient:Gradient };
    UVModule?:{ tilesX:number; tilesY:number; cycles:number; frameOverTime:Curve; startFrame:Curve;
      animationType:number; rowIndex:number; rowMode:number };
  };
  renderer:{ m_Enabled:boolean; m_RenderMode:number; m_LengthScale:number; m_Pivot:Vec };
  material?:StoryMaterial;
  ui?:{ scale:number[]; color:number[]; enabled:boolean };
}

const bounded = (x:number, low = 0, high = 1) => Number.isFinite(x) ? Math.min(high,Math.max(low,x)) : low;
const mix = (a:number,b:number,t:number) => a+(b-a)*t;

/** The optional, local UI export uses min/max curves and separate alpha
 * stops. Only read their numeric keys, with a fixed CPU budget. */
function value(c:Curve | undefined, t:number, random:number) {
  if (!c) return 0;
  const at = (keys?:Key[]) => {
    if (!Array.isArray(keys) || !keys.length) return 1;
    let a = keys[0];
    for (let i=1; i<Math.min(64,keys.length); i++) {
      const b = keys[i];
      if (t <= b.time) return mix(a.value,b.value,bounded((t-a.time)/(b.time-a.time || 1)));
      a = b;
    }
    return a.value;
  };
  const v = c.minMaxState === 3 ? mix(c.minScalar,c.scalar,random)
    : c.minMaxState === 2 ? c.scalar * mix(at(c.minCurve?.m_Curve),at(c.maxCurve?.m_Curve),random)
    : c.minMaxState === 1 ? c.scalar * at(c.maxCurve?.m_Curve) : c.scalar;
  return bounded(v,-1e4,1e4);
}

function channel(g:Gradient | undefined, key:keyof Color, age:number, random:number) {
  if (!g) return 1;
  const at = (gradient:Stops, t:number) => {
    const alpha = key === 'a', time = alpha ? 'atime' : 'ctime';
    const n = bounded(Number(gradient?.[alpha ? 'm_NumAlphaKeys' : 'm_NumColorKeys']),0,8);
    if (!n) return 1;
    let a = (gradient.key0 as Color)[key], from = Number(gradient[time+'0']);
    for (let i=1; i<n; i++) {
      const b = (gradient['key'+i] as Color)[key], to = Number(gradient[time+i]);
      if (t*65535 <= to) return mix(a,b,bounded((t*65535-from)/(to-from || 1)));
      a = b;
      from = to;
    }
    return a;
  };
  if (g.minMaxState === 4) return at(g.maxGradient,random);
  if (g.minMaxState === 3) return mix(at(g.minGradient,age),at(g.maxGradient,age),random);
  if (g.minMaxState === 2) return mix(g.minColor[key],g.maxColor[key],random);
  return g.minMaxState === 1 ? at(g.maxGradient,age) : g.maxColor[key];
}

function panelStreams(system:StoryEmitter['system']) {
  const { InitialModule:init, EmissionModule:emit, ShapeModule:shape, VelocityModule:velocity,
    NoiseModule:noise, ClampVelocityModule:drag } = system;
  const range = (curve:Curve) => [value(curve,.5,0),value(curve,.5,1)];
  const [low,high] = range(init.startLifetime).sort((a,b) => a-b);
  const duration = bounded(system.lengthInSec,.001,600);
  const limit = bounded(Math.floor(init.maxNumParticles),0,32);
  if (!limit || !emit?.enabled || high <= 0) return [];
  const p:ParticleProfile = { speed:range(init.startSpeed), gravity:range(init.gravityModifier) };
  if (velocity) p.drift = [value(velocity.x,.5,0),value(velocity.y,.5,0),value(velocity.x,.5,1),value(velocity.y,.5,1)];
  if (noise) p.noise = [value(noise.strength,.5,.5),value(noise.separateAxes ? noise.strengthY : noise.strength,.5,.5),noise.frequency];
  if (drag) p.drag = [value(drag.magnitude,.5,.5),drag.dampen];
  if (shape) {
    const { m_Scale:s, m_Position:pos, m_Rotation:rot, type } = shape;
    const rad = Math.PI/180, rx = rot.x*rad, ry = rot.y*rad;
    p.pos = [pos.x,pos.y];
    p.axis = [Math.sin(ry)*Math.cos(rx),-Math.sin(rx),type === 4 || type === 8 ? shape.angle : 0];
    if (type === 5 || type === 15) p.box = [s.x/2,0,0,s.y/2,0,0];
    else {
      const r = shape.radius?.value ?? 0;
      p.disc = [s.x*r,0,0,s.y*r,shape.arc?.value ?? 360,shape.radiusThickness ?? 1];
      if (type !== 4 && type !== 8) p.axis = [0,0,90];
    }
  }
  const entries:Emission[] = [];
  const add = (time:number,span:number,amount:number) => {
    if (amount > 0) entries.push([time,span,Math.max(0,low),high,system.looping ? duration : 0,amount,p]);
  };
  add(0,duration,value(emit.rateOverTime,.5,.5));
  if (Array.isArray(emit.m_Bursts)) for (const burst of emit.m_Bursts.slice(0,32)) {
    for (let i=0; i<bounded(burst.cycleCount,1,16) && entries.length < 48; ++i) {
      const time = burst.time+i*burst.repeatInterval;
      if (time >= 0 && time <= duration && variation(i,10) < burst.probability) {
        add(time,0,Math.round(value(burst.countCurve,.5,variation(i,11))));
      }
    }
  }
  return particleStreams(entries,limit);
}

/** Resolve the tint once per palette sample, never once per particle.
 * The supplied smoke and sand atlases have white silhouettes that need
 * the particle colour and weight map to produce the authored dark dust. */
function emitterSheet(image:ImageBitmap, material:StoryMaterial, images:Map<number,ImageBitmap>, sampler?:StorySampler) {
  const plan = storyMaterialPlan(material);
  const budget = { pixels:256*512 };
  const prepare = () => plan.masks.flatMap(mask => {
    const map = images.get(mask.texture.tex);
    const paint = map && prepareStoryMask(mask, map, budget);
    return paint ? [paint] : [];
  });
  let masks:ReturnType<typeof prepare>|undefined;
  const palette = new Map<number, { ctx:CanvasRenderingContext2D; time:number }>();
  return (key:number, rgb:() => number[], seconds:number, compact:boolean) => {
    // Keep multi-sprite atlases and stills sharp. Only the changing
    // single-sprite palette follows the moving canvas's quality tier.
    const limit = compact && plan.moving ? 128 : 256;
    const w = Math.min(image.width,limit), h = Math.min(image.height,limit);
    let slot = palette.get(key);
    const time = plan.moving ? Math.floor(seconds*24) : 0;
    if (slot?.time === time && slot.ctx.canvas.width === w && slot.ctx.canvas.height === h) return slot.ctx.canvas;
    if (!slot) {
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return image;
      slot = { ctx, time };
      palette.set(key,slot);
    }
    const { ctx } = slot;
    if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
      ctx.canvas.width = w;
      ctx.canvas.height = h;
    }
    slot.time = time;
    const tint = rgb();
    const sampled = plan.sampler ? sampler?.sheet(material,plan,Math.min(image.width,256),Math.min(image.height,256),time/24) : undefined;
    if (!sampled && plan.sampler && sampler?.draw(ctx,{ material, plan, seconds:time/24, rgb:tint,
      tint:tint.map(v => v*(material.floats?._Intensity ?? material.floats?._MainIntensity ?? 1)) })) return ctx.canvas;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(sampled ?? image, 0, 0, w, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgb(' + tint.map(n => Math.round(n*255)).join(',') + ')';
    ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(sampled ?? image, 0, 0, w, h);
    if (!sampled) for (const mask of masks ??= prepare()) mask(ctx,w,h,tint,time/24);
    return ctx.canvas;
  };
}

/** The timeline supplies local Y-up pivot coordinates and owns the bitmap
 * lifetime. UI overrides replace disabled world-space particle renderers.
 * No shader, script, path or URL in an export is executed. */
export function createStoryEmitter(info:StoryEmitter, images:Map<number,ImageBitmap>, sampler?:StorySampler) {
  const { system:s, renderer, material, ui } = info;
  const streams = (ui?.enabled ?? renderer.m_Enabled) && renderer.m_RenderMode !== 5 ? panelStreams(s) : [];
  const { InitialModule:init, UVModule:uv, SizeModule:size, ForceModule:force } = s;
  const texture = material?.textures;
  const ref = texture?._MainTex ?? texture?._ParticleTex ?? texture?._BaseTex;
  const image = ref && images.get(ref.tex);
  let sheet:ReturnType<typeof emitterSheet> | undefined;
  const tint = material?.colors?._TintColor ?? material?.colors?._MainColor ?? material?.colors?._Color;
  const opacityScale = bounded(material?.floats?._Opacity ?? 1);
  const delay = value(s.startDelay,0,.5);
  const prewarm = s.prewarm && s.looping ? bounded(s.lengthInSec,0,600) : 0;
  const columns = bounded(Math.floor(uv?.tilesX ?? 1),1,64);
  const rows = bounded(Math.floor(uv?.tilesY ?? 1),1,64);
  let closed = false;

  function draw(ctx:CanvasRenderingContext2D, seconds:number, compact = false) {
    const time = seconds*bounded(s.simulationSpeed,0,100) - delay;
    if (closed || !streams.length || !Number.isFinite(time) || time < 0) return;
    ctx.save();
    if (ui) ctx.scale(bounded(ui.scale[0],-100,100),bounded(ui.scale[1],-100,100));
    if (material?.blend?.[1] === 1) ctx.globalCompositeOperation = 'lighter';
    const alpha = ctx.globalAlpha;
    sampleParticles(streams, time + prewarm, (seed,t,age,profile) => {
      if (!profile) return;
      const random = variation(seed,7), colorSeed = variation(seed,12);
      const color = (key:keyof Color, i:number, age = t, seed = colorSeed) => bounded(
        channel(init.startColor,key,0,seed) * channel(s.ColorModule?.gradient,key,age,seed)
        * (ui?.color[i] ?? 1) * (tint?.[i] ?? 1));
      const opacity = color('a',3)*opacityScale;
      if (opacity <= 0) return;
      let { x,y,direction } = trajectory(profile,seed,age);
      if (force) {
        x += .5 * value(force.x,t,random) * age*age;
        y += .5 * value(force.y,t,random) * age*age;
      }
      const base = value(init.startSize,0,random);
      const width = base * (size ? value(size.curve,t,random) : 1);
      const height = (init.size3D ? value(init.startSizeY,0,random) : base) *
        (size ? value(size.separateAxes ? size.y : size.curve,t,random) : 1);
      if (!(width > 0 && height > 0) || width > 1000 || height > 1000 || !Number.isFinite(x+y)) return;
      const stretch = renderer.m_RenderMode === 1;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(stretch ? direction - Math.PI/2 : value(init.startRotation,0,random) + age * value(s.RotationModule?.curve,t,random));
      ctx.scale(width,height * (stretch ? bounded(Math.abs(renderer.m_LengthScale),.05,16) : 1));
      ctx.translate(renderer.m_Pivot?.x ?? 0,renderer.m_Pivot?.y ?? 0);
      if (image) {
        // Four deterministic colour samples suffice for a varying gradient.
        // Life alpha is sampled independently at full precision above.
        const varied = init.startColor.minMaxState !== 0;
        const bin = varied || s.ColorModule ? Math.min(3, Math.floor((varied ? colorSeed : t)*4)) : 0;
        const fraction = (bin+.5)/4;
        if (!sheet && material && typeof document !== 'undefined') sheet = emitterSheet(image,material,images,sampler);
        const sprite = sheet?.(bin, () => [color('r',0,fraction,fraction),color('g',1,fraction,fraction),
          color('b',2,fraction,fraction)].map(v => bounded(v*(tint ? 2 : 1))), seconds, compact && columns*rows === 1) ?? image;
        const row = uv?.animationType === 1;
        const frames = columns * (row ? 1 : rows);
        const progress = value(uv?.startFrame,0,random) + value(uv?.frameOverTime,t,random) * (uv?.cycles ?? 1);
        const frame = Math.floor((progress - Math.floor(progress)) * frames);
        const yIndex = row ? uv.rowMode ? Math.floor(variation(seed,13)*rows) : bounded(uv.rowIndex,0,rows-1)
          : Math.floor(frame/columns);
        const w = sprite.width / columns, h = sprite.height / rows;
        ctx.scale(1,-1);
        ctx.globalAlpha = alpha * Math.min(.82,opacity);
        ctx.drawImage(sprite,(frame%columns)*w,yIndex*h,w,h,-.5,-.5,1,1);
      } else {
        const fill = ctx.createRadialGradient(0,0,0,0,0,.5);
        fill.addColorStop(0,'rgb(' + [color('r',0),color('g',1),color('b',2)].map(c => Math.round(c*255)).join(' ') + ')');
        fill.addColorStop(1,'transparent');
        ctx.fillStyle = fill;
        ctx.globalAlpha = alpha * opacity * .24;
        ctx.fillRect(-.5,-.5,1,1);
      }
      ctx.restore();
    });
    ctx.restore();
  }
  return { draw, close() { closed = true; sheet = undefined; } };
}
