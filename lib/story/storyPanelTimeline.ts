import { fetchAsset } from '../assets/githubRetry.mjs';
import type { StoryPanelCue } from './nativeStory';
import { entrySeconds } from './storyKeyArt';
import { motionLimits, storyMotion } from './storyMotion';
import { drawLens, drawOverlay, prepareStoryMask, storyMaterialPlan, type StoryMaterial } from './storyPanelMaterials';
import type { StorySpine } from './storyPanelSpine';
import { createStoryEmitter, type StoryEmitter } from './storyPanelEmitter';
import { createStorySampler, type StorySampler } from './storyPanelSampler';

// Local v1 UI descriptors. Only the image hierarchy, rect masks and
// numerical tracks are interpreted. No script, shader or URL is run.
type Art = NonNullable<StoryPanelCue['animeKv']>;
type Vector = number[];
type Key = [number, number, number|null, number|null, number?, number?, number?];
type Clip = { length:number; tracks:{node:number; prop:string; keys:Key[]}[] };
type Graphic = {
  color:Vector; enabled:boolean; preserveAspect?:boolean;
  sprite?:{ tex:number; uv:Vector; wrap?:Vector } | null; material?:StoryMaterial;
};
type Layer = {
  parent:number|null; active:boolean; alpha?:number; z?:number;
  pivot:Vector; anchorMin:Vector; anchorMax:Vector; sizeDelta:Vector;
  anchoredPosition:Vector; rot:Vector; scale:Vector; graphic?:Graphic;
  clip?:{ padding:Vector };
  properties?:Record<string,{enable:number}>;
  skeleton?:StorySpine;
  particles?:StoryEmitter;
};
type Descriptor = { name:string; version:number; reference:Vector; textures:string[]; nativeExport?:boolean;
  nodes:Layer[]; clips:Clip[]; entries:number[]; autoplay:{clip:number}[] };

function check(condition:unknown): asserts condition {
  if (!condition) throw new Error('Invalid local scene');
}
const finite = (n:number) => Number.isFinite(n) && Math.abs(n) <= 1e9;
const vector = (v:Vector, length:number) => Array.isArray(v) && v.length === length && v.every(finite);
const index = (n:number, count:number) => Number.isInteger(n) && n >= 0 && n < count;
const track = /^(?:active|alpha|color\.[rgba]|anchoredPosition\.[xy]|localPosition\.[xyz]|localScale\.[xyz]|rot\.[xyzw]|_floatProperty[1-4]\.floatValue|_vector4Property1\.value\.y)$/;

export function parseStoryTimeline(json:string, art:Art) {
  check(json.length <= 4_000_000);
  const scene:Descriptor = JSON.parse(json);
  const { nodes, clips, entries, autoplay, textures, reference } = scene;
  check(scene.version === 1 && scene.name === art && vector(reference, 2) && reference[0] === 1280 && reference[1] === 720);
  check(Array.isArray(nodes) && nodes.length > 0 && nodes.length <= 200 && Array.isArray(textures) && textures.length <= 100);
  check(textures.every(path => typeof path === 'string' && /^[\w-]+\[ui\]\/\d+\.png$/.test(path) && path.startsWith(art + '[ui]/')));
  check(Array.isArray(clips) && clips.length <= 30 && Array.isArray(entries) &&
    entries.length > 0 && entries.length <= clips.length && entries.every(n => index(n, clips.length)));
  check(Array.isArray(autoplay) && autoplay.length <= 30 && autoplay.every(a => index(a.clip, clips.length)));
  const sources = new Set<number>();
  check(nodes.filter(node => node.skeleton).length <= 4);
  if (scene.nativeExport) textures.forEach((_, i) => sources.add(i));
  const children:number[][] = nodes.map(() => []);
  const roots:number[] = [];
  nodes.forEach((layer, i) => {
    check(layer.parent === null || index(layer.parent, i));
    (layer.parent === null ? roots : children[layer.parent]).push(i);
    check([layer.anchorMin, layer.anchorMax, layer.sizeDelta, layer.anchoredPosition, layer.pivot].every(v => vector(v, 2)));
    check(vector(layer.rot, 4) && vector(layer.scale, 3) && (layer.alpha == null || finite(layer.alpha)));
    if (layer.clip) check(vector(layer.clip.padding, 4));
    if (layer.z != null) check(finite(layer.z));
    const graphic = layer.graphic;
    for (const material of [graphic?.material, layer.particles?.material]) {
      if (!material) continue;
      const { colors, floats, textures:maps } = material;
      for (const color of Object.values(colors ?? {})) check(vector(color, 4));
      for (const value of Object.values(floats ?? {})) check(finite(value));
      for (const texture of Object.values(maps ?? {})) {
        check(vector(texture.offset, 2) && vector(texture.scale, 2) && index(texture.tex, textures.length));
        if (texture.wrap) check(vector(texture.wrap, 2));
        check(texture.scale.every(value => !value || (Math.abs(value) >= .0001 && Math.abs(value) <= 1024)));
      }
    }
    if (!graphic || !graphic.enabled) return;
    check(vector(graphic.color, 4));
    if (graphic.sprite) {
      check(index(graphic.sprite.tex, textures.length) && vector(graphic.sprite.uv, 4));
      if (graphic.sprite.wrap) check(vector(graphic.sprite.wrap,2));
      sources.add(graphic.sprite.tex);
    }
  });
  check(sources.size > 0);
  for (const clip of clips) {
    check(finite(clip.length) && clip.length > 0 && Array.isArray(clip.tracks) && clip.tracks.length <= 5000);
    for (const t of clip.tracks) {
      check(index(t.node, nodes.length) && typeof t.prop === 'string' && track.test(t.prop));
      check(Array.isArray(t.keys) && t.keys.length > 0);
      let last = 0;
      for (const key of t.keys) {
        check(Array.isArray(key) && (key.length === 4 || key.length === 7) && key.every(n => n == null || finite(n)));
        check(finite(key[0]) && finite(key[1]) && key[0] >= last);
        last = key[0];
      }
    }
  }
  return { scene, children, roots, sources };
}

