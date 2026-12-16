import { useEffect, useRef, type PointerEvent } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { assetAudioUrl, fetchAsset, loadAssetImage, retryAssetAudioOnNextPress, retryAssetMedia } from '@/lib/assets/assetRetry';
import { alphaBox, visibleWorldBox, posterView, type ArtworkBox } from '@/lib/skins/artworkFraming';
import { selectableAnimations, voiceActionEnd, voiceAnimation, VoiceChoreography } from '@/lib/skins/dynamicPlayback';
import { artworkVoicePack, type ArtworkVoicePack } from '@/lib/skins/artworkVoices';
import type { spine as Spine } from '@/lib/vendor/spine-3.8/spine-webgl';
import { premultipliedTexture } from '@/lib/spine/premultipliedTexture';
import {
  ANIMATION_MIX, HANDOVER_SECONDS, INTRO_ANIMATION, TOUCH_ANIMATION, cameraAt, coveredColumns, coveredFrame, entranceBackground, entranceFrame, entranceTime, fadesAt, handoverIn, handoverOut,
  openingPlan, parseDynamicModel, pressPlan, restingView, viewBetween, viewOver, type DynamicModel, type ScreenBox, type View,
} from '@/lib/skins/dynamicArt';
import { layerClock, parseDynamicLayers, partRanges, type DynamicLayers, type LayerClock } from '@/lib/skins/dynamicLayers';
import { parseParticleText, type ParticleDocument, type ParticleSystemData } from '@/lib/skins/particleData';
import { followPlacement } from '@/lib/skins/particleGeometry';
import { ACTION_END, MODEL_SEED, ParticleDirector } from '@/lib/skins/particleSim';
import { createLayerRenderer, type LayerRenderer } from './dynamicLayerRenderer';
import { createParticleRenderer, type ParticleRenderer } from './particleRenderer';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SKINS_TEXT } from './strings';

/*
 * One animated artwork (a dynamic illustration), drawn with the official Spine 3.8 runtime into
 * a canvas over the still picture in the focused artwork view (SkinZoomOverlay).
 *
 * Loaded only when the reader presses Animated: SkinZoomOverlay brings this file in with
 * next/dynamic, and this file brings in the runtime (lib/vendor/spine-3.8) with import() once it
 * mounts, so neither is ever part of a page's bundle (scripts/tests/test-dynamic-art.ts). Then
 * the model: model.json, its skeleton, atlas and texture pages, from the folder model.json is in
 * (arkpedia-l2d-assets at a pinned commit; the R2 reader answers with CORS, which a
 * WebGL texture needs). The textures are premultiplied at import, so they are drawn that way.
 *
 * An outfit with an entrance (model.json `entrance`) also loads that sequence: a second skeleton,
 * drawn in the illustration's coordinates with the same camera, and its soundtrack. Intro plays
 * it, then the illustration's Start, then Idle, as the game does; while the soundtrack plays, the
 * entrance follows the soundtrack's clock, so the two stay together. It is seen through the game's
 * own camera (model.json entrance.camera: its pans, zooms, roll and the full-screen fades that hide
 * its cuts, drawn as a veil over the canvas), and the view then settles onto the illustration's
 * framing as the hand-over colour clears.
 *
 * An entrance exported with its scene (model.json entrance.layers, in the folder's `entrance/`: the room,
 * lights, fire and sparks the game draws around its skeleton) draws it with the same layer and particle
 * renderers as the illustration, on the entrance's own clock, over its camera's clear colour
 * (entrance.background). While it plays, the canvas fills the whole view as the game fills the screen
 * (the camera's height kept, its width from the view's aspect, lib/skins/dynamicArt.ts entranceFrame),
 * the controls on a shade over it; where the scene ends inside the view (past its maxAspect, past the columns
 * it is measured to cover on a view wider than 16:9, coveredFrame; a portrait phone's band; or an older
 * model's bare skeleton) it melts into a backdrop of its own colours, blurred, its edges carried on outwards.
 * The illustration takes over at the game's time (entrance.end, or for an older model a beat after the
 * fades cover the screen for good, entranceTime) and settles from the whole view into the still
 * picture's box; a press that cuts the entrance short settles the same way. The soundtrack plays on.
 *
 * The illustration prefab's own mesh layers (model.json `layers`: the skies, windows, frames and
 * glows the game draws with the skeleton, lib/skins/dynamicLayers.ts) load with the rest and draw in
 * the game's order around the skeleton's parts (SkeletonPartsRenderer slot ranges), each with its
 * blend, on its own timeline, on the bone it follows, and the Interact/Special/Start groups only while
 * their animation plays. Layers drawn with one of the game's effect shaders (flow distortion,
 * dissolve, ramps, vertex noise) go through programs ported from that shader's GLSL, one that does
 * not build here leaving only its own layers out. Under reduced motion they stand at their first
 * frame. The view frames the skeleton and its layers together. A layers file that fails to load
 * only leaves them out.
 *
 * Its particle systems (layers.json's pointer to layerParticles.json, lib/skins/particleData.ts) are
 * simulated on the CPU (lib/skins/particleSim.ts's director, on the layers' clock: a group's systems
 * while its animation plays, a fixed 1/60 s step, ACTION_END when an action ends) and drawn where
 * layers.json's particle runs stand (components/skins/particleRenderer.ts). The file and the idle
 * textures load beside the layers; the first frame waits for them at most PARTICLE_GRACE_MS after
 * everything else is ready, and if they come later they fade in over PARTICLE_FADE_MS, already
 * prewarmed. An action's textures load in the background (its systems draw once they are in). Under
 * reduced motion the looping idle systems stand still at 3 s (the director's REDUCED_STILL) and a
 * pressed animation's play out and stop. A particle file or texture that fails to load, or a program
 * that does not build, only leaves particles out.
 *
 * Closing the view unmounts this: the loop stops, the textures, buffers and shaders are freed, the
 * soundtrack stops and the WebGL context is let go (WEBGL_lose_context), so a reader who opens
 * twenty outfits does not hold twenty contexts.
 */

export type DynamicArtworkStatus =
  | { kind: 'loading' }
  /** The first frame is on the canvas: the still picture can step aside. `sound`: the outfit's
   *  entrance has a soundtrack (the view then offers a Sound switch). */
  | { kind: 'ready'; animations: string[]; labels: Record<string, string>; sound: boolean;
      /** A voice line with no title of its own, by animation: its number, which the view words. */
      dialogues: Record<string, number>;
      voiceLanguages: { value: string; label: string }[]; voiceLanguage: string | null }
  /** Why the animated art cannot be shown, which the view words. */
  | { kind: 'error'; reason: 'webgl' | 'load' };

interface Props {
  /** The model.json URL, from the page's pointer (data/dynamic-art.json). */
  model: string;
  /** The still image used to keep the two views in the same frame. */
  poster: string;
  /** The artwork's name, for the canvas's accessible name. */
  label: string;
  /** The still picture's zoom and pan as a CSS transform: the canvas takes the same one. */
  transform: string;
  /** The zoom factor, so the canvas draws at a resolution that keeps up with it (to a cap). */
  scale: number;
  /** A button press: play this animation. A new id plays it again. */
  request: { name: string; id: number } | null;
  /** Whether the entrance's soundtrack is heard (the view's Sound switch). */
  sound: boolean;
  volume: number;
  voiceOperator?: string;
  voiceLanguage: string;
  onStatus: (status: DynamicArtworkStatus) => void;
  /** The animation now playing, for the buttons' pressed state; null while it stands still. */
  onPlaying: (name: string | null) => void;
}

