import { parsePlayback, type AnimationPlayback } from './dynamicPlayback';
import type { Skin } from './skinTypes';

/*
 * Animated outfit art: the game's dynamic illustrations, drawn with the official Spine 3.8
 * runtime in the focused artwork view (components/skins/SkinZoomOverlay.tsx, which lazy-loads
 * components/skins/DynamicArtwork.tsx when the reader presses Animated).
 *
 * The models live in arkpedia/arkpedia-l2d-assets, one immutable folder per source bundle.
 * scripts/sync/sync-dynamic-art.mjs writes data/dynamic-art.json each refresh: every skin id
 * that has a model, mapped to its model.json at that repository's commit, so a new model
 * reaches the site with the next content release and no deploy. A page attaches only the
 * pointer for each artwork it shows (getStaticProps); nothing here reads the data file, so
 * browser code may import this module.
 */

/** data/dynamic-art.json. */
export interface DynamicArtIndex {
  schemaVersion: 1;
  repository: string;
  /** The assets repository's commit the pointers are pinned to; null while it has no manifest. */
  commit: string | null;
  /** Skin id ("char_1044_hsgma2#2", "char_113_cqbw@epoque#7") -> model.json URL at `commit`. */
  models: Record<string, string>;
}

const own = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);

const MODEL_URL = /^https:\/\/raw\.githubusercontent\.com\/arkpedia\/arkpedia-l2d-assets\/([a-f0-9]{40})\/models\/[A-Za-z0-9_]+\/[a-f0-9]{12}\/model\.json$/;
/** A model served from this machine, which only a local check may point at (ARKPEDIA_CONTENT_TEST=1,
 *  as lib/content/server.ts lets such a check read a local content origin). */
const LOCAL_MODEL_URL = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/(?:[\w.-]+\/)*model\.json$/;

/**
 * data/dynamic-art.json as the pages read it, checked: thrown from getStaticProps, so a file the
 * stage did not write that way fails the build and the content export instead of handing the
 * browser an address it should not fetch. Every pointer is a model.json in arkpedia-l2d-assets
 * at the file's own commit, which lib/content/urls.ts contentUrl() leaves as it is.
 */
export function assertDynamicArtIndex(value: unknown): DynamicArtIndex {
  const index = value as Partial<DynamicArtIndex> | null;
  if (!index || index.schemaVersion !== 1 || index.repository !== 'arkpedia/arkpedia-l2d-assets'
    || !(index.commit === null || /^[a-f0-9]{40}$/.test(String(index.commit)))
    || !index.models || typeof index.models !== 'object' || Array.isArray(index.models)) {
    throw new Error('data/dynamic-art.json is not schemaVersion 1 of arkpedia-l2d-assets (scripts/sync/sync-dynamic-art.mjs)');
  }
  for (const [skinId, url] of Object.entries(index.models)) {
    if (process.env.ARKPEDIA_CONTENT_TEST === '1' && typeof url === 'string' && LOCAL_MODEL_URL.test(url)) continue;
    const commit = typeof url === 'string' ? url.match(MODEL_URL)?.[1] : undefined;
    if (!commit || commit !== index.commit) throw new Error(`data/dynamic-art.json: ${skinId} is not a model.json at ${index.commit}: ${String(url)}`);
  }
  return index as DynamicArtIndex;
}

/** The model.json URL for one skin id, or null when that artwork has no animated version. */
export function dynamicArtFor(index: DynamicArtIndex, skinId: string | null | undefined): string | null {
  if (!skinId || !own(index.models, skinId)) return null;
  return index.models[skinId];
}

/** /skins: the pointer of every listed skin that has a model, by skin id. Only those, so the
 *  page's props (already the site's largest) grow by a line per animated outfit. */
export function skinDynamicArt(index: DynamicArtIndex, skins: readonly Pick<Skin, 'skinId'>[]): Record<string, string> {
  const pointers: Record<string, string> = {};
  for (const skin of skins) {
    const url = dynamicArtFor(index, skin.skinId);
    if (url && skin.skinId) pointers[skin.skinId] = url;
    const alternate = dynamicArtFor(index, skin.skinId ? `${skin.skinId}^sp_dyn` : null);
    if (alternate && skin.skinId) pointers[`${skin.skinId}^sp_dyn`] = alternate;
  }
  return pointers;
}

