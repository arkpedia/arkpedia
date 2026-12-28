import { TERRA_YAW, terraYaw } from '@/lib/story/terraAtlas';
import { terraGeometry } from '@/lib/story/terraGeometry';

// Only loaded for an active entrance. HEX1 and CTY1 are exported together
// by arkpedia-image-assets/scripts/build_story_intro.cjs from the live atlas.
export interface TerraFrame { x: number; y: number; k: number; width: number; height: number }

const camera = `
precision highp float;
uniform vec4 lens;  // pivot x, pivot y, azimuth, sine of elevation
uniform vec2 scale;
uniform float t;
vec4 project(vec2 xy,float z) {
  vec2 p=(xy-lens.xy+vec2(0.,7.))/vec2(1.,.75);
  float c=cos(lens.z),s=sin(lens.z);
  p=mat2(c,s,-s,c)*p;
  float h=z/.66143783;
  float f=sqrt(1.-lens.w*lens.w);
  return vec4(vec2(p.x,p.y*lens.w-h*f)*scale,-(p.y*f+h*lens.w)/4096.,1.);
}
float delay(vec2 p) {
  return min(1.,length((p-vec2(650.,330.))*vec2(.00165,.002)));
}
`;

// The cap and walls use the very same corners. Edge distances are in
// barycentric coordinates so lines stay thin throughout the orbit.
const landVertex = `#version 300 es
${camera}
in vec3 origin;
in vec3 color;
in vec2 mask;
out vec3 material;
out vec3 distances;
flat out vec3 info;
out float altitude;
const vec2 corner[6]=vec2[](vec2(0.,-6.5),vec2(7.5,-3.25),vec2(7.5,3.25),
  vec2(0.,6.5),vec2(-7.5,3.25),vec2(-7.5,-3.25));
void main(){
  int id=gl_VertexID;
  // The camera stays on one side of north, so only three walls face it.
  bool cap=id<18;
  int edge=cap?id/3:(id-18)/6+2;
  int bit=1<<edge;
  vec2 a=corner[edge], b=corner[(edge+1)%6], p;
  float h=1.;
  if(cap){
    int k=id%3;
    p=k==0?vec2(0.):k==1?a:b;
    distances=vec3(k==0?1.:0.,1.,1.);
  }else{
    int k=id%6;
    bool first=k==0||k==3||k==5;
    p=first?a:b;
    h=k==2||k==4||k==5?0.:1.;
    distances=vec3(h,1.-h,first?0.:1.);
  }
  float d=delay(origin.xy);
  float phase=t-.145*d-.018*sin(origin.x*1.357+origin.y*.479);
  float lift=smoothstep(.085,.345,phase);
  float z=h*origin.z*lift;
  gl_Position=project(origin.xy+p,z);
  float land=step(.01,origin.z);
  if(!cap && land==0.)gl_Position=vec4(2.,2.,2.,1.);
  material=cap?color:mix(vec3(.09,.16,.19),color,edge==2?.24:.47);
  info=vec3(land,phase,(int(mask.x)&bit)!=0?1.:0.);
  altitude=z;
}
`;

const landFragment = `#version 300 es
precision highp float;
uniform float t;
in vec3 material;
in vec3 distances;
flat in vec3 info;
in float altitude;
out vec4 frag;
void main() {
  vec3 dist=distances/max(fwidth(distances),vec3(.0001));
  float edge=min(dist.x,min(dist.y,dist.z));
  float wire=1.-smoothstep(.05,1.,edge);
  float halo=1.-smoothstep(.0,4.,edge);
  float land=info.x, phase=info.y;
  float rise=smoothstep(.04,.25,phase);
  float light=smoothstep(.335,.536,phase-altitude*.0022);
  float band=1.-smoothstep(.0,.052,abs(phase-.35-altitude*.0022));
  float frontier=info.z;
  float surge=1.-smoothstep(.0,.075,abs(phase-.12));
  vec3 shade=vec3(.017,.064,.091)+land*vec3(.015,.088,.11)*(1.+rise*.41);
  vec3 ink=vec3(.13,.83,.91);
  float ribs=.55+.45*cos(altitude*2.05);
  shade+=ink*land*(.22*surge+.145*rise*ribs+.14*band);
  shade+=ink*(wire+halo*.22)*(.065+land*(.125+.20*surge)+frontier*.82);
  shade+=vec3(.55,1.,.94)*wire*(frontier*.43+band*.60);
  vec3 finish=material*(1.-wire*.29);
  frag=vec4(mix(shade,finish,mix(smoothstep(.57,.86,t),light,land)),1.);
}
`;

