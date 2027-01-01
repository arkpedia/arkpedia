import type { StoryMaterial, Texture, storyMaterialPlan } from './storyPanelMaterials';

type Plan = ReturnType<typeof storyMaterialPlan>;
type Sprite = { tex:number; uv:number[]; wrap?:number[] };
type Frame = {
  material:StoryMaterial; plan:Plan; sprite?:Sprite|null; seconds:number;
  channels?:Record<string,number>; offsetEnabled?:boolean;
  rgb:number[]; tint:number[];
};

// Fixed, original WebGL sampler. No source, expression, uniform name or
// shader program comes from the asset. A single shared scratch buffer is
// copied to the layer cache or to the visible surface for a motion pass.
const vertex = `#version 300 es
out vec2 uv;
uniform vec3 axisX, axisY;
uniform bool projected;
void main(){
  if (projected) {
    uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vec3 local = vec3(uv.x,1.-uv.y,1.);
    gl_Position = vec4(dot(axisX,local),dot(axisY,local),0.,1.);
  } else {
    uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
    gl_Position = vec4(uv*2.-1.,0.,1.);
  }
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D maps[6];
uniform vec4 transform[6], settings[6], wipe[3];
uniform vec4 amount, lens, channels;
uniform vec3 tint;
uniform vec2 center;
uniform float alpha;

vec4 readMap(sampler2D source, int i, vec2 at){
  vec4 cfg = settings[i];
  vec2 p = at-.5;
  p = mat2(cfg.w,cfg.z,-cfg.z,cfg.w)*p+.5;
  p = p*transform[i].xy + transform[i].zw;
  p = mix(fract(p),clamp(p,0.,1.),cfg.xy);
  return texture(source,vec2(p.x,1.-p.y));
}
float mask(sampler2D source, int i, vec2 delta){
  vec4 ctrl = wipe[i-3];
  if (ctrl.y < -1.) return 1.;
  float x = readMap(source,i,uv + ctrl.w*delta).r;
  if (ctrl.z > 0.) x = 1.-x;
  if (ctrl.y < 0.) return x;
  return ctrl.y == 0. ? float(x > ctrl.x) : smoothstep(ctrl.x,ctrl.x+ctrl.y,x);
}
void main(){
  vec2 delta = vec2(0.);
  if (any(notEqual(amount.xy,vec2(0.)))) {
    vec2 noise = readMap(maps[1],1,uv).rg;
    float influence = readMap(maps[2],2,uv).r;
    delta = (noise - vec2(amount.z))*amount.xy*influence;
  }
  vec2 p = uv + delta;
  vec4 color;
  if (lens.x > 0.) {
    vec2 d = uv-.5;
    float radius = pow(min(1.,length(d)*1.414214),lens.z);
    p = .5 + center + d/(1.+lens.x*radius*(1.-2.*lens.y)*.35);
    vec4 mid = readMap(maps[0],0,p);
    float r = readMap(maps[0],0,p+channels.xy*radius*lens.x).r;
    float b = readMap(maps[0],0,p+channels.zw*radius*lens.x).b;
    color = vec4(r,mid.g,b,mid.a);
  } else {
    color = readMap(maps[0],0,p+center);
  }
  if (amount.w > 0.) color = vec4(color.r);
  float opacity = mask(maps[3],3,delta)*mask(maps[4],4,delta)*mask(maps[5],5,delta);
  result = vec4(min(color.rgb*tint,vec3(color.a)),color.a)*(opacity*alpha);
}`;

function makeSurface() {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const gl = canvas.getContext('webgl2', { alpha:true, premultipliedAlpha:true, depth:false, antialias:false });
  if (!gl) return;
  const program = gl.createProgram();
  const dispose = () => {
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  if (!program) { dispose(); return; }
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) { dispose(); return; }
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS) || gl.drawingBufferWidth < 1280 || gl.drawingBufferHeight < 720) {
    dispose(); return;
  }
  gl.useProgram(program);
  gl.disable(gl.BLEND);
  const uniform = (name:string) => gl.getUniformLocation(program,name);
  gl.uniform1iv(uniform('maps[0]'),[0,1,2,3,4,5]);
  const locations = { transform:uniform('transform[0]'), settings:uniform('settings[0]'), wipe:uniform('wipe[0]'),
    axisX:uniform('axisX'), axisY:uniform('axisY'), alpha:uniform('alpha'), projected:uniform('projected'),
    amount:uniform('amount'), lens:uniform('lens'), channels:uniform('channels'), center:uniform('center'), tint:uniform('tint') };
  return { gl, canvas, dispose, locations, users:0, limit:gl.getParameter(gl.MAX_TEXTURE_SIZE) as number };
}
type Surface = NonNullable<ReturnType<typeof makeSurface>>;
let shared:Surface|undefined;
const zero = [0,0,0,0];