const unit = (value:number) => Math.max(0, Math.min(1, value));
function cubic(a:number, b:number, c:number, d:number, t:number) {
  const u = 1 - t;
  return u*u*u*a + 3*u*u*t*b + 3*u*t*t*c + t*t*t*d;
}

/** Keys have time, value and incoming/outgoing slopes. A null slope
 * represents a step. Weighted curves include the two handle lengths. */
export function sampleStoryTrack(keys:Key[], seconds:number) {
  if (seconds < keys[0][0]) return keys[0][1];
  let low = 0, high = keys.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (keys[mid][0] <= seconds) low = mid;
    else high = mid;
  }
  const a = keys[low], b = keys[high];
  if (!b || a[3] == null || b[2] == null) return a[1];
  const duration = b[0] - a[0], progress = (seconds - a[0]) / duration;
  const out = (a[4] ?? 0) & 2 ? unit(a[6] ?? 1/3) : 1/3;
  const into = (b[4] ?? 0) & 1 ? unit(b[5] ?? 1/3) : 1/3;
  let t = progress;
  if (out !== 1/3 || into !== 1/3) {
    let l = 0, h = 1;
    for (let i = 0; i < 16; i++) {
      if (cubic(0, out, 1 - into, 1, t) < progress) l = t;
      else h = t;
      t = (l + h) * .5;
    }
  }
  return cubic(a[1], a[1] + a[3]*duration*out, b[1] - b[2]*duration*into, b[1], t);
}

type Timeline = ReturnType<typeof parseStoryTimeline>;
type Images = Map<number,ImageBitmap>;
type Drawers = Map<number,{draw(ctx:CanvasRenderingContext2D, seconds:number, compact:boolean):void; close():void}>;