interface OperatorIdentity { name: string; internalName?: string | null }
interface ShownAppearance { label: string; fullPath: string | null }
type SkinRecord = Pick<Skin, 'model' | 'name' | 'image' | 'skinId'>;

/**
 * The skin id behind one artwork on an operator page. An outfit is its skin record's, found the
 * way the artwork credits find it (lib/operators/operatorArtworkCredits.ts): the record of this
 * operator with the appearance's name, or whose art is the appearance's file. The promotion art
 * is the operator's own: Base is `<internalName>#1`, Elite 2 `<internalName>#2`, as the game's
 * skin table names them. Anything else (Elite 1, an operator with no internal name) has none.
 */
export function appearanceSkinId(operator: OperatorIdentity, appearance: ShownAppearance, skins: readonly SkinRecord[]): string | null {
  const label = appearance.label.trim();
  if (/^base$/i.test(label)) return operator.internalName ? `${operator.internalName}#1` : null;
  if (/^elite\s*2$/i.test(label)) return operator.internalName ? `${operator.internalName}#2` : null;
  if (/^elite\s*\d+$/i.test(label)) return null;
  const image = appearance.fullPath ? decodeURIComponent(appearance.fullPath) : null;
  const skin = skins.find((candidate) => candidate.model === operator.name
    && (candidate.name === appearance.label || Boolean(image && candidate.image === image)));
  return skin?.skinId ?? null;
}

/** /operators/[name]: the pointer of every artwork that has a model, by appearance label. */
export function operatorDynamicArt(index: DynamicArtIndex, operator: OperatorIdentity, appearances: readonly ShownAppearance[],
  skins: readonly SkinRecord[]): Record<string, string> {
  const pointers: Record<string, string> = {};
  for (const appearance of appearances) {
    const id = appearanceSkinId(operator, appearance, skins);
    const url = dynamicArtFor(index, id);
    if (url) pointers[appearance.label] = url;
    const alternate = dynamicArtFor(index, id ? `${id}^sp_dyn` : null);
    if (alternate) pointers[`${appearance.label}^sp_dyn`] = alternate;
  }
  return pointers;
}

/* --- playing a model ------------------------------------------------------------------ */

/** The game's own names for the animations most models share, in the order the buttons show
 *  them, and the names the buttons give them. Any other animation keeps its own name. */
const KNOWN: readonly (readonly [name: string, label: string])[] = [
  ['Start', 'Intro'],
  ['Idle', 'Idle'],
  ['Interact', 'Touch'],
  ['Special', 'Special'],
];
/** What a tap on the artwork plays, as tapping it does in the game. */
export const TOUCH_ANIMATION = 'Interact';
export const INTRO_ANIMATION = 'Start';
const IDLE_ANIMATION = 'Idle';
/** Seconds one animation blends into the next. */
export const ANIMATION_MIX = 0.3;

export interface AnimationButton { name: string; label: string }

/** A button for each of the model's animations: Intro, Idle, Touch and Special first where the
 *  model has them, then the rest by their own names, in the model's order. */
export function animationButtons(names: readonly string[], labels: Record<string, string> = {}): AnimationButton[] {
  const known = KNOWN.filter(([name]) => names.includes(name)).map(([name, label]) => ({ name, label }));
  const rest = names.filter((name) => !KNOWN.some(([known]) => known === name)).map((name) => ({ name, label: labels[name] ?? name }));
  return [...known, ...rest];
}

/** The animation the model rests in: Idle, else its first. */
export function restingAnimation(names: readonly string[]): string | null {
  return names.includes(IDLE_ANIMATION) ? IDLE_ANIMATION : names[0] ?? null;
}

export interface OpeningPlan {
  /** Shown first, standing still at its first frame, until anything plays. */
  pose: string | null;
  /** The entrance sequence plays first (with its soundtrack), before the intro. */
  entrance: boolean;
  /** Played once on opening, before the loop. */
  intro: string | null;
  /** Looped after the intro (or from the start); null under reduced motion, where nothing
   *  moves until the reader presses a button. */
  loop: string | null;
}

/** On opening, as the game does: the entrance where the outfit has one (`hasEntrance`, required
 *  so every caller says), then Start once and Idle on a loop where the model has a Start, else
 *  Idle on a loop. Under prefers-reduced-motion the Idle pose stands still and nothing plays,
 *  the entrance included, until the reader presses a button. */