interface Player {
  press: (name: string) => void;
  resize: () => void;
  setSound: (on: boolean) => void;
  setVolume: (volume: number) => void;
  setVoiceLanguage: (language: string) => void;
  dispose: () => void;
}

type SpineRuntime = typeof Spine;

async function fetchOk(url: string, signal: AbortSignal): Promise<Response> {
  const response = await fetchAsset(url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response;
}

function loadImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  // Cross-origin pixels may only reach WebGL through CORS.
  return loadAssetImage(url, { crossOrigin: 'anonymous', signal });
}

type SkeletonPart = Pick<DynamicModel, 'skeleton' | 'atlas' | 'textures'>;

/** One skeleton's files (the illustration's or the entrance's), fetched side by side. */
async function loadSkeleton(part: SkeletonPart, file: (name: string) => string, signal: AbortSignal) {
  const [skeleton, atlas, pages] = await Promise.all([
    fetchOk(file(part.skeleton.file), signal).then((response): Promise<ArrayBuffer | string> => part.skeleton.format === 'binary' ? response.arrayBuffer() : response.text()),
    fetchOk(file(part.atlas.file), signal).then((response) => response.text()),
    Promise.all(part.textures.map(async (texture) => [texture.file, await loadImage(file(texture.file), signal)] as const)),
  ]);
  return { skeleton, atlas, pages: new Map(pages) };
}

/** The still picture's visible box, from one small alpha mask, and a thumbnail of it (POSTER_THUMB wide) for an
 *  entrance's backdrop; no full-resolution image pixels are retained. */
async function loadPoster(url: string, signal: AbortSignal): Promise<{ bounds: ArtworkBox | null; thumb: HTMLCanvasElement | null }> {
  try {
    const image = await loadImage(url, signal);
    const mask = document.createElement('canvas');
    const density = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    mask.width = Math.max(1, Math.round(image.naturalWidth * density));
    mask.height = Math.max(1, Math.round(image.naturalHeight * density));
    const context = mask.getContext('2d', { willReadFrequently: true });
    if (!context) return { bounds: null, thumb: null };
    context.drawImage(image, 0, 0, mask.width, mask.height);
    const thumb = document.createElement('canvas');
    thumb.width = POSTER_THUMB;
    thumb.height = Math.max(1, Math.round((POSTER_THUMB * mask.height) / mask.width));
    thumb.getContext('2d')?.drawImage(mask, 0, 0, thumb.width, thumb.height);
    return { bounds: alphaBox(context.getImageData(0, 0, mask.width, mask.height).data, mask.width, mask.height), thumb };
  } catch { return { bounds: null, thumb: null }; }
}

/** The soundtrack, ready to play from its start (a failure only means a silent entrance). */
function loadAudio(url: string, signal: AbortSignal): Promise<HTMLAudioElement | null> {
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  audio.preload = 'auto';
  signal.addEventListener('abort', () => { audio.removeAttribute('src'); audio.load(); }, { once: true });
  return new Promise((resolve) => {
    audio.addEventListener('canplaythrough', () => resolve(audio), { once: true });
    // A false 404 is tried again at another encoding of the file (lib/assets/assetRetry.ts).
    audio.addEventListener('error', () => { if (signal.aborted || !retryAssetMedia(audio)) resolve(null); });
    audio.src = url;
    audio.load();
  });
}

/** How long the first frame waits for the particles after everything else is ready, and how long they fade in
 *  when they come after it (plan section 4). */
const PARTICLE_GRACE_MS = 1500;
const PARTICLE_FADE_MS = 400;

/** The particle file and its textures: the idle ones loaded, an action's (Start, Interact, Special) still
 *  loading, each image or null when it fails. */
interface ParticleFiles {
  doc: ParticleDocument;
  idle: Map<number, HTMLImageElement>;
  later: { index: number; image: Promise<HTMLImageElement | null> }[];
}

/** The particles: the file and the idle textures (null, and particles left out, when either fails to load). */
async function loadParticles(file: string, layerTextures: number, url: (name: string) => string, signal: AbortSignal): Promise<ParticleFiles | null> {
  try {
    const doc = parseParticleText(await (await fetchOk(url(file), signal)).text(), layerTextures);
    if (doc.skipped.length) console.warn('[particles] systems this reader does not draw were left out:', doc.skipped.length);
    const at = (i: number) => layerTextures + i;
    const later = doc.textures.flatMap((texture, i) => (texture.phase === 'idle' ? [] : [{
      index: at(i), image: loadImage(url(texture.file), signal).catch((error: unknown) => {
        if (!signal.aborted) console.warn('[particles] a texture could not be loaded; its systems are left out', texture.file, error);
        return null;
      }),
    }]));
    const idle = new Map(await Promise.all(doc.textures.flatMap((texture, i) => (texture.phase === 'idle' ? [loadImage(url(texture.file), signal).then((image) => [at(i), image] as const)] : []))));
    return { doc, idle, later };
  } catch (error) {
    if (!signal.aborted) console.warn('[particles] the particles could not be loaded; the artwork plays without them', error);
    return null;
  }
}

/** The mesh layers and their textures (named relative to layers.json: the model's folder, or its `entrance/`),
 *  and their particles (loading beside the textures, never waited on here); null (the artwork plays without
 *  them) when the layers fail to load. */
async function loadLayers(file: string, signal: AbortSignal): Promise<{ layers: DynamicLayers; images: HTMLImageElement[]; particles: Promise<ParticleFiles | null> | null } | null> {
  const url = (name: string) => new URL(name, file).href;
  try {
    const layers = parseDynamicLayers(await (await fetchOk(file, signal)).json());
    if (layers.skipped) console.warn('[dynamic art] layers this reader does not understand were left out:', layers.skipped);
    const particles = layers.particles ? loadParticles(layers.particles.file, layers.textures.length, url, signal) : null;
    const images = await Promise.all(layers.textures.map((texture) => loadImage(url(texture.file), signal)));
    return { layers, images, particles };
  } catch (error) {
    if (signal.aborted) throw error;
    console.warn('[dynamic art] the layers could not be loaded; the artwork plays without them', error);
    return null;
  }
}

/** The model's files, fetched side by side from the folder its model.json is in: the
 *  illustration, its mesh layers, and its entrance, the entrance's own layers and its soundtrack when it has one. */
async function loadModel(url: string, signal: AbortSignal, operator: string | undefined, resolveUrl: (url: string) => string, poster: string) {
  url = resolveUrl(url);
  const model = parseDynamicModel(await (await fetchOk(url, signal)).json());
  const file = (name: string) => new URL(name, url).href;
  const voicePacks: ArtworkVoicePack[] = operator && model.playback?.voiceActions.length ? await fetchOk(`/api/artwork-voices?operator=${encodeURIComponent(operator)}&skinId=${encodeURIComponent(model.skinId.replace(/\^sp_dyn$/, ''))}&languages=all`, signal)
    .then(r => r.json()).then((packs: ArtworkVoicePack[]) => packs.map(pack => ({ ...pack,
      voices: pack.voices.filter(voice => model.playback!.voiceActions.some(action => action.id === voice.id))
        .map(voice => ({ ...voice, url: resolveUrl(voice.url) })),
    })).filter(pack => pack.voices.length > 0)).catch(() => []) : [];
  const [illustration, entrance, audio, layers, entranceLayers, still] = await Promise.all([
    loadSkeleton(model, file, signal),
    model.entrance ? loadSkeleton(model.entrance, file, signal) : null,
    model.entrance?.audio ? loadAudio(file(model.entrance.audio.file), signal) : null,
    model.layers ? loadLayers(file(model.layers.file), signal) : null,
    model.entrance?.layers ? loadLayers(file(model.entrance.layers.file), signal) : null,
    loadPoster(resolveUrl(poster), signal),
  ]);
  return { model, ...illustration, entrance, audio, layers, entranceLayers, voicePacks, posterBounds: still.bounds, posterThumb: still.thumb };
}

