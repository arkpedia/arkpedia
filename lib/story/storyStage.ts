import type { StoryDirection, StoryFrame, StoryLine, StorySceneCue, StorySlot, StoryTableauCue } from './nativeStory';
import type { Motion } from './storyPicture';
import { cueDuration, cueTime } from './storyCueTiming';
import { slotIndex, slotStep } from './storyActorFrames';
import { easing, viewTimeline, type ViewChange, type ViewTimeline } from './storyViewTimeline';

const slots = ['l','m','r'] as const;
type BySlot<T> = Partial<Record<StorySlot,T>>;
type Change = StorySceneCue & { start:number };
type Pose = { x:number; y:number; opacity:number; zoom?:Motion; relative?:boolean };
type Tableau = { cue:StoryTableauCue; start:number; end:number; actors:BySlot<Motion>; tracks:BySlot<PortraitTrack> };
export type PortraitTrack = {
  slot:StorySlot; frame:StoryFrame; start:number; end?:number; entrance:number; departure?:number;
  enter?:StoryDirection; exit?:StoryDirection; actions:Motion[]; initial:Pose; pose:Pose; authored:boolean; front?:true;
};
type CameraPose = { x:number; y:number; zoom:number; scaleY:number };
export type BackdropTrack = {
  frame:StoryFrame; start:number; end?:number; entrance:number; inherited?:boolean; pan?:Motion;
  angleFrom:number; rotate?:Change;
  travel?:ViewTimeline<CameraPose>; spin?:ViewTimeline<{ angle:number }>;
};

function panFromCrop(frame:StoryFrame): Motion | undefined {
  return frame.crop && { ...frame.crop, kind:'pan', duration:0, start:0 };
}

function pose(x?:number, y?:number, zoom?:number, scaleY = zoom):Partial<CameraPose> {
  return { ...(x != null && { x }), ...(y != null && { y }),
    ...(zoom != null && { zoom }), ...(scaleY != null && { scaleY }) };
}

function backdrop(line:StoryLine, frame:StoryFrame, prior?:BackdropTrack) {
  const hasChanges = line.cues?.some(c => c.kind === 'scene' && c.plane === 'backdrop');
  const same = prior && frame.bg === prior.frame.bg && JSON.stringify(frame.panorama) === JSON.stringify(prior.frame.panorama)
    && JSON.stringify(frame.crop) === JSON.stringify(prior.frame.crop);
  const old = prior && (same || hasChanges) ? prior : undefined;
  const start = old?.frame ?? (hasChanges ? {} : frame);
  let current:BackdropTrack = {
    frame:start, start:0, entrance:0, pan:old?.pan ?? panFromCrop(start),
    angleFrom:old?.frame.rotate?.angle ?? 0, inherited:!!old, travel:old?.travel, spin:old?.spin,
  };
  const passing:BackdropTrack[] = [];
  const pans:Motion[] = [];
  const rotations:ViewChange<{angle:number}>[] = [];
  function finish() {
    // Collect only moves on this exposure. A long pan on the previous
    // image must never become the origin of its replacement.
    if (pans.length) {
      const position = current.pan ?? current.frame.panorama;
      const zoom = position?.zoom ?? 1;
      const travel = viewTimeline<CameraPose>({
        x:position?.x ?? 0, y:position?.y ?? 0, zoom, scaleY:current.pan?.scaleY ?? zoom,
      }, pans.map(c => ({
        start:c.start, duration:cueDuration(c), easing:easing(c),
        from:pose(c.xFrom, c.yFrom, c.zoomFrom, c.scaleYFrom), to:pose(c.x, c.y, c.zoom, c.scaleY),
      })))!;
      current.travel = travel;
      const last = travel.spans.at(-1)!;
      current.pan = { ...pans.at(-1)!, ...last.to, xFrom:last.from.x, yFrom:last.from.y,
        zoomFrom:last.from.zoom, scaleYFrom:last.from.scaleY };
      pans.length = 0;
    }
    if (rotations.length) {
      current.spin = viewTimeline({ angle:current.angleFrom }, rotations);
      rotations.length = 0;
    }
  }
  for (const raw of line.cues ?? []) {
    if (raw.kind === 'scene' && raw.plane === 'backdrop') {
      finish();
      const start = cueTime(line, raw);
      const next = raw.frame ?? frame;
      const entrance = raw.duration ?? 0;
      // The incoming plane fades over the previous one. An explicit
      // clear is black, never a look ahead at the section's cover.
      if (start > current.start || current.frame.bg && entrance > 0) passing.push({ ...current, end:start + entrance });
      current = { frame:next, start, entrance, pan:panFromCrop(next), angleFrom:0 };
    } else if (raw.kind === 'scene' && raw.plane === 'rotation') {
      current.rotate = { ...raw, start:cueTime(line, raw) };
      current.frame = raw.frame ?? frame;
      rotations.push({ start:current.rotate.start, duration:raw.duration ?? current.frame.rotate?.duration ?? 0,
        easing:easing(raw), to:{ angle:current.frame.rotate?.angle ?? 0 } });
    } else if (raw.kind === 'pan') {
      pans.push({ ...raw, start:cueTime(line, raw) });
    }
  }
  finish();
  if (line.text) current.frame = frame;
  return { screen:current, backdrops:passing };
}

