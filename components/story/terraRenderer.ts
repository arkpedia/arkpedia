import { movingPart, TRAIN_RATE } from '@/lib/story/terraKinematics';
import preview from '@/lib/story/terraPreviews.json';
import { unpackModel, type Orbit, type Stack } from '@/lib/story/terraOrbit';

// Orthographic camera looking from +Y. Both solid faces and billboards use
// the same transform and depth range. Smoke can rise above the fit sphere.
const projection = `
uniform vec3 center;
uniform float radius;
uniform vec4 angles;
uniform vec3 camera;
uniform float seconds;
#ifdef MAP
uniform vec4 atlas;
#endif

mat3 yaw() {
  float c = angles.x, s = angles.y;
  return mat3(c,-s,0., s,c,0., 0.,0.,1.);
}
vec3 eye() { return vec3(0.,angles.w,angles.z); }
vec4 project(vec3 position) {
#ifdef MAP
  // Match story_relief.cjs exactly, including its height-based Z buffer.
  vec2 screen = vec2(position.x, position.z - .75 * position.y);
  return vec4(atlas.xy + atlas.zw * screen, -position.z / 64., 1.);
#else
  vec3 p = yaw() * ((position - center) / radius);
  vec2 screen = vec2(p.x, (p.z * angles.w - p.y * angles.z) * 1.06);
  return vec4(screen * camera.z + camera.xy, -dot(p, eye()) * .72, 1.);
#endif
}`;

const surfaceVertex = projection + `
attribute vec3 position, normal;
attribute vec4 material;
attribute vec2 motion;
uniform mat4 pose;
varying vec3 color;
varying vec4 surface;
#ifdef MAP
varying vec4 paint;
#endif

void main() {
  vec3 p = position;
  vec3 n = normal;
  if (motion.x > 7.5) {
    p = (pose * vec4(p, 1.)).xyz;
    n = (pose * vec4(n, 0.)).xyz;
  }
  n = yaw() * n;
  if (dot(n, eye()) < 0.) n *= -1.;
  float diffuse = max(0., dot(n, vec3(-.74,.34,1.)));
  color = material.rgb * mix(.62 + .41 * diffuse, 1., material.a) + vec3(0.,0.,.0235);
#ifdef MAP
  paint = vec4(color, motion.x);
#endif
  surface = vec4(0.);
  // The map still replaces the whole moving face. Only its lighting
  // uses the underlying material tag and original phase.
  float effect = motion.x >= 16. ? motion.x - 16. : motion.x;
  if (seconds >= 0. && effect > .5 && effect < 7.5) {
    float phase = motion.y * .02454369;
    if (effect < 2.5) {
      // Surface position is interpolated in model space. In particular a
      // crest at constant z + speed * seconds always travels down the fall.
      surface = vec4(position, effect);
      // Wrap at common periods of the paired waves to keep mediump
      // precision after long sessions without a visible jump.
      if (effect < 1.5) surface.z += mod(seconds * 4.2, 25. * 6.2831853 / 1.47) + phase;
      else surface.y += mod(seconds * .65, 10. * 6.2831853) + phase;
    } else if (effect < 3.5) {
      float t = seconds * 5. + phase;
      color *= .96 + .105 * sin(t) + .055 * sin(t * 1.83);
    } else if (effect < 4.5) {
      color *= .955 + .125 * sin(seconds * 1.48 + phase);
    } else if (effect < 5.5) {
      // Shared corners use the same model-space gust. A pinned hem
      // stays fixed even while the free edge curls away from the pole.
      float weight = mod(motion.y, 4.) / 3.;
      float gust = floor(motion.y / 64.) * 1.5707963 + seconds * 2.9
        - dot(position, vec3(.56,.32,.21)) - 1.7 * weight;
      float fold = sin(gust) + .25 * sin(gust * 1.8);
      p.y += weight * .36 * fold;
      p.z += weight * .18 * cos(gust);
      color *= 1. + weight * .07 * cos(gust);
    } else {
      // Pass a linear coordinate across triangle boundaries, so long
      // light strips and reflective facets can carry a narrow highlight.
      bool ribbon = effect < 6.5;
      vec3 axis = ribbon ? vec3(.72,.43,.22) : vec3(.46,-.27,.34);
      surface.x = dot(position, axis) + phase - mod(seconds * (ribbon ? 2.1 : 1.12), 6.2831853);
      surface.w = effect;
    }
  }
  gl_Position = project(p);
}`;