type SpineContext = InstanceType<SpineRuntime['webgl']['ManagedWebGLRenderingContext']>;

/** A skeleton and its animation state, read from loaded files. */
function readSkeleton(spine: SpineRuntime, context: SpineContext, files: Awaited<ReturnType<typeof loadSkeleton>>, track: Spine.TextureAtlas[]) {
  const atlas = new spine.TextureAtlas(files.atlas, (page) => {
    const image = files.pages.get(page);
    if (!image) throw new Error(`The atlas names a page model.json does not list: ${page}`);
    return premultipliedTexture(spine, context, image);
  });
  track.push(atlas);
  const loader = new spine.AtlasAttachmentLoader(atlas);
  const data = typeof files.skeleton === 'string'
    ? new spine.SkeletonJson(loader).readSkeletonData(files.skeleton)
    : new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(files.skeleton));
  const skeleton = new spine.Skeleton(data);
  skeleton.setToSetupPose();
  skeleton.updateWorldTransform();
  const stateData = new spine.AnimationStateData(data);
  stateData.defaultMix = ANIMATION_MIX;
  return { data, skeleton, state: new spine.AnimationState(stateData) };
}

/** A scene's layers and particles as loaded (loadLayers). */
type LayerFiles = NonNullable<Awaited<ReturnType<typeof loadLayers>>>;

/** A scene's particles: in within the grace (drawn from the first frame), else still loading (they fade in
 *  when they come), or none. */
interface ParticleArrival { ready: ParticleFiles | null; later: Promise<ParticleFiles | null> | null }

/** A skeleton with the prefab's mesh layers and particle systems around it, drawn in the game's order: the
 *  illustration, and an entrance exported with its own (model.json entrance.layers: its room, lights, fire). */
interface Scene {
  /** Null when it has none, or they could not be set up here: the skeleton then draws alone. */
  readonly layers: DynamicLayers | null;
  /** Draws it with the camera as `renderer` has it (call between frames, after the skeleton's pose is set). */
  draw: (renderer: Spine.webgl.SceneRenderer, clock: LayerClock, particles: boolean) => void;
  /** The particles one frame: stepped on the layers' clock, then expanded and uploaded for draw(). */
  step: (clock: LayerClock, delta: number, now: number, viewHeight: number) => void;
  /** Late particles are fading in (the loop runs on for them). */
  fading: () => boolean;
  /** The particles from their start again (an entrance played again). */
  restart: () => void;
  dispose: () => void;
}

function createScene(context: SpineContext, skeleton: Spine.Skeleton, files: LayerFiles | null, particles: ParticleArrival,
  options: { reduced: boolean; late: () => void; disposed: () => boolean }): Scene {
  let layers = files?.layers ?? null;
  let layerRenderer: LayerRenderer | null = null;
  let particleRenderer: ParticleRenderer | null = null;
  if (files) {
    // A layer program that fails to build (or a lost context) leaves the layers out; the skeleton still plays.
    try {
      layerRenderer = createLayerRenderer(context, files.layers, files.images, skeleton);
    } catch (error) {
      console.warn('[dynamic art] layers left out', error);
      layerRenderer = null;
      layers = null;
    }
  }
  // How many skeleton parts the ranges are worked out for (the parts are numbered from 0).
  const parts = layers ? layers.draw.reduce((most, entry) => (entry.kind === 'part' ? Math.max(most, entry.index + 1) : most), 0) : 0;
  // The particle systems: their simulation on the layers' clock and their renderer, once the file is in.
  let director: ParticleDirector | null = null;
  let particleDoc: ParticleDocument | null = null;
  // When late particles began to fade in (performance.now()), or null: shown in full.
  let fadeFrom: number | null = null;
  const directorOptions = { reduced: options.reduced, actionEnd: ACTION_END, modelSeed: MODEL_SEED, precision: 32 } as const;
  const placed = (data: ParticleSystemData) => {
    const bone = data.follow ? skeleton.findBone(data.follow.bone) : null;
    return !data.follow || (!!bone && bone.active);
  };
  const placements = (data: ParticleSystemData) => {
    const bone = data.follow ? skeleton.findBone(data.follow.bone) : null;
    return data.follow && bone && bone.active && particleDoc ? followPlacement(data.follow, bone, particleDoc.unit, data.clock.scaling) : null;
  };
  const leaveOut = (error: unknown) => {
    // Never the artwork: the particles alone are left out (and a fade in progress with them, so the loop
    // stops again under reduced motion).
    console.warn('[particles] left out', error);
    particleRenderer?.dispose();
    particleRenderer = null;
    director = null;
    fadeFrom = null;
  };
  const attach = (loaded: ParticleFiles, late: boolean) => {
    if (options.disposed() || !layers || !layerRenderer || particleRenderer) return;
    const layerTextures = layerRenderer;
    try {
      const runs = layers.draw.flatMap((entry) => (entry.kind === 'particles' ? [entry.systems] : []));
      particleRenderer = createParticleRenderer(context, loaded.doc, runs, layers.textures, (index) => layerTextures.texture(index));
      for (const [index, image] of loaded.idle) particleRenderer.addTexture(index, image);
      director = new ParticleDirector(loaded.doc, directorOptions);
      particleDoc = loaded.doc;
    } catch (error) {
      leaveOut(error);
      return;
    }
    // An action's textures, as they arrive (its systems simulate meanwhile, and draw once they are in).
    for (const { index, image } of loaded.later) {
      image.then((img) => { if (img && particleRenderer && !options.disposed()) particleRenderer.addTexture(index, img); }, () => {});
    }
    // Late (after the first frame): fade in; under reduced motion they simply appear, drawn once.
    fadeFrom = late && !options.reduced ? performance.now() : null;
    if (late) options.late();
  };
  // Drawn from the first frame when they came in time, else faded in when they come.
  if (particles.ready) attach(particles.ready, false);
  else particles.later?.then((loaded) => { if (loaded) attach(loaded, true); }, () => {});

  return {
    layers,
    draw(scene, clock, withParticles) {
      if (!layers || !layerRenderer) {
        scene.begin();
        scene.drawSkeleton(skeleton, true);
        scene.end();
        return;
      }
      // The game's order: each skeleton part's slot range, and the layers and particle runs around them. The
      // skeleton's batcher is ended once before a stretch of layers and runs, and begun again for the next part.
      const ranges = partRanges(skeleton.drawOrder.map((slot) => ({ name: slot.data.name, index: slot.data.index, active: slot.bone.active })), layers.separators, parts);
      // The batcher updates the camera when it begins; a layer or run before the first part needs this frame's too.
      scene.camera.update();
      const projection = scene.camera.projectionView.values;
      let open = false;
      for (const entry of layers.draw) {
        if (entry.kind === 'part') {
          if (!open) { scene.begin(); open = true; }
          const range = ranges[entry.index];
          if (range && parts === 1 && !layers.separators.length) scene.drawSkeleton(skeleton, true);
          else if (range) scene.drawSkeleton(skeleton, true, range[0], range[1]);
          continue;
        }
        if (open) { scene.end(); open = false; }
        if (entry.kind === 'layer') layerRenderer.draw(entry.layer, clock, projection);
        else if (withParticles) particleRenderer?.drawRun(entry.systems, projection);
      }
      if (open) scene.end();
    },
    step(clock, delta, now, viewHeight) {
      if (!director || !particleRenderer) return;
      try {
        director.frame(clock, delta, placements);
        let fade = 1;
        if (fadeFrom !== null) {
          fade = Math.min(1, (now - fadeFrom) / PARTICLE_FADE_MS);
          if (fade >= 1) fadeFrom = null;
        }
        particleRenderer.prepare(director, { viewHeight, fade, placed });
      } catch (error) {
        leaveOut(error);
      }
    },
    fading: () => fadeFrom !== null,
    restart() {
      if (particleDoc && particleRenderer) director = new ParticleDirector(particleDoc, directorOptions);
    },
    dispose() {
      particleRenderer?.dispose();
      particleRenderer = null;
      director = null;
      layerRenderer?.dispose();
      layerRenderer = null;
    },
  };
}