export function openingPlan(names: readonly string[], reducedMotion: boolean, hasEntrance: boolean): OpeningPlan {
  const rest = restingAnimation(names);
  if (reducedMotion) return { pose: rest, entrance: false, intro: null, loop: null };
  return { pose: rest, entrance: hasEntrance, intro: names.includes(INTRO_ANIMATION) && rest !== INTRO_ANIMATION ? INTRO_ANIMATION : null, loop: rest };
}

export interface PressPlan {
  /** The entrance sequence plays first, then `play`. */
  entrance: boolean;
  /** The animation the press starts. */
  play: string;
  /** Whether it loops itself (the resting animation, with motion allowed). */
  loop: boolean;
  /** Queued after a one-off, on a loop: the resting animation; null under reduced motion,
   *  where the one-off plays once and then holds its last frame. */
  then: string | null;
}

/** A button (or a tap, which is Touch): the resting animation loops; anything else plays once
 *  and blends back into it. Intro on an outfit with an entrance plays the whole sequence: the
 *  entrance, then Start. Under reduced motion nothing loops on its own. */
export function pressPlan(name: string, names: readonly string[], reducedMotion: boolean, hasEntrance: boolean): PressPlan {
  const rest = restingAnimation(names);
  if (name === rest) return { entrance: false, play: name, loop: !reducedMotion, then: null };
  return { entrance: hasEntrance && name === INTRO_ANIMATION, play: name, loop: false, then: reducedMotion ? null : rest };
}

/* --- model.json ---------------------------------------------------------------------- */

interface SkeletonFiles {
  skeleton: { file: string; format: 'binary' | 'json' };
  atlas: { file: string };
  textures: { file: string; width: number; height: number }[];
  animations: Record<string, number>;
}

/** The camera the game plays an entrance through (decoded from its Unity camera rig by
 *  arkpedia-l2d-assets' scripts/entrance_camera.py): keyframes of the view's centre, visible
 *  height (skeleton units) and roll (degrees), to interpolate linearly; the full-screen fades
 *  that hide its cuts and flash at the end; and the colour it hands over to the illustration. */
export interface EntranceCamera {
  frames: [t: number, x: number, y: number, height: number, roll: number][];
  fades: { color: [number, number, number]; keys: [t: number, alpha: number][] }[];
  handover: [number, number, number] | null;
}

/** The entrance sequence an outfit with a dynEntranceId plays before its illustration: its own
 *  skeleton (one animation, Start) drawn in the illustration's coordinates, its camera (null when
 *  the game names none: the illustration's framing is used) and its soundtrack. */
export interface DynamicEntrance extends SkeletonFiles {
  camera: EntranceCamera | null;
  audio: { file: string; duration: number } | null;
  /** When the game's controller hands over to the illustration (seconds into Start; it may be later
   *  than Start's own end, the skeleton then holding its last pose); null in a model exported before
   *  the field (entranceTime() then works one out from the fades). */
  end: number | null;
  /** The colour the entrance's camera clears to, behind its scene; null when not exported. */
  background: [number, number, number] | null;
  /** The widest aspect (width / height) the entrance's scene is made for; null: no limit known. */
  maxAspect: number | null;
  /** The entrance prefab's own layers and particles (lib/skins/dynamicLayers.ts), in the model's
   *  `entrance/` folder: the backdrop, lights and effects drawn around its skeleton. Null when not exported. */
  layers: { file: string } | null;
}

/** One model folder's model.json, as arkpedia-l2d-assets writes it (schemaVersion 1). */
export interface DynamicModel extends SkeletonFiles {
  playback: AnimationPlayback | null;
  mixes: { from: string; to: string; duration: number }[];
  skinId: string;
  premultipliedAlpha: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  entrance: DynamicEntrance | null;
  /** The illustration prefab's own mesh layers (lib/skins/dynamicLayers.ts), drawn with the skeleton;
   *  null for a model without them. */
  layers: { file: string } | null;
}

/** A file name inside the model's folder: never a path. */
const FILE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
/** The entrance's layers: their layers.json in the folder's own `entrance/` subfolder, and nowhere else. */
const ENTRANCE_LAYERS = /^entrance\/[A-Za-z0-9][A-Za-z0-9_.-]*\.json$/;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const unit = (value: unknown) => finite(value) && value >= 0 && value <= 1;
const colour = (value: unknown): value is [number, number, number] => Array.isArray(value) && value.length === 3 && value.every(unit);