const surfaceFragment = `
precision mediump float;
varying vec3 color;
varying vec4 surface;
#ifdef MAP
varying vec4 paint;
#endif
void main() {
  vec3 rgb = color;
  if (surface.w > 5.5) {
    float gleam = .5 + .5 * sin(surface.x);
    gleam *= gleam;
    gleam *= gleam;
    if (surface.w < 6.5) rgb = mix(rgb * .88, rgb + vec3(.24), gleam);
    else rgb = mix(rgb, vec3(.96,.99,1.), .32 * gleam * gleam);
  } else if (surface.w > .5 && surface.w < 1.5) {
    float strand = dot(surface.xy, vec2(7.4, 5.7));
    float run = 1.47 * surface.z + sin(strand) * 1.7;
    float foam = .5 + .5 * sin(run + .7 * sin(.48 * run + strand));
    rgb = mix(rgb * (.83 + .17 * foam), vec3(.85,.99,1.), .44 * foam * foam * foam);
  } else if (surface.w > 1.5) {
    float crest = .5 + .5 * sin(surface.y * 3.7 + sin(surface.x * 1.5 + surface.y));
    float glint = crest * crest * (.5 + .5 * sin(2.4 * surface.x - surface.y));
    rgb = mix(rgb * (.94 + .06 * crest), vec3(.71,.92,.98), .19 * glint * glint);
  }
#ifdef MAP
  // Unlit blockers erase effects behind them without painting over the
  // relief. For fixed surfaces apply only the change in light, keeping
  // the map's baked shadow, texture and detail. Moving geometry replaces the omitted faces.
  if (paint.w < .5) gl_FragColor = vec4(0.);
  else if (abs(paint.w - 5.) > .5 && paint.w < 7.5) {
    vec3 change = rgb - paint.rgb;
    float shade = max(0., max(-change.r, max(-change.g, -change.b)));
    float light = max(0., max(change.r, max(change.g, change.b)));
    gl_FragColor = vec4(max(change, vec3(0.)), shade + light * .62);
  } else
#endif
  gl_FragColor = vec4(rgb, 1.);
}`;

// Each vent emits a small train of soft, overlapping puffs. Their centres
// move in world space. Only the individual puffs face the camera. Depth
// testing hides them behind roofs and towers without obscuring one another.
const smokeVertex = projection + `
attribute vec4 origin, plume;
uniform vec2 trainTravel;
attribute vec2 corner;
varying vec2 uv, screenPosition;
varying vec4 tint;
void main() {
  float steam = min(1., plume.z);
  float rate = .29 + .09 * steam;
  float age = fract(seconds * rate + plume.y + plume.w);
  float wind = seconds * 1.35 + plume.y * 6.28;
  vec3 p = origin.xyz;
  // Keep older puffs where the engine released them.
  if (plume.z > 1.5) p.xy += trainTravel * sin((seconds - age / rate) * ${TRAIN_RATE});
  p.z += plume.x * age;
  p.x += age * plume.x * (.30 * age + .085 * sin(wind - 4. * age));
  p.y += age * plume.x * (.09 + .06 * cos(wind + 5. * age));
  float size = origin.w * (.84 + 1.82 * age);
  gl_Position = project(p);
#ifdef MAP
  gl_Position.xy += corner * size * atlas.zw;
#else
  gl_Position.xy += corner * (size / radius) * camera.z;
#endif
  screenPosition = gl_Position.xy;
  uv = corner;
  float fade = smoothstep(0., .09, age) * (1. - smoothstep(.16, 1., age));
  tint = vec4(mix(vec3(.67,.68,.69), vec3(.87,.95,1.), steam), fade * .285);
}`;
const smokeFragment = `
precision mediump float;
varying vec2 uv, screenPosition;
varying vec4 tint;
void main() {
  float opacity = tint.a * (1. - smoothstep(.04, 1., dot(uv,uv)));
#ifndef MAP
  opacity *= 1. - smoothstep(.75, 1., dot(screenPosition, screenPosition));
#endif
  gl_FragColor = vec4(tint.rgb * opacity, opacity);
}`;

function plumeVertices(stacks: Stack[], train: boolean) {
  const particles = 12;
  const data = new Float32Array(stacks.length * particles * 6 * 10);
  const corners = [[-1,-1], [1,-1], [1,1], [-1,-1], [1,1], [-1,1]];
  let i = 0;
  for (const s of stacks) for (let p = 0; p < particles; p++) for (const [x, y] of corners) {
    data.set([s.x, s.y, s.z, s.radius, s.rise, s.phase, train ? 2 : Number(s.steam), p / particles, x, y], i);
    i += 10;
  }
  return data;
}

/** Programs belong to the context. Only vertex buffers belong to a model,
 * so Ultra can add and remove landmarks without recompiling or evicting GL. */
