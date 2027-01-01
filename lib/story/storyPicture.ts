import { sceneFrames, type StoryFrame, type StoryLine, type StoryMotionCue, type StoryPanelCue, type StorySlot } from './nativeStory';
import { storyLens } from './storyLens';
import { stagePictures } from './storyStage';
import { cueDuration, cueTime } from './storyCueTiming';
import { atmosphere, impact, particlePhase, particleTiming, sustainedAtmosphere } from './storyMotifs';
export { atmosphere, impact };

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const unit = (n = 0) => clamp(n, 0, 1);
const isColor = (s?: string) => /^#[a-f\d]{6}$/i.test(s ?? '');
export type Motion = StoryMotionCue & { start: number };
type Atmosphere = { layer:number; type:string; cue:Motion; line:number; order:number; until?:number; fadeOut?:number };
type Curtain = Motion & { until?:number; line:number; inherited?:boolean };
export type StoryPanel = StoryPanelCue & {
  key:string; line:number; start:number; end?:number; leaving?:boolean;
  transmission?:true; shapeExit?:StoryPanelCue & { start:number };
  timerExit?:{ line:number; start:number; at:number; duration:number; from:number; to:number };
  art?:StoryPanelCue & { start:number }; shapeTime?:number; entryTime?:number;
};
type Wash = { color:string; peak:number; start:number; duration:number; slider:boolean; inverse:boolean;
  reveal:boolean; image?:string; close?:Motion; open:Motion };
export { colorFilter } from './storyLens';

export function dimPortrait(frame:StoryFrame, slot:StorySlot) {
  return frame.focusPair ? !frame.focusPair.includes(slot) : !!frame.focus && frame.focus !== slot;
}

// All three Mon3tr poses share a padded square with the face at (46%, 36%).
// Use the decoded painting for framing, including an outgoing expression.
export function paddedPortrait(src?:string) {
  return src && /\/avg_4179_monstr_1(?:%23\d+)?%24[123]\.png$/.test(src) || undefined;
}

/** Some pairs are staged only during an entrance or a silent cutaway.
 * The ordinary still owns the state once the pair has been cleared. */
export function castFocusWindows(line:StoryLine, prior?:StoryFrame) {
  const windows:{ start:number; end?:number; focus:StoryFrame }[] = [];
  let start = 0, focus = prior;
  for (const cue of line.cues ?? []) {
    if (cue.kind !== 'castFocus') continue;
    // A series of entrances can repeat the same pair on every command.
    // Keep that as one interval through the final release.
    if (focus !== prior && cue.pair && focus?.focusPair?.every(slot => cue.pair?.includes(slot))) continue;
    const at = cueTime(line, cue);
    if (at > start && focus) windows.push({ start, end:at, focus });
    start = at;
    focus = cue.pair && { focusPair:cue.pair };
  }
  if (focus?.focusPair && focus !== prior) windows.push({ start, focus });
  return windows;
}

// EN crops travel as far as x=-1500 or y=-1000 in the 1920 × 1080
// reference frame. Zoom ranges from .4 through the 8× prologue closeup.
const shift = (fraction:number) => clamp(fraction, -1, 1);
const cameraScale = (scale:number) => clamp(scale, .25, 8);

/** Keep authored zoom, including zoom-outs. The backdrop supplies enough
 * overscan for both ends of a move, so panning never exposes the stage. */
export function camera(x = 0, y = 0, zoom = 1, scaleY = zoom) {
  const scale = cameraScale(zoom) + (scaleY !== zoom ? ', ' + cameraScale(scaleY) : '');
  return 'translate(' + 100 * shift(x / 1920) + '%, ' + 100 * shift(-y / 1080) + '%) scale(' + scale + ')';
}

export function cameraCover(x = 0, y = 0, zoom = 1, scaleY = zoom) {
  const cover = (offset:number, scale:number) => (1 + 2 * Math.abs(shift(offset))) / cameraScale(scale);
  return Math.max(1, cover(x / 1920, zoom), cover(y / 1080, scaleY));
}