/** An entrance's camera, checked: null when absent (an older model) or named none. */
function parseEntranceCamera(value: unknown, fail: (why: string) => never): EntranceCamera | null {
  if (value == null) return null;
  const camera = value as Partial<EntranceCamera>;
  const frames = camera.frames;
  if (!Array.isArray(frames) || !frames.length
    || !frames.every((frame, i) => Array.isArray(frame) && frame.length === 5 && frame.every(finite) && frame[3] > 0
      && (i === 0 ? frame[0] === 0 : frame[0] > frames[i - 1][0]))) fail('entrance camera frames');
  const fades = camera.fades;
  if (!Array.isArray(fades) || !fades.every((fade) => fade && colour(fade.color) && Array.isArray(fade.keys) && fade.keys.length > 0
    && fade.keys.every((key, i) => Array.isArray(key) && key.length === 2 && finite(key[0]) && unit(key[1]) && (i === 0 || key[0] > fade.keys[i - 1][0])))) {
    fail('entrance camera fades');
  }
  if (camera.handover != null && !colour(camera.handover)) fail('entrance camera handover');
  return {
    frames: frames!.map((frame) => [...frame] as EntranceCamera['frames'][number]),
    fades: fades!.map((fade) => ({ color: [...fade.color] as [number, number, number], keys: fade.keys.map((key) => [...key] as [number, number]) })),
    handover: camera.handover ? [...camera.handover] as [number, number, number] : null,
  };
}

/* --- the entrance's camera --------------------------------------------------------------- */

export interface View { x: number; y: number; height: number; roll: number }

/** Linear interpolation in a time-ordered key list ([t, ...values]); held before the first key and
 *  after the last. */