export function createStorySampler(images:Map<number,ImageBitmap>) {
  let surface:Surface|undefined;
  const uploaded = new Map<number,WebGLTexture>();
  const sheets = new Map<string,{ctx:CanvasRenderingContext2D; time:number}>();
  const keys = new WeakMap<StoryMaterial,string>();
  const transforms = new Float32Array(24), settings = new Float32Array(24), wipes = new Float32Array(12);
  let failed = false;
  let desired = 1280;
  let pending:CanvasRenderingContext2D|undefined;
  let blend:GlobalCompositeOperation = 'source-over';
  function resolution(width:number) {
    desired = width;
  }
  // Only consecutive layers sharing the same clip and compositing rule
  // may cross from GL to Canvas together. Never defer across a sibling
  // using a different drawing path, or across animation frames.
  function flush() {
    if (!pending || !surface) return;
    const target = pending;
    pending = undefined;
    target.save();
    target.resetTransform();
    target.globalAlpha = 1;
    target.globalCompositeOperation = blend;
    target.drawImage(surface.canvas,0,0);
    target.restore();
  }
  function upload(unit:number, id = -1) {
    const { gl, limit } = surface!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    let tex = uploaded.get(id);
    if (tex) { gl.bindTexture(gl.TEXTURE_2D,tex); return; }
    const image = images.get(id);
    if (id !== -1 && (!image || Math.max(image.width,image.height)>limit)) throw new Error('Unsupported map');
    tex = gl.createTexture() ?? undefined;
    if (!tex) throw new Error('No texture');
    uploaded.set(id,tex);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    if (image) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Texture upload failed');
  }

  function bind(i:number, texture?:Texture, x = 0, y = 0, angle = 0) {
    upload(i,texture?.tex);
    const { scale:[sx,sy]=[1,1], offset:[u,v]=[0,0], wrap:[a,b]=[1,1] } = texture ?? {};
    const radians = angle*Math.PI/180;
    transforms.set([sx,sy,u+x,v+y],4*i);
    settings.set([a===0 ? 0 : 1,b===0 ? 0 : 1,Math.sin(radians),Math.cos(radians)],4*i);
  }

  function draw(target:CanvasRenderingContext2D, frame:Frame, layerWidth?:number, layerHeight?:number) {
    if (failed) return false;
    try {
      if (!surface) {
        surface = shared ??= makeSurface();
        if (!surface) { failed = true; return false; }
        surface.users++;
      }
      const { gl, canvas, locations:l } = surface;
      if (gl.isContextLost()) return false;
      if (pending && (pending !== target || !layerWidth || blend !== target.globalCompositeOperation)) flush();
      if (canvas.width !== desired) {
        canvas.width = desired;
        canvas.height = desired*9/16;
      }
      const { material:{floats:f={},colors:c={}}, plan, sprite, seconds:t, rgb, tint, channels:v={} } = frame;
      const d = plan.distortion;
      if (sprite) {
        const [u,b,r,top] = sprite.uv;
        bind(0,{tex:sprite.tex,scale:[r-u,top-b],offset:[u,b],wrap:sprite.wrap},plan.speedU*t,plan.speedV*t);
      } else bind(0,plan.base,plan.speedU*t,plan.speedV*t);
      if (f._ClampV) settings[1] = 1;
      bind(1,d?.noise,(d?.dx ?? 0)*t,(d?.dy ?? 0)*t);
      bind(2,d?.weight);
      for (let i=0;i<3;i++) {
        const m = plan.masks[i];
        bind(i+3,m?.texture,(m?.dx ?? 0)*t,(m?.dy ?? 0)*t,m?.angle);
        const threshold = (m?.threshold ?? 0) + (m?.channel ? rgb[m.channel]*(m.influence ?? 1) : 0);
        const softness = !m ? -2 : m.threshold == null ? -1 : m.softness ?? 1;
        wipes.set([threshold,softness,m?.invert ? 1 : 0,m?.distort ? 1 : 0],i*4);
      }
      gl.uniform4fv(l.transform,transforms);
      gl.uniform4fv(l.settings,settings);
      gl.uniform4fv(l.wipe,wipes);
      // The units of the different property families are not documented.
      // Keep high-valued controls proportional but bound displacement.
      // The water reflection starts and settles near white. Its authored
      // red channel dips only at the peak of the ripple.
      const direction = f._DisturbIntensity != null;
      const strength = d?.redControl ? (direction ? 1-rgb[0] : rgb[0]) : 1;
      const influence = strength * (direction ? .08 : f._IntensityU != null ? .2 : .5);
      const displacement = (value=0) => Math.max(-.4, Math.min(.4,value*influence));
      gl.uniform4f(l.amount,displacement(d?.u),displacement(d?.v),d?.double ? .5 : 0,f._BaseTex_Channel ?? 0);
      gl.uniform4f(l.lens,plan.lens ? v['_floatProperty3.floatValue'] ?? f._DistortionAmount ?? 0 : 0,
        v['_floatProperty1.floatValue'] ?? f._InOutSwitch ?? 0, Math.max(.01,f._TransPower ?? 1),0);
      gl.uniform4fv(l.channels,c._RBChannelOffset ?? zero);
      gl.uniform2f(l.center,c._Offset?.[0] ?? 0,(frame.offsetEnabled ? v['_vector4Property1.value.y'] : undefined) ?? c._Offset?.[1] ?? 0);
      gl.uniform3f(l.tint,tint[0],tint[1],tint[2]);
      if (layerWidth && layerHeight) {
        if (!pending) {
          pending = target;
          blend = target.globalCompositeOperation;
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE,blend === 'lighter' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          gl.clearColor(0,0,0,0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.viewport(0,0,canvas.width,canvas.height);
        }
        const m = target.getTransform();
        const x = 2/canvas.width, y = -2/canvas.height;
        gl.uniform1i(l.projected,1);
        gl.uniform1f(l.alpha,target.globalAlpha);
        gl.uniform3f(l.axisX,x*m.a*layerWidth,x*m.c*layerHeight,x*m.e-1);
        gl.uniform3f(l.axisY,y*m.b*layerWidth,y*m.d*layerHeight,y*m.f+1);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
        return true;
      }
      gl.disable(gl.BLEND);
      gl.uniform1i(l.projected,0);
      gl.uniform1f(l.alpha,1);
      const { width,height } = target.canvas;
      const w = Math.min(width,canvas.width), h = Math.min(height,canvas.height);
      gl.viewport(0,0,w,h);
      gl.drawArrays(gl.TRIANGLES,0,3);
      target.globalCompositeOperation = 'copy';
      target.drawImage(canvas,0,canvas.height-h,w,h,0,0,width,height);
      return true;
    } catch { flush(); close(); return false; }
  }
  // Shared UV motion is independent of particle colour and age. Render a
  // sheet once per distinct material and time, then tint its palette in 2D.
  function sheet(material:StoryMaterial, plan:Plan, w:number, h:number, seconds:number) {
    if (failed || plan.control) return;
    let key = keys.get(material);
    if (!key) { key = JSON.stringify(material); keys.set(material,key); }
    let slot = sheets.get(key);
    if (!slot) {
      if (sheets.size >= 24) return;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      slot = { time:NaN, ctx };
      sheets.set(key,slot);
    }
    if (slot.time !== seconds) {
      const intensity = material.floats?._Intensity ?? material.floats?._MainIntensity ?? 1;
      if (!draw(slot.ctx,{ material, plan, seconds, rgb:[1,1,1], tint:[intensity,intensity,intensity] })) return;
      slot.time = seconds;
    }
    return slot.ctx.canvas;
  }
  function close() {
    failed = true;
    pending = undefined;
    sheets.clear();
    if (!surface) return;
    for (const texture of uploaded.values()) surface.gl.deleteTexture(texture);
    uploaded.clear();
    if (--surface.users === 0) {
      surface.dispose();
      if (shared === surface) shared = undefined;
    }
    surface = undefined;
  }
  return { draw,close,resolution,sheet,flush };
}

export type StorySampler = ReturnType<typeof createStorySampler>;