type Panorama = NonNullable<NonNullable<StoryLine['frame']>['panorama']>;
// The grid describes source tiles in reading order. Uniform dimensions are
// sometimes emitted once per axis and sometimes repeated for every tile.
export function panoramaGrid(scene: Panorama) {
  const axis = (sizes: number[], count: number) =>
    Array.from({ length:count }, (_, i) => sizes[i] ?? sizes[0]);
  const columns = axis(scene.widths, scene.columns);
  const rows = axis(scene.heights, Math.ceil(scene.files.length / scene.columns));
  const width = columns.reduce((a,b) => a + b);
  const height = rows.reduce((a,b) => a + b);
  // Coordinates use a 1280 x 720 window measured from the top left.
  // Clamp at the last tile when a pan travels past an edge.
  function transform(x = scene.x, y = scene.y, scale = scene.zoom) {
    const zoom = Math.max(1280 / width, 720 / height, cameraScale(scale));
    const offset = (length:number, view:number, position:number) => {
      const edge = (length * zoom - view) / 2;
      return 'calc(var(--stage-unit) * ' + clamp(edge + position, -edge, edge) + ')';
    };
    return 'translate(' + offset(width, 1280, x) + ', ' + offset(height, 720, -y) + ') scale(' + zoom + ')';
  }
  return { columns, rows, width, height, transform };
}

function terminalCover(ending:StoryLine) {
  let close:StoryMotionCue | undefined;
  for (const cue of ending.cues ?? []) {
    if (cue.kind !== 'fade') continue;
    // A second black-on-black Blocker is often part of unloading the
    // scene. Finish with the first uninterrupted opaque exposure.
    if (close && cue.opacity === 1 && (cue.color ?? close.color) === close.color &&
        cue.image === close.image && !cue.style && cue.opacityFrom == null && !cue.colorFrom) continue;
    close = cue.opacity === 1 ? cue : undefined;
  }
  return close;
}

function opaqueCut(ending:StoryLine) {
  const close = terminalCover(ending);
  return close ? cueTime(ending, close) + cueDuration(close) : Infinity;
}

/** Unload commands cannot replace the last exposure as it fades away.
 * Retain the original command list for the audio and navigation clocks. */
function closingPicture(ending:StoryLine) {
  const close = terminalCover(ending);
  if (!close) return ending;
  const start = cueTime(ending, close);
  const cut = start + cueDuration(close);
  // The prologue closes over an Image, clears it under black, then
  // explicitly closes again from alpha zero. The Background and Character
  // clears at the first close must not erase the still as the fade begins.
  const prior = close.opacityFrom === 0 && ending.cues!.slice(0, ending.cues!.indexOf(close))
    .findLast(cue => cue.kind === 'fade');
  const first = prior && prior.kind === 'fade' && prior.opacity === 1 && prior.color === close.color &&
    cueTime(ending, prior) + cueDuration(prior) === start ? cueTime(ending, prior) : start;
  const cues = ending.cues!.filter(cue => {
    if (cue === close || cue.kind === 'impact' || cue.kind === 'shake') return true;
    const time = cueTime(ending, cue);
    if (time >= cut) return false;
    // Legacy Character and Image clears can share the starting beat.
    // Earlier changes and timed departures keep their authored exits.
    return !(time === first && cue.kind === 'scene' && !cue.duration &&
      (cue.plane === 'cast' || cue.plane === 'backdrop') && cue.frame && !Object.keys(cue.frame).length);
  });
  return { ...ending, cues };
}