const cityVertex = `#version 300 es
${camera}
in vec3 origin;
in vec3 color;
in vec4 point;
out vec3 material;
out vec3 bary;
out float level;
flat out float phase;
void main(){
  float d=delay(origin.xy);
  phase=(t-.226-.131*d-.018*sin(origin.y*.36))/.464;
  level=point.z/max(point.w,1.);
  float arrival=smoothstep(-.15,.25,phase-level*.64);
  float lift=smoothstep(.085,.345,t-.145*d);
  vec2 pos=origin.xy+point.xy*vec2(1.,.75)*(1.+.06*(1.-arrival));
  float z=origin.z*lift+point.z+(1.-arrival)*6.;
  gl_Position=project(pos,z);
  material=color;
  int k=gl_VertexID%3;
  bary=vec3(k==0?1.:0.,k==1?1.:0.,k==2?1.:0.);
}
`;

const cityFragment = `#version 300 es
precision highp float;
in vec3 material;
in vec3 bary;
in float level;
flat in float phase;
out vec4 frag;
void main(){
  vec3 dist=bary/max(fwidth(bary),vec3(.0001));
  float edge=1.-smoothstep(.1,1.05,min(dist.x,min(dist.y,dist.z)));
  float front=phase-level*.64;
  if(front<0.) discard;
  float build=smoothstep(.22,.394,front);
  float scanner=1.-smoothstep(.0,.039,abs(front-.233));
  float rim=1.-smoothstep(.0,.07,front);
  float wave=.5+.5*cos(gl_FragCoord.y*1.91);
  vec3 wire=vec3(.023,.265,.31)+vec3(.13,.58,.63)*(edge*.73+wave*.18);
  wire+=vec3(.73,1.,.95)*(rim*.56+scanner*.64);
  frag=vec4(mix(wire,material,build),mix(.48+.50*edge,1.,max(build,scanner)));
}
`;

// A thin column of light marks the advancing construction plane. Its
// particles and optical bloom are anchored to each city's ground level.
const beamVertex = `#version 300 es
${camera}
in vec3 origin;
in float height;
out vec2 uv;
flat out float phase;
flat out float seed;
void main(){
  vec2 p=vec2((gl_VertexID==0||gl_VertexID==3||gl_VertexID==5)?-1.:1.,
    (gl_VertexID==2||gl_VertexID==4||gl_VertexID==5)?1.:0.);
  float d=delay(origin.xy);
  seed=origin.y*.61;
  phase=(t-.226-.131*d-.018*sin(origin.y*.36))/.464;
  float lift=smoothstep(.085,.345,t-.145*d);
  float h=origin.z*lift+height*clamp((phase-.23)/.64,0.,1.);
  gl_Position=project(origin.xy,h);
  gl_Position.xy+=scale*vec2(p.x*24.,7.-70.*p.y);
  uv=p;
}
`;

const beamFragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in float phase;
flat in float seed;
out vec4 frag;
void main(){
  float activeTime=smoothstep(-.19,.02,phase)*(1.-smoothstep(.52,.9,phase));
  vec2 p=vec2(uv.x,uv.y-.1);
  float line=exp(-abs(p.x)*110.)*.64+exp(-abs(p.x)*9.)*.13;
  float core=exp(-length(p*vec2(3.,18.)))*.41;
  float beams=line*(1.-smoothstep(.03,.75,p.y))*smoothstep(-.04,.02,p.y);
  float stripe=exp(-abs(p.y)*135.)*max(.0,.74-abs(p.x))*.66;
  // One procedural spark in each vertical interval. Avoid an N-spark
  // fragment loop across the full width of every billboard.
  float col=floor((p.y-phase*.42)*12.);
  vec2 q=vec2(.72*sin(col*12.39+seed),(col+.5)/12.+phase*.42);
  float dots=exp(-length((p-q)*vec2(66.,147.)))*(1.-smoothstep(.05,.65,q.y));
  frag=vec4(vec3(.31,.91,1.)*(beams+core+stripe+dots)*activeTime,1.);
}
`;

function program(gl: WebGL2RenderingContext, vert: string, frag: string, attributes: string[]) {
  const p = gl.createProgram();
  if (!p) throw Error('No program');
  for (const [kind, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) throw Error('No shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  attributes.forEach((name, index) => gl.bindAttribLocation(p, index, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || 'Intro unavailable');
  return { p, lens: gl.getUniformLocation(p, 'lens'), scale: gl.getUniformLocation(p, 'scale'), t: gl.getUniformLocation(p, 't') };
}

async function asset(name: 'relief' | 'cities', magic: string, signal: AbortSignal) {
  const data = new DataView(await terraGeometry(name, '', signal));
  if (data.byteLength > 512000 || data.getUint32(0) !== Number.parseInt(magic, 16)) throw Error('Bad intro geometry');
  return data;
}

function unpackRelief(data: DataView) {
  if (data.byteLength !== 4 + 8 * 183 * 105) throw Error('Incomplete relief');
  const out = new Float32Array(data.byteLength - 4);
  for (let i = 4; i < data.byteLength; i += 8) {
    out[i-4] = (data.getUint8(i)-32)*7.5;
    out[i-3] = (data.getUint8(i+1)-56)*9.75;
    out[i-2] = data.getUint8(i+2)/4;
    for (let k = 3; k < 8; k++) out[i-4+k] = data.getUint8(i+k)/(k < 6 ? 255 : 1);
  }
  return out;
}

function unpackCities(data: DataView) {
  const out = new Float32Array(Math.floor((data.byteLength - 4) / 12) * 30);
  let i = 4, j = 0;
  for (let n = 0; n < 23; n++) {
    const x = data.getUint16(i, true)/4, y = data.getUint16(i+2, true)/4;
    const z = data.getUint8(i+4)/4, height = data.getUint8(i+5)/4;
    const count = data.getUint16(i+6, true);
    i += 8;
    for (let f = 0; f < count; f++, i += 12) {
      for (let k = i; k < i + 9; k += 3) {
        out[j++] = x; out[j++] = y; out[j++] = z;
        for (let c = 9; c < 12; c++) out[j++] = data.getUint8(i+c)/255;
        out[j++] = data.getInt8(k)/2;
        out[j++] = data.getInt8(k+1)/2;
        out[j++] = data.getUint8(k+2)/4;
        out[j++] = height;
      }
    }
  }
  if (i !== data.byteLength) throw Error('Incomplete cities');
  return out.subarray(0,j);
}

const ease = (t: number, a: number, b: number) => {
  const x = Math.max(0, Math.min(1, (t-a)/(b-a)));
  return x*x*(3-2*x);
};
const mix = (a: number, b: number, k: number) => a + (b-a)*k;

export async function entrance(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) throw Error('No WebGL');
  signal.addEventListener('abort', () => gl.getExtension('WEBGL_lose_context')?.loseContext(), { once: true });
  const [land, cities] = await Promise.all([
    asset('relief', '48455831', signal).then(unpackRelief),
    asset('cities', '43545931', signal).then(unpackCities),
  ]);
  signal.throwIfAborted();
  const batch = (data: Float32Array, instance: boolean) => {
    const uniforms = instance
      ? program(gl, landVertex, landFragment, ['origin', 'color', 'mask'])
      : program(gl, cityVertex, cityFragment, ['origin', 'color', 'point']);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = instance ? 8 : 10;
    for (let i = 0; i < 3; i++) {
      gl.vertexAttribPointer(i, i === 2 ? stride-6 : 3, gl.FLOAT, false, stride*4, i*12);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, instance ? 1 : 0);
    }
    return { ...uniforms, vao, buffer };
  };
  const terrain = batch(land, true), buildings = batch(cities, false);
  const visible = new Float32Array(land.length);
  const blocks: {x: number; y: number; start: number; count: number}[] = [];
  for (let i = 0; i < cities.length;) {
    const x = cities[i], y = cities[i+1], start = i;
    while (i < cities.length && cities[i] === x && cities[i+1] === y) i += 10;
    blocks.push({ x, y, start: start/10, count: (i-start)/10 });
  }
  const light = program(gl, beamVertex, beamFragment, ['origin', 'height']);
  const beacons = new Float32Array(blocks.flatMap(({ x, y, start }) => [x, y, cities[start*10+2], cities[start*10+9]]));
  const lights = gl.createVertexArray();
  gl.bindVertexArray(lights);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, beacons, gl.STATIC_DRAW);
  for (const i of [0,1]) {
    gl.vertexAttribPointer(i, i === 0 ? 3 : 1, gl.FLOAT, false, 16, i*12);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(.017,.064,.091,1);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  let samples = 0, pixelBudget = 970000;
  return (t: number, view: TerraFrame) => {
    // On slower devices trade resolution for a continuous orbit. Only
    // adjust once, before the camera reaches the closest buildings.
    if (t < .15) samples++;
    else if (samples > 0) {
      if (samples < 20) pixelBudget = 485000;
      samples = 0;
    }
    const { width: w, height: h } = view;
    const ratio = Math.min(window.devicePixelRatio, 1.75, Math.sqrt(pixelBudget/(w*h)));
    const width = Math.round(w*ratio), height = Math.round(h*ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height;
      gl.viewport(0,0,width,height);
    }
    const approach = ease(t,.025,.485), settle = ease(t,.515,.927);
    const zoom = mix(mix(Math.max(.45,Math.min(w/1290,h/760)), Math.min(4.2, Math.max(2.1,w/330)), approach), view.k, settle);
    // The intro meshes are still on the unrotated lattice. Undo the
    // atlas bearing at the lens centre, leaving the 7-unit lift vertical.
    const target = terraYaw(view.x, view.y - 7, true);
    const x = mix(mix(580,648,approach), target.x, settle);
    const y = mix(mix(350,326,approach), target.y + 7, settle);
    const yaw = mix(-.435, TERRA_YAW, ease(t,-.13,.91));
    const tilt = mix(mix(.575,.432,approach),.75,settle);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const inView = (u: number, v: number, margin: number) => {
      const dx = u-x, dy = (v-y+7)/.75;
      const sy = (dx*s+dy*c)*tilt;
      return Math.abs(dx*c-dy*s) < w/(2*zoom)+margin &&
        sy > -h/(2*zoom)-margin && sy < h/(2*zoom)+margin+94;
    };
    // Compact the active lattice when the camera dives. The ocean
    // remains a single dark plane until the color sweep reaches it.
    let count = 0;
    for (let i = 0; i < land.length; i += 8) {
      if ((!land[i+2] && t < .57) || !inView(land[i],land[i+1],12)) continue;
      for (let j = 0; j < 8; j++) visible[count++] = land[i+j];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, terrain.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, visible, 0, count);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    for (const layer of [terrain, buildings, { ...light, vao: lights }]) {
      gl.useProgram(layer.p);
      gl.bindVertexArray(layer.vao);
      gl.uniform4f(layer.lens,x,y,yaw,tilt);
      gl.uniform2f(layer.scale,2*zoom/w,-2*zoom/h);
      gl.uniform1f(layer.t,t);
      if (layer === terrain) {
        gl.disable(gl.BLEND);
        gl.drawArraysInstanced(gl.TRIANGLES,0,t < .07 ? 18 : 36,count/8);
      } else if (layer.p === light.p && t > .1 && t < .81) {
        gl.enable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE,gl.ONE);
        gl.drawArraysInstanced(gl.TRIANGLES,0,6,blocks.length);
      } else if (layer === buildings && t > .19) {
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.BLEND);
        for (const b of blocks) if (inView(b.x,b.y,54)) gl.drawArrays(gl.TRIANGLES,b.start,b.count);
      }
    }
  };
}