function interpolate<K extends number[]>(keys: readonly K[], t: number): number[] {
  if (t <= keys[0][0]) return keys[0].slice(1);
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last.slice(1);
  let i = 0;
  while (keys[i + 1][0] <= t) i++;
  const a = keys[i], b = keys[i + 1];
  const k = (t - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((value, j) => value + (b[j + 1] - value) * k);
}

/** Where the entrance's camera looks at time t (seconds into the entrance). */
export function cameraAt(camera: EntranceCamera, t: number): View {
  const [x, y, height, roll] = interpolate(camera.frames, t);
  return { x, y, height, roll };
}

/** The full-screen fades at time t, bottom to top: [r, g, b, alpha] each, colours 0-1. */
export function fadesAt(camera: EntranceCamera, t: number): [number, number, number, number][] {
  return camera.fades.map((fade) => [...fade.color, interpolate(fade.keys, t)[0]] as [number, number, number, number])
    .filter((layer) => layer[3] > 0.001);
}

/** Seconds the view takes to settle from the entrance's last framing onto the illustration's,
 *  and for the hand-over colour to clear from it. */
export const HANDOVER_SECONDS = 0.8;
/** The last seconds of an entrance in which, when no fade already covers the screen, the
 *  hand-over colour rises over it, as the game's controller fades into the illustration. */
export const HANDOVER_IN_SECONDS = 0.4;

/** The hand-over colour over the end of the entrance (t: seconds into it, duration: its length):
 *  rising over its last HANDOVER_IN_SECONDS unless its own fades already cover the screen there. */
export function handoverIn(camera: EntranceCamera, t: number, duration: number): [number, number, number, number] | null {
  if (!camera.handover) return null;
  const end = fadesAt(camera, duration).reduce((covered, layer) => covered + (1 - covered) * layer[3], 0);
  if (end >= 0.9) return null;
  const alpha = Math.min(1, Math.max(0, (t - (duration - HANDOVER_IN_SECONDS)) / HANDOVER_IN_SECONDS));
  return alpha > 0 ? [...camera.handover, alpha] : null;
}

/** The colour the screen holds at the end of the entrance (its fades, else the hand-over colour),
 *  which clears over the illustration's first HANDOVER_SECONDS. */
export function handoverOut(camera: EntranceCamera, duration: number): [number, number, number, number] | null {
  const layers = fadesAt(camera, duration);
  const top = layers[layers.length - 1];
  if (top && top[3] >= 0.05) return top;
  return camera.handover ? [...camera.handover, 1] : null;
}

/** How opaque the fades are together at time t (0: none, 1: the screen is covered). */
export function fadeCover(camera: EntranceCamera, t: number): number {
  return fadesAt(camera, t).reduce((covered, layer) => covered + (1 - covered) * layer[3], 0);
}

/** The step the fades are sampled at: the game's 30 frames a second, twice. */
const COVER_STEP = 1 / 60;

/** From when the fades cover the screen (at least 99%) and keep it covered up to `until`; null when they
 *  do not cover it at `until`. */
export function coveredFrom(camera: EntranceCamera, until: number): number | null {
  if (fadeCover(camera, until) < 0.99) return null;
  let t = until;
  while (t - COVER_STEP >= 0 && fadeCover(camera, t - COVER_STEP) >= 0.99) t -= COVER_STEP;
  return Math.max(0, t);
}

/** How long the screen stays covered before the illustration takes over, once nothing is left to see:
 *  the game's own holds after its fades close are 0.05 to 0.6 s (a model's `end` against its fades). */
export const COVERED_BEAT = 0.4;

/**
 * When the illustration takes over from the entrance (seconds into Start).
 *
 * - A model that says (`end`) hands over then; if that is after Start's own end the skeleton holds its last
 *   pose, but only while there is something to see: once the fades have covered the screen past Start's end,
 *   it hands over a beat (COVERED_BEAT) after they did, never later than `end`. W Dali's camera says 16.5 s
 *   for a white that is full from 14.33 s: held 2.2 s, the long white the reader saw, where the game cuts.
 * - An older model (no `end`): the end of Start, or a beat after the fades cover the screen for good
 *   before it (One More Story: white from 11.27 s of 15.5, so 11.67 s instead of a 4.2 s white).
 */
export function entranceTime(entrance: Pick<DynamicEntrance, 'end' | 'camera'>, startLength: number): number {
  const camera = entrance.camera;
  const end = entrance.end;
  if (end !== null && end <= startLength) return end;
  const until = end ?? startLength;
  const covered = camera ? coveredFrom(camera, until) : null;
  if (covered === null) return until;
  if (end === null) return Math.min(startLength, covered + COVERED_BEAT);
  return Math.min(end, Math.max(startLength, covered + COVERED_BEAT));
}

/* --- the entrance on the whole view -------------------------------------------------------- */

/** The grey the entrance prefabs' cameras are left clearing to (0.337-0.338 in 10 of the 16 exported): their
 *  template's, where the scene covers the screen. Seen past a scene's edge, it is not part of the picture. */
const TEMPLATE_GREY = 0.3375;

/** The colour to clear an entrance to: its camera's own, except the template grey, where the scene is better
 *  carried on past its edge (null: the player's blurred backdrop of the scene shows there). */
export function entranceBackground(entrance: Pick<DynamicEntrance, 'background'>): [number, number, number] | null {
  const colour = entrance.background;
  if (!colour || colour.every((c) => Math.abs(c - TEMPLATE_GREY) < 0.002)) return null;
  return colour;
}

/** A rectangle on screen, CSS pixels, y down. */
export interface ScreenBox { x: number; y: number; width: number; height: number }

/** The narrowest frame (width / height) an entrance is shown in. The game plays them on a landscape
 *  screen; a portrait phone shows this much of the width, the scene going on above and below. */
export const MIN_ENTRANCE_ASPECT = 0.75;

/** The aspect entrance scenes are authored for (the game's 1920 x 1080 reference screen). A scene that names no
 *  maxAspect of its own may end at it on a wider view (Condolence and All-Round Actor draw nothing past 16:9 on
 *  a 21:9 one) or go on (Red Countess, Young Branch): coveredFrame measures which, never narrower than this. */
const AUTHORED_ASPECT = 16 / 9;

/** Which columns of a drawn entrance its scene covers, from a small copy of the canvas (RGBA rows, as
 *  getImageData gives them): a column is bare when nearly all of it is transparent, black (where Condolence's
 *  scene ends, the canvas holds opaque black) or the clear colour (`background`, 0-1). Returns the covered span as shares of the width: from the first covered column on the
 *  left to the last on the right. */
export function coveredColumns(data: ArrayLike<number>, width: number, height: number, background: readonly number[] | null): { left: number; right: number } {
  const clear = background?.map((c) => c * 255) ?? null;
  const bare = (x: number) => {
    let count = 0;
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128 || (data[i] < 8 && data[i + 1] < 8 && data[i + 2] < 8) || (clear && Math.abs(data[i] - clear[0]) < 12 && Math.abs(data[i + 1] - clear[1]) < 12 && Math.abs(data[i + 2] - clear[2]) < 12)) count++;
    }
    return count >= height * 0.9;
  };
  let left = 0;
  while (left < width / 2 && bare(left)) left++;
  let right = width;
  while (right > width / 2 && bare(right - 1)) right--;
  return { left: left / width, right: right / width };
}