function visibleEndingFade(fades:StoryMotionCue[], picture:ReturnType<typeof storyPictures>[number]) {
  const { veil, screen, panels, tracks, ambient } = picture;
  const bg = screen.frame.bg;
  const flat = !screen.frame.panorama && !ambient.length && !Object.values(tracks).some(t => t.pose.opacity > 0) &&
    !panels.some(p => p.opacity !== 0 && !['trigger','warp','focusparam'].includes(p.group));
  const matte = flat && (!bg || bg.endsWith('/bg_black.png') ? '#000000' : bg.endsWith('/bg_white.png') && '#ffffff');
  let { color, opacity } = veil;
  for (const cue of fades) {
    const from = cue.opacityFrom ?? opacity;
    const tint = cue.colorFrom ?? color;
    opacity = unit(cue.opacity);
    color = cue.color ?? color;
    if (!cueDuration(cue)) continue;
    if (from && !opacity) return true; // An explicit reveal before a later close.
    if (opacity && (cue.image || cue.style || from && tint !== color)) return true;
    const alreadyClosed = veil.opacity === 1 && veil.color === color && !veil.image && cue.opacityFrom == null;
    if (from !== opacity && color !== matte && !alreadyClosed) return true;
  }
  return false;
}

// A pan or weather loop can outlive a cut. Explicit foreground strikes
// over a black screen and closing sounds after the cut still play through
// their own authored sequence.
export function endingSeconds(ending:StoryLine, effectSeconds?:ReadonlyMap<string, number>) {
  const cues = ending.cues ?? [];
  const cut = opaqueCut(ending);
  return cues.reduce((end, cue) => {
    const start = cueTime(ending, cue);
    if (cue.kind === 'dialog' && cue.duration > 0) return Math.max(end, start + cue.duration);
    if (cut !== Infinity) {
      // Only a new audible shot may extend the cut. In particular a
      // music stop or a muted recording never leaves a blank wait.
      if (start >= cut && cue.kind === 'sound' && cue.key && !cue.loop && effectSeconds?.has(cue.key)) {
        return Math.max(end, start + effectSeconds.get(cue.key)!);
      }
      if (start < cut || cue.kind !== 'impact' && cue.kind !== 'shake') return end;
    }
    let span = cueDuration(cue);
    if (cue.kind === 'panel') span = Math.max(span, cue.blockTime ?? 0);
    if ((cue.kind === 'impact' || cue.kind === 'ambient') && cue.motif) {
      const timing = particleTiming(cue.kind, cue.motif);
      if (!timing.loop) span = Math.max(span, timing.duration);
    }
    return Math.max(end, start + Math.max(0, span));
  }, cut === Infinity ? 0 : cut);
}

export function storyEnding(line: StoryLine, lines:StoryLine[] = [line]): StoryLine | undefined {
  const cues = line.endCues;
  if (!cues?.length) return;
  const ending:StoryLine = { kind:'narration', text:'', cues };
  const cut = opaqueCut(ending);
  if (!endingSeconds(ending)) return;
  // Discard cleanup at or behind a terminal opaque cut. A second
  // blocker that changes the tint, opacity or wipe is a visible action.
  let closed:StoryMotionCue | undefined;
  let picture:ReturnType<typeof storyPictures>[number] | undefined;
  const dismissals: StoryPanelCue[] = [];
  const fades:StoryMotionCue[] = [];
  for (const cue of cues) {
    if (cue.kind === 'dialog' && cue.duration > 0) return ending;
    if (cue.kind !== 'impact' && cue.kind !== 'shake' && cueTime(ending, cue) >= cut) continue;
    switch (cue.kind) {
      case 'fade':
        fades.push(cue);
        if (closed && (cue.opacity !== closed.opacity || cue.color !== closed.color ||
            cue.image !== closed.image || cue.style !== closed.style)) return ending;
        if (cue.opacity) closed = cue;
        break;
      case 'actor':
      case 'pan':
      case 'filter':
      case 'focus':
      case 'tableau': return ending;
      case 'textEnd': if (cue.at || cue.duration) return ending; break;
      case 'curtain':
        // A reset has a fade time even when there are no edges to remove.
        if (cue.direction != null) return ending;
        if (cue.duration && (picture ??= storyPictures(lines).at(-1))?.curtains.length) return ending;
        break;
      case 'scene': if (cue.duration || cue.frame && Object.keys(cue.frame).length) return ending; break;
      case 'shake': if (cue.duration !== 0) return ending; break;
      case 'impact': if (impact(cue.motif)) return ending; break;
      case 'ambient': if (atmosphere(cue.motif)) return ending; break;
      case 'panel':
        if (cue.group === 'trigger' || cue.group === 'theater') break;
        if (!cue.clear && cue.visible !== false) return ending;
        if (cue.duration) dismissals.push(cue);
        break;
    }
  }
  if (!dismissals.length && !fades.some(cue => cueDuration(cue))) return;
  picture ??= storyPictures(lines).at(-1);
  if (!picture) return;
  if (picture.panels.some(panel =>
    dismissals.some(cue => cue.group === panel.group && (cue.id === '*' || cue.id === panel.id)))) return ending;
  if (visibleEndingFade(fades, picture)) return ending;
}