export function createScene(canvas: HTMLCanvasElement, map: boolean, shared = false) {
  const gl = canvas.getContext('webgl', {
    alpha: true, antialias: true, powerPreference: shared ? 'high-performance' : 'low-power',
  });
  if (!gl) throw new Error('WebGL unavailable');
  const programs: WebGLProgram[] = [];
  const dispose = () => {
    for (const program of programs) gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  try {
    const setup = (vertex: string, fragment: string, attributes: string[]) => {
      const program = gl.createProgram();
      if (!program) throw new Error('WebGL unavailable');
      programs.push(program);
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(kind);
        if (!shader) throw new Error('WebGL unavailable');
        gl.shaderSource(shader, map ? '#define MAP\n' + source : source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      attributes.forEach((name, i) => gl.bindAttribLocation(program, i, name));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Terra shader unavailable');
      const projection = gl.getUniformLocation(program, 'atlas');
      const middle = gl.getUniformLocation(program, 'center'), size = gl.getUniformLocation(program, 'radius');
      const angles = gl.getUniformLocation(program, 'angles'), camera = gl.getUniformLocation(program, 'camera');
      const time = gl.getUniformLocation(program, 'seconds');
      const transform = gl.getUniformLocation(program, 'pose');
      const travel = gl.getUniformLocation(program, 'trainTravel');
      if (travel) {
        gl.useProgram(program);
        gl.uniform2fv(travel, map ? preview.kinematics.map.travel : preview.kinematics.orbit.travel);
      }
      return ({ yaw, pitch, zoom, x, y }: Orbit, seconds: number, center: number[], radius: number, atlas?: number[], pose?: Float32Array) => {
        gl.useProgram(program);
        if (pose) gl.uniformMatrix4fv(transform, false, pose);
        if (atlas) gl.uniform4fv(projection, atlas);
        else {
          gl.uniform3fv(middle, center);
          gl.uniform1f(size, radius);
          gl.uniform3f(camera, x, -y, .92 * zoom);
        }
        gl.uniform4f(angles, Math.cos(yaw), Math.sin(yaw), Math.sin(pitch), Math.cos(pitch));
        gl.uniform1f(time, seconds);
      };
    };
    const solid = setup(surfaceVertex, surfaceFragment, ['position', 'normal', 'material', 'motion']);
    let particles: ReturnType<typeof setup> | undefined;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    const clear = () => gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const add = (bytes: ArrayBuffer, atlas?: number[], onMesh?: (model: ReturnType<typeof unpackModel>) => void) => {
      const model = unpackModel(bytes);
      onMesh?.(model);
      const { center, radius, vertices, motion, stacks, effects, fps } = model;
      const buffers: WebGLBuffer[] = [];
      const release = () => buffers.forEach(buffer => gl.deleteBuffer(buffer));
      try {
        const upload = (data: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>) => {
          const buffer = gl.createBuffer();
          if (!buffer) throw new Error('WebGL unavailable');
          buffers.push(buffer);
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          return buffer;
        };
        const mesh = upload(vertices), tags = upload(motion);
        if (stacks.length) particles ??= setup(smokeVertex, smokeFragment, ['origin', 'plume', 'corner']);
        const smoke = particles;
        const poseAt = movingPart(effects, map, model.part);
        const puffs = plumeVertices(stacks, effects.includes('train'));
        const vents = stacks.length && upload(puffs);
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Terra geometry unavailable');
        const count = vertices.length / 10, plumeCount = puffs.length / 10;
        const draw = (view: Orbit, seconds: number, x = 0, y = 0, w = canvas.width, h = canvas.height) => {
          gl.viewport(x, y, w, h);
          const pose = poseAt?.(seconds);
          solid(view, seconds, center, radius, atlas, pose);
          gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
          gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
          gl.bindBuffer(gl.ARRAY_BUFFER, tags);
          gl.enableVertexAttribArray(3);
          gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, 2, 0);
          gl.drawArrays(gl.TRIANGLES, 0, count);
          if (!smoke || !vents || seconds < 0) return pose;
          smoke(view, seconds, center, radius, atlas);
          gl.bindBuffer(gl.ARRAY_BUFFER, vents);
          gl.disableVertexAttribArray(3);
          gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 40, 0);
          gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 40, 16);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 40, 32);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.drawArrays(gl.TRIANGLES, 0, plumeCount);
          gl.disable(gl.BLEND);
          gl.depthMask(true);
          return pose;
        };
        return { dispose: release, effects, fps, draw };
      } catch (error) {
        release();
        throw error;
      }
    };
    return { dispose, clear, add };
  } catch (error) {
    dispose();
    throw error;
  }
}

export function createRenderer(canvas: HTMLCanvasElement, bytes: ArrayBuffer, atlas?: number[],
  onMesh?: (model: ReturnType<typeof unpackModel>) => void) {
  const scene = createScene(canvas, !!atlas);
  try {
    const model = scene.add(bytes, atlas, onMesh);
    return {
      effects: model.effects, fps: model.fps,
      draw(view: Orbit, seconds: number) { scene.clear(); return model.draw(view, seconds); },
      dispose() { model.dispose(); scene.dispose(); },
    };
  } catch (error) {
    scene.dispose();
    throw error;
  }
}