/** An entrance's frame narrowed to the columns its scene covers (coveredColumns, shares of the whole view's
 *  width), never narrower than AUTHORED_ASPECT at the frame's height: past the scene's edge the backdrop shows. */
export function coveredFrame(frame: ScreenBox, full: Pick<ScreenBox, 'width'>, covered: { left: number; right: number }): ScreenBox {
  const least = Math.min(frame.width, frame.height * AUTHORED_ASPECT);
  const middle = frame.x + frame.width / 2;
  const left = Math.max(frame.x, Math.min(covered.left * full.width, middle - least / 2));
  const right = Math.min(frame.x + frame.width, Math.max(covered.right * full.width, middle + least / 2));
  return { ...frame, x: left, width: right - left };
}

/**
 * Where the entrance's camera frame lies on the whole view (`full`), and the view that draws it there.
 * The camera's height fills the view's height, its width coming from the view's aspect, as the game fills
 * a screen; capped at the entrance's own maxAspect (beyond it the scene was not made: the frame narrows and
 * the sides are the backdrop) and at MIN_ENTRANCE_ASPECT (a portrait view: the frame takes the whole width,
 * and the camera's height a band across the middle).
 */
export function entranceFrame(view: View, full: Pick<ScreenBox, 'width' | 'height'>, maxAspect: number | null): { view: View; frame: ScreenBox } {
  const aspect = full.width / full.height;
  const height = aspect < MIN_ENTRANCE_ASPECT ? full.width / MIN_ENTRANCE_ASPECT : full.height;
  const width = Math.min(full.width, height * Math.max(MIN_ENTRANCE_ASPECT, maxAspect ?? Infinity));
  return {
    view: { ...view, height: view.height * (full.height / height) },
    frame: { x: (full.width - width) / 2, y: (full.height - height) / 2, width, height },
  };
}

/** The same picture as `view` shows in `box`, drawn over all of `full` (both in the same screen pixels): the
 *  scale is kept, so it lines up exactly with the box, and the rest of `full` shows what lies around it. */
export function viewOver(view: View, box: ScreenBox, full: ScreenBox): View {
  const unit = view.height / box.height;
  const dx = box.x + box.width / 2 - (full.x + full.width / 2);
  const dy = box.y + box.height / 2 - (full.y + full.height / 2);
  const roll = (view.roll * Math.PI) / 180;
  // The box's centre is (dx, dy) px from the full view's (y down); the world turns with the camera's roll.
  const ox = (dx * Math.cos(roll) + dy * Math.sin(roll)) * unit;
  const oy = (dx * Math.sin(roll) - dy * Math.cos(roll)) * unit;
  return { x: view.x - ox, y: view.y - oy, height: full.height * unit, roll: view.roll };
}

/** Smoothly from one view to another (k: 0-1, eased in and out). */
export function viewBetween(from: View, to: View, k: number): View {
  const e = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  return { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, height: from.height + (to.height - from.height) * e, roll: from.roll + (to.roll - from.roll) * e };
}

/** The illustration's framing: its bounds (from model.json), contained in a canvas of this aspect
 *  (width / height) with a 2% margin, upright. */
export function restingView(bounds: DynamicModel['bounds'], aspect: number): View {
  const height = Math.max(bounds.height * 1.02, (bounds.width * 1.02) / aspect);
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, height, roll: 0 };
}