/** Derive the finished composition independently of how the reader got to
 * this line. One-shot effects are separate and only play on forward turns. */
export function storyPictures(lines: StoryLine[]) {
  const lens = storyLens();
  const stage = stagePictures();
  let veil: { color:string; opacity:number; image?:string } = { color:'#000000', opacity:0 };
  let blockerLine:number | undefined;
  const ambient = new Map<number, Atmosphere>();
  const curtains = new Map<number, Curtain>();
  const curtainExits = new Map<number, Curtain>();
  const panels = new Map<string, StoryPanel>();
  const frames = sceneFrames(lines);
  return frames.map((frame, index) => {
    const source = lines[index];
    const closing = index === lines.length - 1 && source.kind === 'narration' && !source.text;
    const line = closing ? closingPicture(source) : source;
    const cast = stage(line, frame);
    const fleeting: StoryPanel[] = [];
    const weather: Motion[] = [];
    const groupJumps: Motion[] = [];
    const movingCurtains: Curtain[] = [];
    const adjustments:Motion[] = [];
    const startVeil = veil;
    const hits: { type: string; cue: Motion }[] = [];
    const shakes: Motion[] = [];
    const washes: Wash[] = [];
    let cover: Motion | undefined;
    for (const raw of line.cues ?? []) {
      if (raw.kind === 'panel') {
        const key = raw.group + '/' + raw.id;
        const start = cueTime(line, raw);
        const current = panels.get(key);
        // A cut-in is painted over its own background. Both planes have
        // independent offsets and tweens, regardless of command order.
        if (raw.group === 'interlude' && raw.slot && !raw.clear &&
            (raw.sprite?.startsWith('cutin/') || !raw.sprite && current?.art)) {
          const previous = current?.art;
          if (previous && raw.sprite && current.visible !== false) {
            const begin = current.line === index ? previous.start : 0;
            if (start > begin) fleeting.push({ ...current, line:index, start:begin, end:start });
          }
          const art = { ...(!raw.sprite && previous), ...raw, start };
          panels.set(key, { ...current, kind:raw.kind, group:raw.group, id:raw.id, slot:raw.slot,
            key, line:index, start:current?.start ?? start, sprite:art.sprite, art });
          continue;
        }
        if (raw.clear && raw.group === 'interlude' && raw.slot) {
          const old = panels.get(key);
          if (old?.slot === raw.slot || old?.transmission) {
            panels.set(key, { ...old, sprite:undefined, slot:undefined, art:undefined, transmission:undefined });
          }
          continue;
        }
        // Hide preserves the content for a later reveal. Only clear removes
        // it, and a bare clear applies to this family of layers alone.
        if (raw.clear || raw.visible === false) {
          for (const [id, old] of panels) {
            if (old.group !== raw.group || raw.id !== '*' && id !== key) continue;
            const begin = old.line === index ? old.art?.start ?? old.start : 0;
            const end = start + Math.max(raw.duration ?? 0, 0);
            // A mask followed immediately by a hidden slot is setup for
            // its next switch. It has no visible interval to play yet.
            const setup = raw.group === 'interlude' && raw.visible === false && old.line === index &&
              start === begin && !old.sprite && !old.bg;
            if (!setup && old.visible !== false && end > begin) {
              const timerExit = raw.group === 'timer' && raw.opacityFrom != null && raw.opacity != null
                ? { line:old.line, start:old.start, at:start, duration:raw.duration ?? 0, from:raw.opacityFrom, to:raw.opacity } : undefined;
              const shapeExit = raw.group === 'interlude' && raw.duration && (raw.shapeScale === 0 || raw.shapeScaleY === 0)
                ? { ...raw, start } : undefined;
              fleeting.push({ ...old, line:index, start:begin, end, leaving:old.line !== index, timerExit, shapeExit,
                fadeStyle:raw.fadeStyle ?? old.fadeStyle });
            }
            if (raw.clear) {
              panels.delete(id);
            }
            else panels.set(id, { ...old, visible:false });
          }
          if (raw.clear || raw.id === '*') continue;
        }
        // A geometry-only command moves an already-running timeline.
        // Keep its entry endpoints and independent playback duration.
        const sameHolder = raw.group === 'display' && !raw.bg && !raw.motif && !raw.sprite &&
          (!raw.animeKv || raw.animeKv === current?.animeKv);
        if (current && sameHolder && raw.entryFrom == null && raw.entryTo == null && raw.visible == null) {
          const sameTurn = current.line === index;
          panels.set(key, { ...current, line:index, start:sameTurn ? current.start : start,
            entryTime:sameTurn ? current.entryTime : 0,
            xFrom:raw.xFrom ?? current.xTo ?? current.x, yFrom:raw.yFrom ?? current.yTo ?? current.y,
            xTo:raw.xTo ?? current.xTo, yTo:raw.yTo ?? current.yTo,
            zoomFrom:raw.zoomFrom ?? current.zoom ?? current.zoomFrom, zoom:raw.zoom ?? current.zoom,
            opacity:raw.opacity ?? current.opacity, opacityFrom:raw.opacityFrom ?? current.opacity ?? 1,
            moveTime:raw.duration, zoomTime:raw.duration, moveDelay:sameTurn ? Math.max(0, start - current.start) : 0 });
          continue;
        }
        if ((raw.animeKv || raw.entryFrom != null) && current?.animeKv && current.line === index && start > current.start) {
          fleeting.push({ ...current, end:start });
        }
        const old = raw.shape || raw.animeKv ? undefined : panels.get(key);
        const panel = { ...old, ...raw, key, line:index, start };
        if (raw.group === 'cgitem') panel.ease = raw.ease;
        if (raw.animeKv || raw.entryFrom != null) panel.entryTime = raw.duration;
        if (raw.shape) panel.shapeTime = raw.duration;
        // Some EN channels intentionally carry a voice without artwork.
        // The unlabeled channel is identified by its simultaneous radio cue.
        // Once a slot has art, a failed load or clear cannot turn it into a call.
        if (raw.group === 'interlude' && raw.shape && (raw.label || line.cues?.some(c =>
          c.kind === 'sound' && c.key === 'd_gen_transmission' && cueTime(line, c) === start))) panel.transmission = true;
        if (panel.sprite || panel.bg) delete panel.transmission;
        if (raw.bg && !raw.motif) panel.motif = undefined;
        if (raw.motif && !raw.bg) panel.bg = undefined;
        if (raw.bg || raw.motif) panel.animeKv = undefined;
        // A new tween starts at the old destination, not at a stale
        // starting point from the previous command.
        if (old && old.line !== index) {
          panel.opacityFrom = raw.opacityFrom ?? old.opacity;
          panel.zoomFrom = raw.zoomFrom ?? old.zoom;
          panel.xFrom = raw.xFrom ?? old.xTo;
          panel.yFrom = raw.yFrom ?? old.yTo;
          panel.rotationFrom = raw.rotationFrom ?? old.rotation;
          panel.shapeScaleFrom = raw.shapeScaleFrom ?? old.shapeScale;
        }
        panels.set(key, panel);
        continue;
      }
      if (!['ambient','impact','focus','curtain','actor','filter','fade','shake'].includes(raw.kind)) continue;
      // A foreground strike can follow an otherwise invisible blocking
      // command. Keep its time on the same untrimmed clock as the sound.
      const cue: Motion = { ...raw, start:cueTime(source, raw) } as Motion;
      switch (cue.kind) {
        case 'actor':
          if (cue.groupJump) groupJumps.push(cue);
          break;
        case 'shake': {
          // An explicit stop cuts off an ongoing tremor, including a
          // negative-duration loop. A replacement takes over the camera.
          const previous = shakes.at(-1);
          if (previous && (cue.duration === 0 || (previous.duration ?? 0) < 0)) {
            previous.duration = Math.max(0, cue.start - previous.start);
          }
          if (cue.duration !== 0) shakes.push(cue);
          break;
        }
        case 'impact': {
          const type = impact(cue.motif);
          if (type) hits.push({ type, cue });
          break;
        }
        case 'ambient': weather.push(cue); break;
        case 'curtain': {
          if (cue.direction == null) curtainExits.clear();
          const directions = cue.direction == null ? [...curtains.keys()] : [cue.direction];
          for (const direction of directions) {
            curtainExits.delete(direction);
            const old = curtains.get(direction);
            const prior = movingCurtains.findLast(c => c.direction === direction);
            if (prior) prior.until = cue.start;
            const next: Curtain = { ...cue, line:index, direction,
              amountFrom:cue.amountFrom ?? old?.amount ?? 0, amount:cue.amount ?? 0,
              opacityFrom:cue.opacityFrom ?? old?.opacity ?? 1, opacity:cue.opacity ?? old?.opacity ?? 1,
              gradient:cue.gradient ?? old?.gradient, inherited:!!old && !prior };
            if (old || next.amount || next.amountFrom) movingCurtains.push(next);
            if (!next.amount || !next.opacity) {
              curtains.delete(direction);
              // Keep the command identity available across dialogue. Only
              // a mounted exit can use it, never a seek or a replacement.
              if (!next.block && cueDuration(next) && (next.amount || next.amountFrom) &&
                  (next.opacity || next.opacityFrom)) curtainExits.set(direction, next);
            } else curtains.set(direction, next);
          }
          break;
        }
        case 'focus':
        case 'filter': adjustments.push(cue); break;
        case 'fade': {
          // A nonblocking transition can span several spoken lines.
          // A new Blocker replaces it, even when that command is instant.
          blockerLine = cue.block === false && cue.duration ? index : undefined;
          const previous = washes.at(-1);
          let interrupted:number | undefined;
          if (previous?.open.block === false && previous.start + previous.duration > cue.start) {
            // A tint replacing a reveal at its first instant starts from
            // the exposed color, before that reveal has changed the alpha.
            if (cue.opacity && previous.open.start === cue.start) interrupted = previous.peak;
            previous.duration = Math.max(0, cue.start - previous.start);
            if (!previous.duration) washes.pop();
          }
          const color = isColor(cue.color) ? cue.color! : veil.color;
          const target = unit(cue.opacity);
          // The old initr form supplies only red. Preserve the current
          // green and blue channels unless the script supplies a triple.
          const red = cue.initR == null ? undefined : Math.round(clamp(cue.initR, 0, 255));
          const opacityFrom = unit(cue.opacityFrom ?? interrupted ?? veil.opacity);
          // A transparent prior blocker has no visible tint. Fade a white
          // ending directly to white without an intermediate grey wash.
          const base = closing && !opacityFrom ? color : veil.color;
          const colorFrom = isColor(cue.colorFrom) ? cue.colorFrom : red == null ? base
            : '#' + red.toString(16).padStart(2, '0') + veil.color.slice(3);
          const next = { ...cue, colorFrom, opacityFrom };
          if (target > 0) {
            // Keep each intermediate tint until the next starts. A zero
            // duration restatement at the same endpoint is a no-op.
            if (cover && !cue.duration && target === veil.opacity && color === veil.color && !cue.image) break;
            if (cover && cue.start > cover.start) {
              washes.push({ color:veil.color, peak:veil.opacity, start:cover.start, duration:cue.start - cover.start,
                close:cover, open:{ ...next, duration:0 }, slider:cover.style === 'slider',
                inverse:!!cover.inverse, reveal:false, image:veil.image });
            }
            cover = next;
          } else {
            if (opacityFrom > 0 && (cue.start || cue.duration || cover?.duration)) {
              const start = cover?.start ?? 0;
              const slider = cover?.style === 'slider' || cue.style === 'slider';
              const duration = Math.max(0, cue.start - start) + Math.max(0, cue.duration ?? 0);
              const last = washes.at(-1);
              if (last && last.start + last.duration > start) last.duration = Math.max(0, start - last.start);
              washes.push({ color:colorFrom!, peak:opacityFrom,
                start, duration, slider, inverse:!!cue.inverse, reveal:!cover, image:cue.image ?? veil.image,
                close:cover, open:next });
            }
            cover = undefined;
          }
          veil = { color, opacity:target };
          if (target && cue.image) veil.image = cue.image;
          break;
        }
      }
    }
    // Measure the actual exposure after all interruptions. A half-second
    // white fade can be replaced after only a few hundredths of a second.
    for (const wash of washes) {
      if (wash.color !== '#000000' && wash.duration < .5) wash.peak = Math.min(.32, wash.peak);
    }
    // Sort only by actual activation time. A delayed layer must not
    // displace one that is still visible, or erase another layer.
    const passing: Atmosphere[] = [];
    for (const cue of weather.sort((a,b) => a.start - b.start)) {
      const type = atmosphere(cue.motif);
      if (cue.motif && !type) continue;
      const layers = cue.motif || cue.layer != null ? [cue.layer ?? 1] : [...ambient.keys()];
      for (const layer of layers) {
        const old = ambient.get(layer);
        if (old) {
          // A controller's conditional exit can start on a clear. An
          // explicit script fade or an immediate replacement wins.
          const release = !cue.motif ? particlePhase('ambient',old.cue.motif!)?.release : undefined;
          const fadeOut = Math.max(0, cue.duration ?? release ?? (cue.fadeEffect ? .5 : 0));
          const until = cue.start + fadeOut;
          if (old.line === index || until > 0) passing.push({ ...old, until, fadeOut });
          ambient.delete(layer);
        }
        if (!type || !cue.motif) continue;
        const item = { type, cue, layer, line:index, order:weather.indexOf(cue) };
        ambient.set(layer, item);
      }
    }
    for (const [layer, item] of ambient) {
      if (item.line === index && !sustainedAtmosphere(item.cue.motif!)) {
        passing.push(item);
        ambient.delete(layer);
      }
    }
    const settled = [...ambient.values()].sort((a,b) => a.layer - b.layer);
    const settledCurtains = [...curtains.values()];
    const edges = [...settledCurtains.filter(c => c.line !== index), ...movingCurtains];
    const exits = [...curtainExits.values()].filter(c => c.line !== index);
    const active = [...panels.values()].filter(panel => panel.visible !== false);
    return {
      ...cast, angleFrom:cast.screen.angleFrom, pan:cast.screen.pan, panels:active.sort((a,b) => (a.layer ?? 10) - (b.layer ?? 10)), fleeting,
      ...lens(cast, active, fleeting, adjustments), frame, shakes, hits, passing, washes, cover, startVeil, veil, blockerLine, groupJumps,
      castFocus:castFocusWindows(line, frames[index - 1]),
      curtains:settledCurtains, edges, curtainExits:exits, ambient:settled,
    };
  });
}