const resting = ():Pose => ({ x:0, y:0, opacity:1 });
const art = (frame:StoryFrame, slot:StorySlot) => frame[slot]?.endsWith('/char_empty.png') ? undefined : frame[slot];
// Only the face number can vary. Modern files keep #N even on the
// mirror. The legacy char_x_1/char_x_N.png mapping stores #N in the
// filename and keeps the costume in the parent directory.
function body(file:string) {
  const legacy = /^(char_\d+_\w+)_1\/\1_\d+\.png$/.exec(file);
  return legacy ? legacy[1] + '_1.png' : file.slice(file.lastIndexOf('/') + 1).replace(/#\d+/, '');
}
function expressionPose(old:PortraitTrack | undefined, file:string | undefined, frame:StoryFrame) {
  if (!old || !file || old.exit || old.pose.opacity === 0 || old.pose.relative ||
      old.frame.bg !== frame.bg || frame.entry?.[old.slot]) return;
  const before = art(old.frame, old.slot);
  if (!before || body(before) !== body(file)) return;
  // Only carry the absolute slot placement. A previous fade or a relative
  // CharacterAction belongs to its own appearance.
  return { ...old.pose, opacity:1 };
}
function portrait(slot:StorySlot, frame:StoryFrame, initial:Pose, cue?:Change):PortraitTrack {
  const enter = cue && frame.entry?.[slot];
  return { slot, frame, initial, pose:{ ...initial }, actions:[], start:cue?.start ?? 0, enter,
    entrance:cue?.duration ?? (enter ? .4 : 0), authored:!!cue };
}

function apply(track:PortraitTrack, cue:Motion) {
  const { pose } = track;
  if (cue.action === 'zoom') {
    cue.zoomFrom ??= pose.zoom?.zoom ?? 1;
    pose.zoom = cue;
  }
  for (const axis of ['x','y'] as const) {
    const from = axis === 'x' ? 'xFrom' : 'yFrom';
    if (cue[axis] == null && cue[from] == null) continue;
    cue[from] ??= pose[axis];
    // CharacterAction uses displacements. CharSlot's posFrom and posTo
    // are absolute offsets from the named slot, including equal endpoints.
    if (cue.relative && cue[axis] != null) cue[axis] += pose[axis];
    pose.relative = cue.relative;
    pose[axis] = cue[axis] ?? 0;
  }
  if (cue.opacity != null || cue.opacityFrom != null) {
    cue.opacityFrom ??= pose.opacity;
    pose.opacity = cue.opacity ?? 1;
  }
  if (cue.action === 'exit') {
    track.exit = cue.exit;
    pose.opacity = 0;
  }
  track.actions.push(cue);
}

function summary(track:PortraitTrack) {
  let last:Motion | undefined;
  for (const cue of track.actions) {
    if (last && last.start === cue.start && last.action === cue.action) {
      // Preserve both channels when a script splits opacity and position.
      const fields = Object.fromEntries(Object.entries(cue).filter(([,v]) => v !== undefined));
      last = { ...last, ...fields, duration:Math.max(last.duration ?? 0, cue.duration ?? 0) };
    } else last = cue;
  }
  return last;
}

// CharacterAction can precede a change of expression or a move from
// centre to the side. Bind only exact simultaneous replacements. A
// clear or a delayed change leaves the move on its original owner.
function bindChanges(sequence:(Change | Motion)[], previous:BySlot<PortraitTrack>, frame:StoryFrame) {
  const cast:BySlot<string> = {};
  const ordered:(Change | Motion)[] = [];
  const deferred = new Map<Change, Motion[]>();
  for (const slot of slots) cast[slot] = previous[slot]?.frame[slot];
  for (const [i,cue] of sequence.entries()) {
    if (cue.kind === 'scene') {
      for (const slot of slots) if (cue.plane === 'cast' || slot === cue.plane) cast[slot] = (cue.frame ?? frame)[slot];
      ordered.push(cue, ...(deferred.get(cue) ?? []));
      continue;
    }
    let replacement:Change | undefined;
    if (cue.action !== 'exit' && cue.slot) {
      for (let j = i + 1; j < sequence.length && sequence[j].start === cue.start; j++) {
        const change = sequence[j];
        if (change.kind !== 'scene' || change.plane !== 'cast' && change.plane !== cue.slot) continue;
        const next = change.frame ?? frame;
        const file = cast[cue.slot];
        if (!art(next, cue.slot)) {
          const to = file && slots.filter(slot => art(next, slot) === file);
          if (!to || to.length !== 1) break;
          // Legacy CharacterAction jumps of ±350 carry the centre actor
          // into the matching side of the new pair. Start at the old slot
          // and land at the new one instead of applying the move twice.
          if (cue.slot === 'm' && cue.relative && cue.action === 'jump' && cue.x === slotIndex[to[0]] * 350) {
            const old = previous.m;
            cue.xFrom = (old?.frame.m === file ? old.pose.x : 0) - slotIndex[to[0]] * slotStep;
            cue.x = 0;
          }
          cue.slot = to[0];
        } else if (file === next[cue.slot] || change.duration && file && !file.endsWith('/char_empty.png')) break;
        replacement = change;
        break;
      }
    }
    if (replacement) deferred.set(replacement, [...(deferred.get(replacement) ?? []), cue]);
    else ordered.push(cue);
  }
  return ordered;
}

/** Fold commands in source order, preserving each uninterrupted appearance.
 * Only the settled pose carries over to another row. Seeking or disabling
 * motion therefore cannot replay a departed actor or an old camera move. */
export function stagePictures() {
  let prior:BackdropTrack | undefined;
  let priorPerson:string | undefined;
  let previous:BySlot<PortraitTrack> = {};
  const dormant:BySlot<PortraitTrack> = {};
  return (line:StoryLine, frame:StoryFrame) => {
    const scene = backdrop(line, frame, prior);
    const sameBackdrop = !line.cues?.some(c => c.kind === 'scene' && c.plane === 'backdrop');
    prior = scene.screen;
    const tracks:BySlot<PortraitTrack> = {}, actors:BySlot<Motion> = {}, zooms:BySlot<Motion> = {};
    const opacity = { l:1, m:1, r:1 };
    const tableaux:Tableau[] = [], passingCast:PortraitTrack[] = [];
    const rawEvents:(Motion | Change)[] = [];
    for (const raw of line.cues ?? []) {
      if (raw.kind === 'tableau' && (raw.l || raw.m || raw.r) && raw.duration > 0) {
        const start = cueTime(line, raw);
        const end = Math.max(start + raw.duration, cueTime(line, { ...raw, at:raw.at + raw.duration }));
        tableaux.push({ cue:raw, start, end, actors:{}, tracks:{} });
      }
      if (raw.kind === 'scene' && raw.plane !== 'rotation' && raw.plane !== 'backdrop'
          || raw.kind === 'actor' && !raw.groupJump) rawEvents.push({ ...raw, start:cueTime(line, raw) });
    }
    const sequence = rawEvents.length ? bindChanges(rawEvents.sort((a,b) => a.start - b.start), previous, frame) : rawEvents;
    const changedPerson = priorPerson && line.person && priorPerson !== line.person;
    if (line.frame || sequence.some(c => c.kind === 'scene')) priorPerson = line.person;
    for (const shot of tableaux) {
      const source = sequence.find(c => c.kind === 'scene' && (c.at ?? 0) === shot.cue.at &&
        slots.some(slot => art(shot.cue, slot) && shot.cue[slot] === (c.frame ?? frame)[slot]));
      // The synthetic tableau may have been emitted after the actor's
      // blocking entrance. Its clock belongs to the stage change itself.
      if (source && source.start < shot.start) shot.start = source.start;
    }
    for (const slot of slots) {
      const old = previous[slot];
      const events = sequence.filter(c => c.kind === 'scene' ? c.plane === 'cast' || c.plane === slot
        : (c.slot ?? frame.focus ?? 'm') === slot);
      const scripted = events.some(c => c.kind === 'scene');
      const target = art(frame, slot);
      // Generic NPC art can represent another actor on a new cast.
      // A reply from offscreen or a new focus on an existing pair is
      // not a replacement. Require an explicit assignment of this slot.
      const recast = old && (line.frame?.entry?.[slot] || changedPerson && (line.frame || scripted) &&
        old.frame.focus === slot && frame.focus === slot && target && /(^|\/)avg_npc_/.test(target) &&
        (old.pose.x || old.pose.y || old.pose.zoom || old.pose.opacity !== 1) && !events.some(c => c.kind === 'actor'));
      const inherited = old && !recast && art(old.frame, slot) === target;
      const preset = (file?:string) => {
        const hidden = dormant[slot];
        if (hidden && (!art(hidden.frame, slot) || hidden.frame[slot] === file)) {
          return { ...hidden.pose, opacity:1 };
        }
        return resting();
      };
      const waiting:Motion[] = [];
      let retiring:PortraitTrack | undefined;
      const placement = (actor:PortraitTrack | undefined, file:string | undefined, next:StoryFrame) =>
        (recast && actor?.frame === old?.frame ? undefined : expressionPose(actor, file, next)) ?? preset(file);
      // Unaugmented stills have no change markers. A disappearing actor
      // can still own the outgoing move and fade immediately before a clear.
      let active = old && (scripted || !target && events.length)
        ? portrait(slot, old.frame, old.pose)
        : target && !scripted ? portrait(slot, frame, inherited ? old.pose : placement(old, target, frame)) : undefined;
      const arriving = !inherited && !scripted && frame.entry?.[slot];
      if (active && arriving && line.frame) { active.enter = arriving; active.entrance = .4; }
      function close(track:PortraitTrack, start:number, fade?:number, exit?:StoryDirection) {
        // An untimed clear can share its stamp with the outgoing move.
        // Keep that appearance just long enough to finish the move.
        track.end = fade == null ? track.actions.reduce((time,c) =>
          c.start === start ? Math.max(time, start + (c.duration ?? .36)) : time, start) : start + fade;
        track.departure = fade ?? 0;
        track.exit ??= exit;
        if (track.end <= track.start && !track.actions.length) return;
        retiring = track;
        const shot = tableaux.find(t => !t.tracks[slot] && t.cue[slot] === track.frame[slot]
          && t.start >= track.start && t.start <= track.end!);
        if (shot) {
          shot.start = Math.min(shot.start, track.start);
          shot.end = Math.max(shot.end, track.end);
          // A temporary portrait can reuse the same art after its mask
          // clears. Its motion belongs to the track, but the mask belongs
          // to this appearance. Never expose the later unmasked frame.
          const mask = shot.cue.mask?.[slot];
          if (mask) track.frame = { ...track.frame, mask:{ ...track.frame.mask, [slot]:mask } };
          shot.tracks[slot] = track;
          shot.actors[slot] = summary(track);
        } else passingCast.push(track);
      }
      for (const [i,cue] of events.entries()) {
        if (cue.kind === 'scene') {
          // A cast-only marker omits the backdrop. Keep that context
          // through intervening moves before the next expression.
          const next = cue.frame && !cue.frame.bg && frame.bg && sameBackdrop
            ? { ...cue.frame, bg:frame.bg } : cue.frame ?? frame;
          const file = art(next, slot);
          const same = active && !(recast && active.frame === old?.frame) && art(active.frame, slot) === file;
          if (same && active && active.pose.opacity !== 0 &&
              JSON.stringify(active.frame.mask?.[slot]) === JSON.stringify(next.mask?.[slot])
              && active.frame.material?.[slot] === next.material?.[slot] && !next.entry?.[slot]) {
            active.frame = next;
            continue;
          }
          if (active) {
            // Some scripts clear the cast, then immediately supply its
            // outgoing opacity ramp. Never give it to the next entrant.
            const after = events[i+1];
            const departing = !file && after && after.start === cue.start &&
              after.kind === 'actor' && (after.opacity === 0 || after.action === 'exit');
            close(active, cue.start, cue.duration ?? (departing ? after.duration ?? .36 : undefined),
              slot === 'r' ? cue.exit2 : undefined);
            if (departing && retiring) retiring.departure = 0;
          }
          const pose = same ? active!.pose : placement(active, file, next);
          active = file ? portrait(slot, next, { ...pose, opacity:pose.opacity || 1 }, cue) : undefined;
          // char_empty is an invisible staging slot. A position established
          // there is the origin of its replacement's next relative move.
          if (active) for (const command of waiting.splice(0)) apply(active, command);
          if (!next[slot]) {
            waiting.length = 0;
            delete dormant[slot];
          }
          continue;
        }
        // Older packages only describe the temporary cast by its tableau.
        const shot = !scripted && tableaux.find(t => t.cue[slot] && t.start <= cue.start && cue.start < t.end);
        if (shot) {
          const track = shot.tracks[slot] ??= portrait(slot, shot.cue, resting());
          apply(track, cue);
          shot.actors[slot] = summary(track);
          continue;
        }
        if (active) apply(active, cue);
        else if (retiring?.end && retiring.end > cue.start) apply(retiring, cue);
        else waiting.push(cue);
      }
      if (line.text && active && art(active.frame, slot) !== target) {
        const end = active.actions.reduce((time,c) => Math.max(time, c.start + (c.duration ?? .36)), active.start + active.entrance);
        if (active.pose.opacity === 0 && !active.exit) dormant[slot] = active;
        close(active, end);
        active = undefined;
      }
      if (line.text && target) {
        active ??= portrait(slot, frame, preset(target));
        for (const command of waiting) apply(active, command);
        active.frame = frame;
        delete dormant[slot];
      } else if (frame[slot] && !target && waiting.length) {
        const blank = portrait(slot, frame, preset());
        for (const command of waiting) apply(blank, command);
        dormant[slot] = blank;
      }
      if (!active) continue;
      tracks[slot] = active;
      opacity[slot] = active.pose.opacity;
      if (active.pose.zoom) zooms[slot] = active.pose.zoom;
      const final = summary(active);
      if (final) actors[slot] = final;
    }
    // A copy in the middle slot can be parked directly on the left
    // portrait. Keep the newly speaking expression above its older copy,
    // including the following listener turns, until the middle takes over.
    const { l, m } = tracks;
    if (l && m && frame.copy?.includes('l') && frame.copy.includes('m') &&
        l.pose.x - slotStep === m.pose.x && l.pose.y === m.pose.y &&
        l.pose.zoom?.zoom === m.pose.zoom?.zoom && body(l.frame.l!) === body(m.frame.m!) &&
        (frame.focus === 'l' || previous.l?.front && frame.focus !== 'm')) l.front = true;
    previous = tracks;
    // A masked portrait that stays on stage through several cast changes
    // belongs to its continuous track. Replaying a second synthetic copy
    // underneath would leak the silhouette through its fade.
    const flashes = tableaux.filter(t => slots.some(slot => {
      const file = art(t.cue, slot);
      if (!file || t.tracks[slot]) return !!file;
      const owner = (track?:PortraitTrack) => track?.slot === slot && track.frame[slot] === file &&
        JSON.stringify(track.frame.mask?.[slot]) === JSON.stringify(t.cue.mask?.[slot]) &&
        track.start < t.end && (track.end ?? Infinity) > t.start;
      return !owner(tracks[slot]) && !passingCast.some(owner) && !tableaux.some(shot => owner(shot.tracks[slot]));
    }));
    return { ...scene, tracks, actors, zooms, opacity, tableaux:flashes, passingCast };
  };
}