/** How far into an entrance's frame it melts into the backdrop where it ends inside the view: as wide as the
 *  gap between the frame's edge and the view's, at most FRAME_FEATHER_MAX of the frame along that axis, at
 *  least FRAME_FEATHER_MIN of its shorter side. Inside the frame only: past it the canvas may hold what the
 *  scene was not made to show (Condolence draws dark there). */
const FRAME_FEATHER_MAX = 0.12;
const FRAME_FEATHER_MIN = 0.06;
/** The share of the frame, along the axis it ends on, carried on past its edge as the backdrop there. */
const BACKDROP_EDGE = 0.04;
/** Measuring which columns an entrance's scene covers (coveredColumns): a copy this many pixels wide, every
 *  COVER_EVERY frames. A wider scene widens the frame at once; a narrower one moves its edges COVER_EASE of the
 *  way each measure, so a black cut does not snap the sides in. */
const COVER_WIDTH = 64;
const COVER_EVERY = 4;
const COVER_EASE = 0.5;
/** The backdrop around and under an entrance's scene (its own colours, blurred): how much of each new frame
 *  it takes, so a cut changes it over a few frames rather than flickering. */
const BACKDROP_BLEND = 0.3;
/** The backdrop's width in pixels: it is blurred and stretched over the whole view. */
const BACKDROP_WIDTH = 96;
/** The most pixels the canvas draws while the entrance fills the whole view (a 2560 x 1600 screen at 1.5x). */
const FULL_VIEW_PIXELS = 6_000_000;
/** The still picture's thumbnail's width: an entrance without its scene (a model exported before it) shows the
 *  outfit's own art under it, blurred and dimmed (POSTER_DIM), instead of black. */
const POSTER_THUMB = 96;
const POSTER_DIM = 0.55;
/** The colour under an entrance whose model names none: the view's own scrim (skins.css .skin-zoom-overlay). */
const SCRIM: [number, number, number] = [4 / 255, 7 / 255, 10 / 255];

/** Whether an entrance's frame ends inside the view (narrower or shorter than it). */
const framed = (frame: ScreenBox | null, full: ScreenBox): frame is ScreenBox =>
  !!frame && (frame.width < full.width - 1 || frame.height < full.height - 1);

/** The canvas's mask while an entrance's frame is narrower or shorter than the view: opaque inside the frame,
 *  melting to nothing across its edges, as wide as the gap allows (FRAME_FEATHER_*). Empty when the frame
 *  fills the view. */
function frameMask(frame: ScreenBox, full: ScreenBox): string {
  const least = FRAME_FEATHER_MIN * Math.min(frame.width, frame.height);
  const band = (direction: string, from: number, length: number, whole: number) => {
    const f = Math.max(least, Math.min((whole - length) / 2, length * FRAME_FEATHER_MAX));
    const px = (n: number) => `${n.toFixed(1)}px`;
    return `linear-gradient(${direction}, transparent ${px(from)}, #000 ${px(from + f)}, #000 ${px(from + length - f)}, transparent ${px(from + length)})`;
  };
  const masks: string[] = [];
  if (frame.width < full.width - 1) masks.push(band('to right', frame.x, frame.width, full.width));
  if (frame.height < full.height - 1) masks.push(band('to bottom', frame.y, frame.height, full.height));
  return masks.join(', ');
}