async function loadStoryTimeline(files:File[], art:Art, budget:{ pixels:number }, signal?:AbortSignal, parsed?:Timeline) {
  const documents = files.filter(f => f.name === art + '[ui].json');
  check(documents.length === 1 && documents[0].size <= 4_000_000);
  const timeline = parsed ?? parseStoryTimeline(await documents[0].text(), art);
  const dir = process.env.NODE_ENV === 'development' ? documents[0].webkitRelativePath.slice(0, -documents[0].name.length) : '';
  const images:Images = new Map();
  const pages = new Map<number,File>();
  const drawers:Drawers = new Map();
  const sampler = createStorySampler(images);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    drawers.forEach(layer => layer.close());
    sampler.close();
    images.forEach(image => image.close());
    drawers.clear();
    images.clear();
  };
  try {
    for (const id of timeline.sources) {
      signal?.throwIfAborted();
      const path = timeline.scene.textures[id];
      const matches = files.filter(file => process.env.NODE_ENV === 'development' && file.webkitRelativePath
        ? file.webkitRelativePath === dir + path : file.name === path.split('/')[1]);
      const file = matches[0];
      check(matches.length === 1 && file.size <= 16_000_000 && file.size >= 24);
      const header = new DataView(await file.slice(0, 24).arrayBuffer());
      check(header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a && header.getUint32(12) === 0x49484452);
      const w = header.getUint32(16), h = header.getUint32(20);
      budget.pixels -= w * h;
      check(w > 0 && h > 0 && w <= 8192 && h <= 8192 && budget.pixels >= 0);
      images.set(id, await createImageBitmap(file,{ premultiplyAlpha:'premultiply' }));
      pages.set(id, file);
    }
    const scene = timeline.scene;
    for (const [id,layer] of scene.nodes.entries()) {
      signal?.throwIfAborted();
      if (layer.skeleton) {
        const page = pages.get(layer.skeleton.tex);
        check(page && scene.nativeExport);
        const { createStorySpine } = await import('./storyPanelSpine');
        drawers.set(id, await createStorySpine(layer.skeleton, page));
      } else if (layer.particles && scene.nativeExport) {
        drawers.set(id, createStoryEmitter(layer.particles, images, sampler));
      }
    }
    const draw = makePlayer(timeline, images, drawers, sampler);
    return { art, close, draw, get closed() { return closed; }, looping:scene.autoplay.length > 0 || drawers.size > 0 };
  } catch (error) {
    close();
    throw error;
  }
}
export type StoryTimeline = Awaited<ReturnType<typeof loadStoryTimeline>>;

function privateSequence(art:Art) {
  check(process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA === '1' &&
    /^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname));
  const prefix = '/__local-story/illustrations/' + art + '/' + art + '[ui]';
  async function fetchFile(path:string, name:string, max:number, signal:AbortSignal) {
    const response = await fetchAsset(prefix + path, { signal, cache:'no-store', credentials:'omit', redirect:'error', mode:'same-origin' });
    check(response.ok && Number(response.headers.get('content-length')) <= max);
    const blob = await response.blob();
    check(blob.size <= max);
    return new File([blob], name, { type:blob.type });
  }
  return {
    count:undefined,
    document:(signal:AbortSignal) => fetchFile('.json', art + '[ui].json', motionLimits.document, signal),
    texture:(i:number, signal:AbortSignal) => fetchFile('/' + i + '.png', i + '.png', motionLimits.texture, signal),
  };
}

/** One scene at a time, two outstanding texture requests at most. A bad
 * scene aborts its remaining reads without cancelling the next scene. */
export async function fetchStorySequence(art:Art, signal:AbortSignal) {
  check(Object.hasOwn(entrySeconds, art));
  const source = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA === '1'
    ? privateSequence(art) : storyMotion?.illustration(art);
  check(source);
  signal.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, { once:true });
  try {
    const doc = await source.document(controller.signal);
    const timeline = parseStoryTimeline(await doc.text(), art);
    const { textures } = timeline.scene;
    check(source.count === undefined || source.count === textures.length && source.count === timeline.sources.size);
    check(textures.every((name, i) => name === art + '[ui]/' + i + '.png'));
    const files = [doc];
    const pending = timeline.sources.values();
    async function read() {
      for (const i of pending) {
        controller.signal.throwIfAborted();
        files.push(await source!.texture(i, controller.signal));
      }
    }
    await Promise.all([read(), read()]);
    return await loadStoryTimeline(files, art, { pixels:motionLimits.pixels }, controller.signal, timeline);
  } finally {
    controller.abort();
    signal.removeEventListener('abort', stop);
  }
}

/** A directory can contain both sides of a scripted handoff. A flat file
 * selection is always scoped to one key to avoid ambiguous texture IDs. */
export async function loadStorySequences(files:File[], art:Art) {
  check(files.length <= 2048);
  const keys = new Set([art]);
  if (process.env.NODE_ENV === 'development' && files[0]?.webkitRelativePath) {
    for (const key of Object.keys(entrySeconds) as Art[]) {
      if (files.some(f => f.name === key + '[ui].json')) keys.add(key);
    }
  }
  const players = new Map<Art,StoryTimeline>();
  const close = () => players.forEach(player => player.close());
  const budget = { pixels:48_000_000 };
  try {
    for (const key of keys) players.set(key, await loadStoryTimeline(files, key, budget));
    return { players, close };
  } catch (error) {
    close();
    throw error;
  }
}