/** The skeleton, atlas, pages and animations of the illustration or its entrance, checked. */
function parseSkeletonFiles(part: Partial<SkeletonFiles> | null | undefined, fail: (why: string) => never, what: string): SkeletonFiles {
  if (!part || typeof part !== 'object') return fail(what);
  const skeleton = part.skeleton;
  if (!skeleton || !FILE.test(String(skeleton.file)) || !['binary', 'json'].includes(String(skeleton.format))) fail(`${what} skeleton`);
  if (!part.atlas || !FILE.test(String(part.atlas.file))) fail(`${what} atlas`);
  if (!Array.isArray(part.textures) || !part.textures.length
    || !part.textures.every((texture) => texture && FILE.test(String(texture.file)) && finite(texture.width) && finite(texture.height))) fail(`${what} textures`);
  const animations = part.animations;
  if (!animations || typeof animations !== 'object' || !Object.keys(animations).length || !Object.values(animations).every(finite)) fail(`${what} animations`);
  return {
    skeleton: { file: skeleton!.file, format: skeleton!.format },
    atlas: { file: part.atlas!.file },
    textures: part.textures!.map(({ file, width, height }) => ({ file, width, height })),
    animations: { ...animations },
  };
}

/** A model.json read from the network, checked before anything is fetched on its word. */
export function parseDynamicModel(value: unknown): DynamicModel {
  const model = value as Partial<DynamicModel> & { schemaVersion?: unknown } | null;
  const fail = (why: string): never => { throw new Error(`Unsupported model.json: ${why}`); };
  if (!model || typeof model !== 'object') return fail('not an object');
  if (model.schemaVersion !== 1) return fail(`schemaVersion ${String(model.schemaVersion)}`);
  if (typeof model.skinId !== 'string') fail('no skinId');
  const files = parseSkeletonFiles(model, fail, 'illustration');
  if (typeof model.premultipliedAlpha !== 'boolean') fail('premultipliedAlpha');
  const bounds = model.bounds;
  if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(finite) || !(bounds.width > 0 && bounds.height > 0)) fail('bounds');
  // The assets repository requires `entrance` exactly when the skin has a dynEntranceId; a model
  // without the field has no entrance.
  let entrance: DynamicEntrance | null = null;
  if (model.entrance != null) {
    const parts = parseSkeletonFiles(model.entrance, fail, 'entrance');
    if (!Object.hasOwn(parts.animations, INTRO_ANIMATION)) fail('entrance has no Start');
    const audio = model.entrance.audio;
    if (audio != null && !(FILE.test(String(audio.file)) && finite(audio.duration) && audio.duration > 0)) fail('entrance audio');
    // The fields the assets repository added with entranceVersion 1; absent (null) in an older model.
    const { end, background, maxAspect, layers: entranceLayers } = model.entrance as Partial<DynamicEntrance>;
    if (end != null && !(finite(end) && end > 0)) fail('entrance end');
    if (background != null && !colour(background)) fail('entrance background');
    // Any positive aspect, as the assets repository's validator allows; entranceFrame clamps a narrow one.
    if (maxAspect != null && !(finite(maxAspect) && maxAspect > 0)) fail('entrance maxAspect');
    if (entranceLayers != null && !(typeof entranceLayers === 'object' && ENTRANCE_LAYERS.test(String(entranceLayers.file)))) fail('entrance layers');
    entrance = {
      ...parts, camera: parseEntranceCamera(model.entrance.camera, fail), audio: audio ? { file: audio.file, duration: audio.duration } : null,
      end: end ?? null, background: background ? [...background] as [number, number, number] : null, maxAspect: maxAspect ?? null,
      layers: entranceLayers ? { file: entranceLayers.file } : null,
    };
  }
  // The assets repository always writes `layers` (null only for a bundle without an illustration
  // prefab); a model from before layers has none either.
  const layers = model.layers;
  if (layers != null && !(typeof layers === 'object' && FILE.test(String(layers.file)))) fail('layers');
  const playback = parsePlayback(model.playback, files.animations);
  const mixes = model.mixes ?? [];
  if (!Array.isArray(mixes) || mixes.length > 2048 || !mixes.every(x => x && Object.hasOwn(files.animations, x.from) && Object.hasOwn(files.animations, x.to) && finite(x.duration) && x.duration >= 0)) fail('mixes');
  return {
    playback, mixes: mixes.map(x => ({ ...x })),
    skinId: model.skinId!,
    ...files,
    premultipliedAlpha: model.premultipliedAlpha!,
    bounds: { x: bounds!.x, y: bounds!.y, width: bounds!.width, height: bounds!.height },
    entrance,
    layers: layers ? { file: layers.file } : null,
  };
}