function createPlayer(spine: SpineRuntime, host: HTMLElement, files: Awaited<ReturnType<typeof loadModel>>, options: {
  reducedMotion: boolean;
  sound: boolean;
  volume: number;
  voiceLanguage: string;
  scale: () => number;
  onReady: (status: Extract<DynamicArtworkStatus, { kind: 'ready' }>) => void;
  onPlaying: (name: string | null) => void;
  particles: { illustration: ParticleArrival; entrance: ParticleArrival };
}): Player {
  const { model } = files;
  // The canvas lies on the still picture's box at rest; while an entrance plays it, its backdrop and its
  // veil fill the whole view (`full`), as the game fills the screen, and settle back into the box after it.
  const bleed = document.createElement('div');
  bleed.className = 'skin-zoom-bleed';
  host.appendChild(bleed);
  const backdrop = document.createElement('canvas');
  backdrop.className = 'skin-zoom-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  bleed.appendChild(backdrop);
  const canvas = document.createElement('canvas');
  canvas.className = 'skin-zoom-canvas-surface';
  bleed.appendChild(canvas);
  const context = new spine.webgl.ManagedWebGLRenderingContext(canvas, { alpha: true, premultipliedAlpha: true, antialias: true });
  const gl = context.gl;
  const atlases: Spine.TextureAtlas[] = [];
  let renderer: Spine.webgl.SceneRenderer | null = null;
  let illustration: Scene | null = null;
  let entranceScene: Scene | null = null;
  let disposed = false;
  const audio = files.audio;
  let voiceAudio: HTMLAudioElement | null = null;
  let sound = options.sound;
  let volume = options.volume;
  let voiceTimeout: ReturnType<typeof setTimeout> | null = null;
  // The entrance camera's full-screen fades and hand-over colour, over the canvas.
  const veil = document.createElement('div');
  veil.className = 'skin-zoom-canvas-veil';
  bleed.appendChild(veil);
  const release = () => {
    audio?.pause();
    if (voiceTimeout) clearTimeout(voiceTimeout);
    voiceAudio?.pause();
    voiceAudio?.removeAttribute('src');
    voiceAudio?.load();
    for (const atlas of atlases) atlas.dispose();
    illustration?.dispose();
    entranceScene?.dispose();
    renderer?.dispose();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    bleed.remove();
  };
  try {
    if (!gl) throw new Error('WebGL is not available');
    const { data, skeleton, state } = readSkeleton(spine, context, files, atlases);
    for (const mix of model.mixes) state.data.setMix(mix.from, mix.to, mix.duration);
    // The entrance: its own skeleton and state, drawn instead of the illustration while it plays.
    const entrance = files.entrance ? readSkeleton(spine, context, files.entrance, atlases) : null;
    renderer = new spine.webgl.SceneRenderer(canvas, context, true);
    const scene = renderer;
    const reduced = options.reducedMotion;
    let frameId = 0;
    const run = () => { if (!frameId) frameId = requestAnimationFrame(frame); };
    const sceneOptions = { late: () => run(), disposed: () => disposed };
    const shown: Scene = illustration = createScene(context, skeleton, files.layers, options.particles.illustration, { ...sceneOptions, reduced });
    // The entrance plays only when it is asked for or allowed to, so its layers run on its own clock, never stilled.
    const entranceShown = entranceScene = entrance ? createScene(context, entrance.skeleton, files.entranceLayers, options.particles.entrance, { ...sceneOptions, reduced: false }) : null;
    const layers = shown.layers;
    // The illustration is framed with its layers (their bounds include the skeleton's).
    const restBounds = layers?.bounds ?? model.bounds;
    let visibleArtwork: ArtworkBox | null = null;
    // How long the illustration has run since it took over (the layers' clock).
    let illustrationTime = 0;
    const allNames = selectableAnimations(data.animations.map((animation) => animation.name), model.playback);
    let voicePack = artworkVoicePack(files.voicePacks, options.voiceLanguage);
    const availableNames = () => allNames.filter(name => !voicePack || !name.startsWith('voice:')
      || voicePack.voices.some(voice => voiceAnimation(voice.id) === name));
    let names = availableNames();
    const reportReady = () => options.onReady({ kind: 'ready', animations: names,
      labels: Object.fromEntries((model.playback?.voiceActions ?? []).flatMap(action => {
        const title = voicePack?.voices.find(voice => voice.id === action.id)?.title;
        return title === undefined ? [] : [[voiceAnimation(action.id), title]];
      })),
      dialogues: Object.fromEntries((model.playback?.voiceActions ?? []).flatMap((action, i) =>
        voicePack?.voices.find(voice => voice.id === action.id)?.title === undefined ? [[voiceAnimation(action.id), i + 1]] : [])),
      sound: !!audio || !!voicePack,
      voiceLanguages: files.voicePacks.map(pack => ({ value: pack.id, label: pack.label })),
      voiceLanguage: voicePack?.id ?? null,
    });
    const hasEntrance = entrance !== null;
    let inEntrance = false;
    let then: { play: string; rest: string | null } | null = null;
    if (audio) { audio.muted = !options.sound; audio.volume = volume; }
    const entranceModel = model.entrance;
    const camera = entranceModel?.camera ?? null;
    const entranceLength = entrance?.data.findAnimation(INTRO_ANIMATION)?.duration ?? 0;
    // When the illustration takes over: the game's own time, or one worked out from the fades.
    const leaveAt = entranceModel ? entranceTime(entranceModel, entranceLength) : 0;
    // The entrance's clear colour, behind its scene (none for the prefabs' template grey: the backdrop shows).
    const background = entranceModel ? entranceBackground(entranceModel) : null;

    /* --- where the canvas lies -------------------------------------------------------------- */
    let aspect = 1;
    let mode: 'box' | 'full' = 'box';
    // The still picture's box (the host's own) and the whole view, in the host's untransformed pixels.
    let box: ScreenBox = { x: 0, y: 0, width: 0, height: 0 };
    let full: ScreenBox = box;
    const overlay = host.closest<HTMLElement>('.skin-zoom-overlay');
    const measure = () => {
      box = { x: 0, y: 0, width: host.clientWidth, height: host.clientHeight };
      full = box;
      // The offsets ignore the zoom's transform (and a slide's), so the canvas covers the view as laid out.
      let x = 0, y = 0;
      let node: HTMLElement | null = host;
      while (node && node !== overlay) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
      if (overlay && node === overlay) full = { x: -x, y: -y, width: overlay.clientWidth, height: overlay.clientHeight };
    };
    const boxAspect = () => (box.height ? box.width / box.height : 1);
    const restView = () => visibleArtwork && files.posterBounds ? posterView(visibleArtwork, files.posterBounds, boxAspect()) : restingView(restBounds, boxAspect());

    // After the entrance: from its last view onto the illustration's, the hand-over colour clearing.
    let lastView: View | null = null;
    let handover: { from: View; colour: [number, number, number, number] | null; start: number } | null = null;

    let speech: { key: string; choreography: VoiceChoreography; time: number; end: number; waiting: boolean; heard: boolean } | null = null;
    const stopSpeech = () => {
      speech = null;
      if (voiceTimeout) clearTimeout(voiceTimeout);
      voiceTimeout = null;
      voiceAudio?.pause();
      voiceAudio?.removeAttribute('src');
      voiceAudio?.load();
      voiceAudio = null;
      if (state.getCurrent(1)) state.setEmptyAnimation(1, 0.1);
    };
    state.addListener({
      start: (entry) => { if (entry.trackIndex === 0 && !speech) options.onPlaying(entry.animation.name); },
      complete: (entry) => { if (reduced && !speech && !entry.loop && state.getCurrent(0) === entry) options.onPlaying(null); },
      interrupt: () => {}, end: () => {}, dispose: () => {}, event: () => {},
    });

    /** The entrance over, at its time: the illustration takes over with what was queued after it (its Start,
     *  then Idle), settling from the entrance's last view as the hand-over colour clears. The soundtrack plays
     *  on to its own end. */
    const leaveEntrance = (now: number) => {
      if (!inEntrance || !then) return;
      inEntrance = false;
      handover = { from: lastView ?? viewOver(restView(), box, full), colour: camera ? handoverOut(camera, leaveAt) : null, start: now };
      illustrationTime = 0;
      const next = then;
      then = null;
      state.setAnimation(0, next.play, false);
      if (next.rest) state.addAnimation(0, next.rest, true, 0);
    };

    /** Plays the entrance from its start (and its soundtrack), then `play` and `rest`. */
    const startEntrance = (play: string, rest: string | null) => {
      if (!entrance) return;
      inEntrance = true;
      handover = null;
      lastView = null;
      then = { play, rest };
      entrance.skeleton.setToSetupPose();
      entrance.state.setAnimation(0, INTRO_ANIMATION, false);
      entranceShown?.restart();
      backdropFresh = true;
      options.onPlaying(INTRO_ANIMATION);
      if (audio) {
        audio.currentTime = 0;
        // A browser may refuse sound it was not asked for in a click: the entrance plays silent.
        audio.play().catch(() => {});
      }
    };
    /** Cut short by a press: the illustration settles from where the entrance was, as after its end (at once
     *  under reduced motion). */
    const stopEntrance = () => {
      if (inEntrance && !reduced) handover = { from: lastView ?? viewOver(restView(), box, full), colour: null, start: performance.now() };
      else handover = null;
      inEntrance = false;
      then = null;
      audio?.pause();
    };

    /** The entrance's own clock: the layers' Start, from its beginning. */
    const entranceClock = (): LayerClock => {
      const t = entrance?.state.getCurrent(0)?.trackTime ?? 0;
      return { playing: INTRO_ANIMATION, animationTime: t, time: t };
    };

    /** What the camera shows now, the veil's layers (bottom to top, [r, g, b, alpha]), where the entrance's
     *  frame lies (null: it fills the view) and how much the backdrop shows. */
    const framing = (now: number): { view: View; layers: [number, number, number, number][]; frame: ScreenBox | null; backdrop: number } => {
      const rest = restView();
      if (inEntrance) {
        const t = entrance?.state.getCurrent(0)?.trackTime ?? 0;
        if (!camera) return { view: lastView = viewOver(rest, box, full), layers: [], frame: null, backdrop: 1 };
        const shot = entranceFrame(cameraAt(camera, t), full, entranceModel?.maxAspect ?? null);
        lastView = shot.view;
        // A scene with no widest aspect of its own ends where it is measured to (never inside 16:9).
        if (cover) shot.frame = coveredFrame(shot.frame, full, cover);
        const layers = fadesAt(camera, t);
        const rising = handoverIn(camera, t, leaveAt);
        return { view: shot.view, layers: rising ? [...layers, rising] : layers, frame: shot.frame, backdrop: 1 };
      }
      if (handover) {
        const k = (now - handover.start) / 1000 / HANDOVER_SECONDS;
        if (k >= 1) {
          handover = null;
          return { view: rest, layers: [], frame: null, backdrop: 0 };
        }
        const colour = handover.colour;
        return { view: viewBetween(handover.from, viewOver(rest, box, full), k), layers: colour ? [[colour[0], colour[1], colour[2], colour[3] * (1 - k)]] : [], frame: null, backdrop: 1 - k };
      }
      return { view: rest, layers: [], frame: null, backdrop: 0 };
    };
    let veilCss = '';
    let maskCss = '';
    // The entrance's frame while it ends inside the view (null: it fills the view, or the box at rest).
    let shownFrame: ScreenBox | null = null;
    // The columns the entrance's scene covers, measured while it plays (only for a scene exported with its
    // layers and no maxAspect, on a view wider than 16:9); null: not measured, the frame is the whole width.
    let cover: { left: number; right: number } | null = null;
    let coverCount = 0;
    const probe = document.createElement('canvas');
    const probed = probe.getContext('2d');
    const measureCover = () => {
      if (!probed || !entranceModel?.layers || entranceModel.maxAspect != null || full.width <= full.height * (16 / 9) + 1) { cover = null; return; }
      if (cover && coverCount++ % COVER_EVERY) return;
      const w = COVER_WIDTH, h = Math.max(1, Math.round((COVER_WIDTH * canvas.height) / canvas.width));
      if (probe.width !== w || probe.height !== h) { probe.width = w; probe.height = h; }
      probed.globalCompositeOperation = 'copy';
      probed.drawImage(canvas, 0, 0, w, h);
      const measured = coveredColumns(probed.getImageData(0, 0, w, h).data, w, h, background);
      cover = cover && !backdropFresh
        ? { left: Math.min(measured.left, cover.left + (measured.left - cover.left) * COVER_EASE), right: Math.max(measured.right, cover.right + (measured.right - cover.right) * COVER_EASE) }
        : measured;
    };
    let backdropOpacity = '';
    const show = ({ view, layers, frame, backdrop: under }: ReturnType<typeof framing>) => {
      scene.camera.position.x = view.x;
      scene.camera.position.y = view.y;
      scene.camera.viewportHeight = view.height;
      scene.camera.viewportWidth = view.height * aspect;
      const roll = (view.roll * Math.PI) / 180;
      scene.camera.up.set(-Math.sin(roll), Math.cos(roll), 0);
      const css = layers.slice().reverse().map(([r, g, b, a]) => {
        const c = `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a.toFixed(3)})`;
        return `linear-gradient(${c}, ${c})`;
      }).join(', ');
      if (css !== veilCss) {
        veilCss = css;
        veil.style.background = css;
      }
      // Where the scene was not made (past its widest aspect, or above and below a portrait phone's band),
      // its edge melts into the backdrop instead of stopping on a line.
      shownFrame = mode === 'full' && framed(frame, full) ? frame : null;
      const mask = shownFrame ? frameMask(shownFrame, full) : '';
      if (mask !== maskCss) {
        maskCss = mask;
        canvas.style.setProperty('mask-image', mask || null);
        canvas.style.setProperty('-webkit-mask-image', mask || null);
      }
      const opacity = under >= 1 ? '' : under.toFixed(3);
      if (opacity !== backdropOpacity) {
        backdropOpacity = opacity;
        backdrop.style.opacity = opacity;
      }
    };

    /* --- the backdrop: the entrance's own colours, blurred, wherever its scene does not reach ---------- */
    const ambient = backdrop.getContext('2d');
    const sample = document.createElement('canvas');
    const sampled = sample.getContext('2d');
    let backdropFresh = true;
    const rgb = (colour: readonly number[]) => `rgb(${colour.map((c) => Math.round(c * 255)).join(', ')})`;
    const paintBackdrop = () => {
      if (inEntrance) measureCover();
      else cover = null;
      if (!ambient || !sampled || !backdrop.width) return;
      sampled.globalCompositeOperation = 'copy';
      // Under the entrance its camera's colour; under the illustration settling out of it, the view's own. An
      // entrance without its scene stands on the outfit's own art.
      sampled.fillStyle = rgb(inEntrance && background ? background : SCRIM);
      sampled.fillRect(0, 0, sample.width, sample.height);
      sampled.globalCompositeOperation = 'source-over';
      const thumb = files.posterThumb;
      if (thumb && inEntrance && !entranceShown?.layers) {
        // Cover: the art fills the view, centred.
        const k = Math.max(sample.width / thumb.width, sample.height / thumb.height);
        sampled.globalAlpha = POSTER_DIM;
        sampled.drawImage(thumb, (sample.width - thumb.width * k) / 2, (sample.height - thumb.height * k) / 2, thumb.width * k, thumb.height * k);
        sampled.globalAlpha = 1;
      }
      // Read in the same task the frame was drawn in: the drawing buffer is still there.
      const frame = inEntrance && entranceShown?.layers ? shownFrame : null;
      if (frame && full.width && full.height) {
        // The scene ends inside the view: past its edges the backdrop carries on its edge's own colours (a
        // strip of it stretched outwards; the whole frame stretched under the corners), not the view's dark.
        const kx = canvas.width / full.width, ky = canvas.height / full.height;
        const ux = sample.width / full.width, uy = sample.height / full.height;
        const [sx, sy, sw, sh] = [frame.x * kx, frame.y * ky, frame.width * kx, frame.height * ky];
        const [dx, dy, dw, dh] = [frame.x * ux, frame.y * uy, frame.width * ux, frame.height * uy];
        const ew = Math.max(1, sw * BACKDROP_EDGE), eh = Math.max(1, sh * BACKDROP_EDGE);
        sampled.drawImage(canvas, sx, sy, sw, sh, 0, 0, sample.width, sample.height);
        if (dy > 0) {
          sampled.drawImage(canvas, sx, sy, sw, eh, dx, 0, dw, dy);
          sampled.drawImage(canvas, sx, sy + sh - eh, sw, eh, dx, dy + dh, dw, sample.height - dy - dh);
        }
        if (dx > 0) {
          sampled.drawImage(canvas, sx, sy, ew, sh, 0, dy, dx, dh);
          sampled.drawImage(canvas, sx + sw - ew, sy, ew, sh, dx + dw, dy, sample.width - dx - dw, dh);
        }
        sampled.drawImage(canvas, sx, sy, sw, sh, dx, dy, dw, dh);
      } else sampled.drawImage(canvas, 0, 0, sample.width, sample.height);
      ambient.globalAlpha = backdropFresh ? 1 : BACKDROP_BLEND;
      ambient.drawImage(sample, 0, 0);
      backdropFresh = false;
    };

    /** The layers' clock now (the particles run on it too). */
    const clockNow = (): LayerClock => {
      const current = state.getCurrent(0);
      return layerClock(reduced, current ? { name: current.animation.name, trackTime: current.trackTime,
        animationEnd: current.animationEnd, timeScale: current.timeScale } : null, illustrationTime);
    };

    const draw = (clock: LayerClock) => {
      if (inEntrance && entranceShown) {
        // The entrance's camera clears to its colour, which shows wherever its scene does not reach.
        if (background) gl.clearColor(background[0], background[1], background[2], 1);
        else gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        entranceShown.draw(scene, entranceClock(), true);
        return;
      }
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      shown.draw(scene, clock, true);
    };

    // Under reduced motion the loop runs only while something the reader asked for plays.
    const moving = () => {
      if (!reduced || inEntrance || handover || speech) return true;
      const current = state.getCurrent(0);
      return !!current && (!!current.mixingFrom || (current.timeScale !== 0 && (current.loop || !current.isComplete())));
    };
    let last = 0;
    let firstFrame = true;
    let size = '';
    /** The canvas's place and resolution for `mode`: the box, or the whole view. */
    const place = () => {
      const area = mode === 'full' ? full : box;
      if (!area.width || !area.height) return;
      bleed.toggleAttribute('data-full', mode === 'full');
      bleed.style.cssText = mode === 'full' ? `left: ${area.x}px; top: ${area.y}px; width: ${area.width}px; height: ${area.height}px;` : '';
      const max = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number || 4096);
      const density = Math.min(window.devicePixelRatio || 1, 2) * Math.min(Math.max(options.scale(), 1), 2.5);
      let fit = Math.min(1, max / (Math.max(area.width, area.height) * density));
      if (mode === 'full') fit = Math.min(fit, Math.sqrt(FULL_VIEW_PIXELS / (area.width * area.height * density * density)));
      const w = Math.max(1, Math.round(area.width * density * fit)), h = Math.max(1, Math.round(area.height * density * fit));
      if (mode === 'full') {
        const bw = BACKDROP_WIDTH, bh = Math.max(1, Math.round(BACKDROP_WIDTH * area.height / area.width));
        if (backdrop.width !== bw || backdrop.height !== bh) {
          backdrop.width = sample.width = bw;
          backdrop.height = sample.height = bh;
          backdropFresh = true;
        }
      }
      if (`${mode} ${w}x${h}` === size) return;
      size = `${mode} ${w}x${h}`;
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      aspect = w / h;
    };

    const frame = (now: number) => {
      frameId = 0;
      const delta = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      let entranceDelta = 0;
      if (inEntrance && entrance) {
        // While the soundtrack plays, the entrance keeps to its clock: it catches up after the tab
        // was hidden (no frames) and never runs ahead of the music.
        const current = entrance.state.getCurrent(0);
        const heard = audio && !audio.paused && current;
        entranceDelta = heard ? Math.min(Math.max(audio.currentTime - current.trackTime, 0), 0.25) : delta;
        entrance.state.update(entranceDelta);
        entrance.state.apply(entrance.skeleton);
        entrance.skeleton.updateWorldTransform();
        if ((entrance.state.getCurrent(0)?.trackTime ?? 0) >= leaveAt) leaveEntrance(now);
      }
      if (!inEntrance) {
        state.update(delta);
        if (speech) {
          const current = speech;
          if (!current.waiting) current.time = current.heard && voiceAudio ? voiceAudio.currentTime : current.time + delta;
          if ((current.heard && voiceAudio?.ended) || (!current.heard && !current.waiting && current.time >= current.end)) {
            stopSpeech();
            const rest = pressPlan('Idle', names, reduced, hasEntrance);
            state.setAnimation(0, rest.play, rest.loop);
          } else {
            const steps = current.choreography.apply(current.time);
            const body = state.getCurrent(0), mouth = state.getCurrent(1);
            if (body && steps.body) body.trackTime = Math.max(0, current.time - steps.body.time);
            if (mouth && steps.mouth) mouth.trackTime = Math.max(0, current.time - steps.mouth.time);
          }
        }
        state.apply(skeleton);
        skeleton.updateWorldTransform();
        illustrationTime += delta;
      }
      const framed = framing(now);
      // The whole view while the entrance plays and the illustration settles out of it; the box at rest.
      const want = inEntrance || handover ? 'full' : 'box';
      if (want !== mode) {
        mode = want;
        place();
        if (mode === 'full') backdropFresh = true;
      }
      show(framed);
      const clock = clockNow();
      if (inEntrance) entranceShown?.step(entranceClock(), entranceDelta, now, scene.camera.viewportHeight);
      else shown.step(clock, delta, now, scene.camera.viewportHeight);
      draw(clock);
      if (mode === 'full') paintBackdrop();
      if (firstFrame) { firstFrame = false; reportReady(); }
      if (moving() || shown.fading() || entranceShown?.fading()) frameId = requestAnimationFrame(frame);
      else last = 0;
    };

    // Measure Idle once, with concurrent tracks and layers, then match the still image's visible
    // box. Setup bounds can include hidden attachments far outside the actual picture. Exclude
    // moving particles; later animations must not change the camera. Entrances keep their camera.
    let calibrated = false;
    const calibrate = () => {
      calibrated = true;
      if (!files.posterBounds) return;
      const width = canvas.width, height = canvas.height;
      try {
        const density = Math.min(1, 1024 / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * density));
        canvas.height = Math.max(1, Math.round(height * density));
        gl.viewport(0, 0, canvas.width, canvas.height);
        const reference = new spine.AnimationState(state.data);
        reference.setAnimation(0, 'Idle', true);
        for (const track of model.playback?.extraTracks ?? []) reference.setAnimation(track.track, track.name, true);
        skeleton.setToSetupPose();
        reference.apply(skeleton);
        skeleton.updateWorldTransform();
        const view = restingView(restBounds, aspect);
        show({ view, layers: [], frame: null, backdrop: 0 });
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        shown.draw(scene, { playing: 'Idle', animationTime: 0, time: 0 }, false);
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const found = alphaBox(pixels, canvas.width, canvas.height, true);
        if (found) visibleArtwork = visibleWorldBox(view, aspect, found);
      } catch { /* The normal model framing still works when a reference cannot be measured. */ }
      finally {
        skeleton.setToSetupPose();
        state.apply(skeleton);
        skeleton.updateWorldTransform();
        canvas.width = width; canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };
    const resize = () => {
      measure();
      if (!box.width || !box.height) return;
      const before = size;
      // The reference is measured in the box, whatever is playing.
      if (!calibrated) {
        const wanted = mode;
        mode = 'box';
        place();
        calibrate();
        mode = wanted;
      }
      place();
      if (size !== before && !frameId) frame(performance.now());
    };

    const press = (name: string) => {
      if (!names.includes(name)) return;
      stopSpeech();
      for (const track of model.playback?.extraTracks ?? []) { const entry = state.getCurrent(track.track); if (entry) entry.timeScale = 1; }
      const action = model.playback?.voiceActions.find(a => voiceAnimation(a.id) === name);
      if (action) {
        stopEntrance();
        speech = { key: name, choreography: new VoiceChoreography(action, state), time: 0, end: voiceActionEnd(action, model.animations), waiting: false, heard: false };
        speech.choreography.apply(0);
        options.onPlaying(name);
        const clip = voicePack?.voices.find(v => v.id === action.id);
        if (clip) {
          const current = speech;
          // Played inside the press, as a phone requires: from the clip's own address, or from the
          // encoding an earlier press's false 404 left for this one (lib/assets/assetRetry.ts).
          const address = assetAudioUrl(clip.url);
          const heard = voiceAudio = new Audio(address);
          heard.muted = !sound;
          heard.volume = volume;
          current.waiting = true;
          const silent = () => { if (speech === current && !current.heard) { current.waiting = false; heard.pause(); heard.removeAttribute('src'); heard.load(); } };
          voiceTimeout = setTimeout(silent, 8000);
          heard.play().then(() => {
            if (speech === current && current.waiting) { current.waiting = false; current.heard = true; if (voiceTimeout) clearTimeout(voiceTimeout); }
          }, silent);
          heard.addEventListener('error', () => {
            // GitHub sometimes refuses a file it has: the next press of this line asks at another encoding.
            retryAssetAudioOnNextPress(clip.url, address);
            if (speech === current) { current.heard = false; current.waiting = false; current.time = heard.currentTime; heard.pause(); }
          }, { once: true });
        }
        run();
        return;
      }
      const plan = pressPlan(name, names, reduced, hasEntrance);
      if (plan.entrance) {
        startEntrance(plan.play, plan.then);
      } else {
        stopEntrance();
        state.setAnimation(0, plan.play, plan.loop);
        if (plan.then) state.addAnimation(0, plan.then, true, 0);
      }
      run();
    };

    const plan = openingPlan(names, reduced, hasEntrance);
    if (plan.entrance && plan.loop) {
      // The illustration waits at its resting pose behind the entrance, then plays Start and Idle.
      state.setAnimation(0, plan.loop, true);
      startEntrance(plan.intro ?? plan.loop, plan.intro ? plan.loop : null);
    } else if (plan.intro && plan.loop) {
      state.setAnimation(0, plan.intro, false);
      state.addAnimation(0, plan.loop, true, 0);
    } else if (plan.loop) {
      state.setAnimation(0, plan.loop, true);
    } else if (plan.pose) {
      // Reduced motion: the resting pose, standing still at its first frame. Nothing is playing
      // (the start event fired inside setAnimation, before the entry was stopped).
      state.setAnimation(0, plan.pose, false).timeScale = 0;
      options.onPlaying(null);
    }
    for (const track of model.playback?.extraTracks ?? []) {
      const entry = state.setAnimation(track.track, track.name, true);
      entry.mixDuration = 0;
      entry.timeScale = reduced ? 0 : 1;
    }
    // The box follows the still picture, the whole view the window.
    const observer = new ResizeObserver(() => resize());
    observer.observe(host);
    if (overlay) observer.observe(overlay);
    resize();
    run();
    return {
      press,
      resize,
      setSound: (on: boolean) => { sound = on; if (audio) audio.muted = !on; if (voiceAudio) voiceAudio.muted = !on; },
      setVolume: (next: number) => { volume = next; if (audio) audio.volume = next; if (voiceAudio) voiceAudio.volume = next; },
      setVoiceLanguage: (language: string) => {
        const next = artworkVoicePack(files.voicePacks, language);
        if (next === voicePack) return;
        // End the old recording immediately; changing language does not reload the model.
        if (speech) {
          stopSpeech();
          const rest = names.includes('Idle') ? 'Idle' : names.find(name => !name.startsWith('voice:'));
          if (rest) press(rest);
          else options.onPlaying(null);
        }
        voicePack = next;
        names = availableNames();
        reportReady();
      },
      dispose: () => {
        disposed = true;
        if (frameId) cancelAnimationFrame(frameId);
        frameId = 0;
        observer.disconnect();
        stopSpeech();
        state.clearListeners();
        entrance?.state.clearListeners();
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

export default function DynamicArtwork({ model, poster, label, transform, scale, request, sound, volume, voiceOperator, voiceLanguage, onStatus, onPlaying }: Props) {
  const t = useSiteText(SKINS_TEXT);
  const resolveVoiceUrl = useContentUrl();
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Player | null>(null);
  const scaleRef = useRef(scale);
  const soundRef = useRef(sound);
  const volumeRef = useRef(volume);
  const voiceLanguageRef = useRef(voiceLanguage);
  const handlers = useRef({ onStatus, onPlaying });
  const tap = useRef<{ x: number; y: number; at: number } | null>(null);

  useEffect(() => { handlers.current = { onStatus, onPlaying }; }, [onStatus, onPlaying]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();
    let player: Player | null = null;
    handlers.current.onStatus({ kind: 'loading' });
    (async () => {
      const [{ spine }, files] = await Promise.all([import('@/lib/vendor/spine-3.8/spine-webgl'), loadModel(model, controller.signal, voiceOperator, resolveVoiceUrl, poster)]);
      if (controller.signal.aborted) return;
      // Everything else is ready: the particles (the illustration's, the entrance's) get PARTICLE_GRACE_MS more,
      // then come in (faded) when they are.
      const pending = [files.layers?.particles ?? null, files.entranceLayers?.particles ?? null] as const;
      const ready: (ParticleFiles | null)[] = [null, null];
      if (pending.some(Boolean)) {
        let timer = 0;
        const late = new Promise<'late'>((resolve) => { timer = window.setTimeout(() => resolve('late'), PARTICLE_GRACE_MS); });
        const settled = await Promise.race([Promise.all(pending), late]);
        window.clearTimeout(timer);
        if (controller.signal.aborted) return;
        // In time: both; else whichever had come by then (a settled promise answers a race at once).
        for (const [i, promise] of pending.entries()) {
          if (settled !== 'late') ready[i] = settled[i];
          else if (promise) ready[i] = await Promise.race([promise, Promise.resolve('late' as const)]).then((value) => (value === 'late' ? null : value));
        }
      }
      const arrival = (i: 0 | 1): ParticleArrival => ({ ready: ready[i], later: pending[i] && !ready[i] ? pending[i] : null });
      player = createPlayer(spine, host, files, {
        particles: { illustration: arrival(0), entrance: arrival(1) },
        reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
        sound: soundRef.current,
        volume: volumeRef.current,
        voiceLanguage: voiceLanguageRef.current,
        scale: () => scaleRef.current,
        onReady: status => { if (!controller.signal.aborted) handlers.current.onStatus(status); },
        onPlaying: (name) => { if (!controller.signal.aborted) handlers.current.onPlaying(name); },
      });
      playerRef.current = player;
    })().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.warn('[dynamic art]', model, error);
      const webgl = error instanceof Error && /WebGL/.test(error.message);
      handlers.current.onStatus({ kind: 'error', reason: webgl ? 'webgl' : 'load' });
    });
    return () => {
      controller.abort();
      player?.dispose();
      playerRef.current = null;
    };
  }, [model, poster, voiceOperator, resolveVoiceUrl]);

  useEffect(() => {
    if (request) playerRef.current?.press(request.name);
  }, [request]);

  useEffect(() => {
    scaleRef.current = scale;
    playerRef.current?.resize();
  }, [scale]);

  useEffect(() => {
    voiceLanguageRef.current = voiceLanguage;
    playerRef.current?.setVoiceLanguage(voiceLanguage);
  }, [voiceLanguage]);

  useEffect(() => {
    soundRef.current = sound;
    playerRef.current?.setSound(sound);
  }, [sound]);
  useEffect(() => {
    volumeRef.current = volume;
    playerRef.current?.setVolume(volume);
  }, [volume]);

  // A tap on the artwork is Touch, as in the game; a drag (panning the zoomed view) is not.
  function onPointerDown(event: PointerEvent) {
    tap.current = { x: event.clientX, y: event.clientY, at: event.timeStamp };
  }
  function onPointerUp(event: PointerEvent) {
    const start = tap.current;
    tap.current = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 || event.timeStamp - start.at > 600) return;
    playerRef.current?.press(TOUCH_ANIMATION);
  }

  return (
    <div ref={hostRef} className="skin-zoom-canvas" role="img" aria-label={t('zoom.animatedLabel', { name: label })} style={{ transform }}
      onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { tap.current = null; }} />
  );
}