// A 2-by-4 orthographic projection retains the projected Z axis through
// nested rotations. Draw order stays the authored canvas hierarchy.
const viewport = [1,0,0,0, 0,-1,0,720];
const previewViewport = viewport.map(value => value/2);
const smallViewport = viewport.map(value => value*3/8);
export function projectStoryLayer(out:number[], parent:number[], x:number, y:number, z:number,
  sx:number, sy:number, sz:number, rx:number, ry:number, rz:number, rw:number) {
  const k = 2/(rx*rx + ry*ry + rz*rz + rw*rw || 1);
  for (let j = 0; j < 8; j += 4) {
    const a = parent[j], b = parent[j+1], c = parent[j+2];
    out[j] = sx*(a + k*(-a*(ry*ry+rz*rz) + b*(rx*ry+rz*rw) + c*(rx*rz-ry*rw)));
    out[j+1] = sy*(b + k*(a*(rx*ry-rz*rw) - b*(rx*rx+rz*rz) + c*(ry*rz+rx*rw)));
    out[j+2] = sz*(c + k*(a*(rx*rz+ry*rw) + b*(ry*rz-rx*rw) - c*(rx*rx+ry*ry)));
    out[j+3] = a*x + b*y + c*z + parent[j+3];
  }
}

function makePlayer({ scene, children, roots }:Timeline, images:Images, drawers:Drawers, sampler:StorySampler) {
  let live = 0;
  let slowFrames = 0, deepFrames = 0, lastStart = 0;
  let compact = false, surfaceWidth = 1280, projection = viewport;
  const values = scene.nodes.map(():Record<string,number> => ({}));
  const projections = scene.nodes.map(() => Array<number>(8));
  const entries = scene.entries.map(index => scene.clips[index]);
  let selected = entries[0];
  const maskBudget = { pixels:8_000_000 };
  let bufferBudget = 12_000_000;
  const scratch = document.createElement('canvas').getContext('2d');
  function prepare(g:Graphic) {
    const plan = storyMaterialPlan(g.material ?? {});
    const fallback = () => plan.masks.flatMap(mask => {
      const image = images.get(mask.texture.tex);
      const paint = image && prepareStoryMask(mask, image, maskBudget);
      return paint ? [paint] : [];
    });
    return { ...plan, fallback, cpu:undefined as ReturnType<typeof fallback>|undefined,
      last:'', buffer:null as CanvasRenderingContext2D|null };
  }
  const prepared = new WeakMap<Graphic, ReturnType<typeof prepare>>();
  function sample(clip:Clip, seconds:number) {
    for (const {node, prop, keys} of clip.tracks) values[node][prop] = sampleStoryTrack(keys, seconds);
  }
  function drawGraphic(ctx:CanvasRenderingContext2D, g:Graphic, v:Record<string,number>, width:number, height:number, node:Layer) {
    const [r, green, b, a] = g.color;
    ctx.globalAlpha *= unit(v['color.a'] ?? a);
    if (!ctx.globalAlpha || width <= 0 || height <= 0) return;
    if (g.material?.blend?.[1] === 1) ctx.globalCompositeOperation = 'lighter';
    const rgb = [v['color.r'] ?? r, v['color.g'] ?? green, v['color.b'] ?? b].map(unit);
    if (!g.sprite && (g.material?.name === 'frame' || g.material?.name === 'glow')) {
      sampler.flush();
      drawOverlay(ctx, g.material, v, width, height, 'rgb(' + rgb.map(c => Math.round(c*255)).join(',') + ')');
      return;
    }
    let plan = prepared.get(g);
    if (!plan) { plan = prepare(g); prepared.set(g,plan); }
    const { color, intensity, control, masks, base } = plan;
    const multiplier = rgb.map((value,i) => color[i]*intensity*(control ? 1 : value));
    const tint = multiplier.map(value => Math.round(255*unit(value)));
    const fill = 'rgb(' + tint.join(',') + ')';
    ctx.globalAlpha *= unit(color[3]);
    const source = g.sprite ?? base;
    const image = source && images.get(source.tex);
    if (!image && !masks.length) {
      if (!g.material) {
        // The compiler reserves explicit null for an unresolved sprite
        // (e.g. scene_02/darken). Its coverage is unknown. Use midpoint
        // coverage with the authored tint instead of obscuring the shot.
        // Genuine flat blockers omit sprite and keep the full opacity.
        if (scene.nativeExport && g.sprite === null) ctx.globalAlpha *= .5;
        sampler.flush();
        ctx.fillStyle = fill;
        ctx.fillRect(0,0,width,height);
      }
      return;
    }
    const [u, bottom, right, top] = g.sprite?.uv ?? [0,0,1,1];
    const x = (image?.width ?? width)*u, y = (image?.height ?? height)*(1-top);
    const w = (image?.width ?? width)*(right-u), h = (image?.height ?? height)*(top-bottom);
    if (w <= 0 || h <= 0) return;
    if (g.preserveAspect) {
      const scale = Math.min(width/w, height/h);
      ctx.translate((width - scale*w)/2, (height - scale*h)/2);
      width = scale*w; height = scale*h;
    }
    ctx.translate(0, height);
    ctx.scale(1, -1);
    const offsetEnabled = !!node.properties?._vector4Property1?.enable;
    const frame = plan.sampler && g.material && { material:g.material,
      plan, sprite:g.sprite, seconds:Math.floor(live*30)/30, channels:v, offsetEnabled, rgb, tint:multiplier };
    if (compact && frame && sampler.draw(ctx,frame,width,height)) return;
    sampler.flush();
    const white = tint.every(c => c === 255);
    if (image && (white && !masks.length && !plan.sampler || !scratch)) {
      ctx.drawImage(image, x, y, w, h, 0, 0, width, height);
      return;
    }
    const preview = compact && plan.moving;
    const fullW = Math.max(1, Math.min(1280, Math.ceil(masks.length ? Math.max(w,width) : w)));
    const fullH = Math.max(1, Math.min(720, Math.ceil(masks.length ? Math.max(h,height) : h)));
    const tw = preview ? Math.min(fullW,surfaceWidth) : fullW;
    const th = preview ? Math.min(fullH,surfaceWidth*9/16) : fullH;
    if (!plan.buffer && fullW*fullH <= bufferBudget) {
      bufferBudget -= fullW*fullH;
      plan.buffer = document.createElement('canvas').getContext('2d');
    }
    const layer = plan.buffer ?? scratch;
    if (!layer) return;
    const key = (control ? rgb.map(c => Math.round(255*c)).join(',') : fill)
      + (plan.moving ? '/' + Math.floor(live*30) : '') + (plan.lens ? '/' + JSON.stringify(v) : '')
      + '/' + surfaceWidth;
    const resized = layer.canvas.width !== tw || layer.canvas.height !== th;
    if (resized) { layer.canvas.width = tw; layer.canvas.height = th; }
    if (!plan.buffer || resized || plan.last !== key) {
      const sampled = frame && sampler.draw(layer,frame);
      if (!sampled && plan.lens && image) {
        drawLens(ctx,image,v,width,height,offsetEnabled);
        return;
      }
      if (!sampled) {
        layer.globalCompositeOperation = 'copy';
        layer.fillStyle = fill;
        if (image) {
          layer.drawImage(image, x, y, w, h, 0, 0, tw, th);
          if (!white) {
            layer.globalCompositeOperation = 'multiply';
            layer.fillRect(0, 0, tw, th);
            layer.globalCompositeOperation = 'destination-in';
            layer.drawImage(image, x, y, w, h, 0, 0, tw, th);
          }
        } else layer.fillRect(0,0,tw,th);
        for (const mask of plan.cpu ??= plan.fallback()) mask(layer, tw, th, rgb, live);
      }
      plan.last = key;
    }
    ctx.drawImage(layer.canvas, 0, 0, width, height);
  }

  function paint(ctx:CanvasRenderingContext2D, id:number, pw:number, ph:number) {
    const node = scene.nodes[id], v = values[id];
    if ((v.active ?? Number(node.active)) < .5) return;
    const { anchorMin:min, anchorMax:max, sizeDelta, pivot, anchoredPosition, rot, scale, graphic } = node;
    const width = (max[0]-min[0])*pw + sizeDelta[0], height = (max[1]-min[1])*ph + sizeDelta[1];
    // A RectTransform can export both channels for one translation.
    // Anchored coordinates win. The canvas uses hierarchy order for depth.
    const x = min[0]*pw + pivot[0]*(width - sizeDelta[0]) + (v['anchoredPosition.x'] ?? v['localPosition.x'] ?? anchoredPosition[0]);
    const y = min[1]*ph + pivot[1]*(height - sizeDelta[1]) + (v['anchoredPosition.y'] ?? v['localPosition.y'] ?? anchoredPosition[1]);
    const rx = v['rot.x'] ?? rot[0], ry = v['rot.y'] ?? rot[1], rz = v['rot.z'] ?? rot[2], rw = v['rot.w'] ?? rot[3];
    const m = projections[id];
    projectStoryLayer(m,node.parent === null ? projection : projections[node.parent],x,y,v['localPosition.z'] ?? node.z ?? 0,
      v['localScale.x'] ?? scale[0],v['localScale.y'] ?? scale[1],v['localScale.z'] ?? scale[2],rx,ry,rz,rw);
    ctx.save();
    ctx.globalAlpha *= unit(v.alpha ?? node.alpha ?? 1);
    ctx.setTransform(m[0],m[4],m[1],m[5],m[3],m[7]);
    const drawer = drawers.get(id);
    if (drawer && ctx.globalAlpha) {
      sampler.flush();
      drawer.draw(ctx, live, compact);
    }
    ctx.translate(-pivot[0]*width, -pivot[1]*height);
    m[3] -= m[0]*pivot[0]*width + m[1]*pivot[1]*height;
    m[7] -= m[4]*pivot[0]*width + m[5]*pivot[1]*height;
    if (node.clip) {
      sampler.flush();
      const [l,b,r,t] = node.clip.padding;
      ctx.beginPath();
      ctx.rect(l, b, width-l-r, height-b-t);
      ctx.clip();
    }
    if (graphic?.enabled) {
      ctx.save();
      drawGraphic(ctx, graphic, v, width, height, node);
      ctx.restore();
    }
    if (ctx.globalAlpha) for (const child of children[id]) paint(ctx, child, width, height);
    if (node.clip) sampler.flush();
    ctx.restore();
  }

  return (ctx:CanvasRenderingContext2D, fraction:number, playback?:number, moving = playback != null, entryIndex = 0) => {
    // Each AVG display scrubs a single entry. Reset properties on a clip
    // switch so a later entry cannot affect a backward seek.
    check(index(entryIndex, entries.length));
    if (selected !== entries[entryIndex]) {
      for (const { node, prop } of selected.tracks) delete values[node][prop];
      selected = entries[entryIndex];
    }
    // Software WebGL can spend more than one frame copying each texture.
    // Reduce moving surfaces only after repeated over-budget frames.
    // Static seeks and reduced motion always use full resolution.
    const start = performance.now();
    compact = moving && slowFrames >= 2;
    // All backing sizes are 16:9. CSS does the final scale and object
    // positioning, so there is no intermediate full-size canvas blit.
    projection = !compact ? viewport : deepFrames < 3 ? previewViewport : smallViewport;
    surfaceWidth = !compact ? 1280 : deepFrames < 3 ? 640 : 480;
    if (ctx.canvas.width !== surfaceWidth || ctx.canvas.height !== surfaceWidth*9/16) {
      ctx.canvas.width = surfaceWidth;
      ctx.canvas.height = surfaceWidth*9/16;
    }
    sampler.resolution(surfaceWidth);
    const seconds = selected.length * unit(fraction);
    live = playback ?? seconds;
    sample(selected, seconds);
    for (const {clip} of scene.autoplay) sample(scene.clips[clip], live % scene.clips[clip].length);
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    for (const root of roots) paint(ctx, root, 1280, 720);
    sampler.flush();
    // RAF cadence includes deferred canvas work. Exclude long gaps when
    // the reader was not playing, e.g. after coming back to this tab.
    const gap = start-lastStart;
    const cost = Math.max(performance.now()-start,lastStart && gap < 260 ? gap : 0);
    if (moving && !compact) slowFrames = cost > 40 ? slowFrames+1 : 0;
    if (compact && deepFrames < 3) deepFrames = cost > 75 ? deepFrames+1 : 0;
    lastStart = moving ? start : 0;
    return { seconds, live };
  };
}
