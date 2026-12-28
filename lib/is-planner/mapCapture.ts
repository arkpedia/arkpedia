import { readFloorNumber } from './visionFloor';
import { findMarker, litRoads } from './visionGrid';
import { readEnergy } from './visionEnergy';
import { readNode } from './visionNodes';
import { clearTile, readCorridor, readRoads, surveyView, type RoadSurvey } from './visionRoads';
import type { Road } from './floorDraft';
import type { Floor2Layout } from './floorRoute';

export { readFloorNumber };

export type Frame = Pick<ImageData, 'data' | 'width' | 'height'>;

export interface FloorObservation {
  layout: Floor2Layout;
  current: number;
  energy?: number;
  // Marker centre and tile spacing in units of frame height. Session only.
  grid?: { x: number; y: number; pitch: number };
  nodes: Record<number, string>;
  roads?: Road[];
}

export function readFloorMap(frame: Frame, layouts: Floor2Layout[]): Floor2Layout | undefined {
  return readFloorObservation(frame, layouts)?.layout;
}

// An unconfirmed live floor must open on a start. During setup only, a
// visible HUD and destination can also locate a mid-run marker. An explicit
// current tile anchors a cropped view. Live reads instead pass the last
// accepted observation and never infer a position from a missing marker.
export function readFloorObservation(
  frame: Frame, layouts: Floor2Layout[], active?: Floor2Layout, anchor?: FloorObservation | number, setup = false,
  survey?: RoadSurvey | false,
): FloorObservation | undefined {
  const { data, width, height } = frame;
  if (width < height * 1.4 || width > height * 3 || height < 300 || data.length !== width * height * 4) return;
  const at = (x: number, y: number) => (Math.round(y) * width + Math.round(x)) * 4;
  const visible = (x: number, y: number, margin: number) =>
    x >= margin && x < width - margin && y >= margin && y < height - margin;
  // Green exit art has both yellow-green highlights and a dark silhouette.
  // Count only the highlights near the centre to avoid the surrounding glow.
  function exit(x: number, y: number, pitch: number) {
    if (!visible(x, y, pitch * .16 + 1)) return false;
    let green = 0, dark = 0;
    for (let u = -7; u <= 7; u++) for (let v = -7; v <= 7; v++) {
      const i = at(x + u * pitch / 45, y + v * pitch / 45);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (g >= 48 && g > r + 3 && g > b + 17 && r > b + 5) green++;
      if (g < 35) dark++;
    }
    return green > 40 && dark > 30;
  }

  // A hidden exit can look like a regular node. Require actual foreground
  // against a dark background there before using the junction fallback.
  // This distinguishes a pan by a whole tile from a different start.
  function occupied(x: number, y: number, pitch: number) {
    if (!visible(x, y, pitch * .16 + 1)) return false;
    let bright = 0, dark = 0;
    for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) {
      const i = at(x + u * pitch * .03, y + v * pitch * .03);
      const level = Math.max(data[i], data[i + 1], data[i + 2]);
      if (level > 75) bright++;
      if (level < 30) dark++;
    }
    return bright >= 10 && dark >= 8;
  }

  // Even a manual tile anchor must not relabel a different floor.
  const floor = readFloorNumber(frame);
  if (active && floor && (active.floor ?? 2) !== floor) return;
  const best = findMarker(frame);
  if (!best) return;
  const { x, y, pitch } = best;
  const manual = typeof anchor === 'number' ? anchor : undefined;
  if (manual !== undefined && !active?.nodes.includes(manual)) return;
  const prior = typeof anchor === 'object' && anchor.layout.id === active?.id &&
    (anchor.layout.floor ?? 2) === (active.floor ?? 2) ? anchor : undefined;
  const grid = { x: x / height, y: y / height, pitch: pitch / height };
  const still = prior?.grid && Math.hypot(grid.x - prior.grid.x, grid.y - prior.grid.y) <= .05 * prior.grid.pitch &&
    Math.abs(grid.pitch / prior.grid.pitch - 1) <= .03;
  const candidates: { layout: Floor2Layout; current: number; score: number }[] = [];
  // All hypotheses share the same marker-relative lattice. Read each patch
  // only once, even when several board translations could explain the view.
  const seen = new Map<number, string | undefined>();
  const node = (dx: number, dy: number, boss = false, includeHidden = false) => {
    const key = (boss ? 1000 : 0) + dy * 32 + dx;
    if (!seen.has(key)) seen.set(key, readNode(frame, x + dx * pitch, y - dy * pitch, pitch, boss, true));
    const kind = seen.get(key);
    return !includeHidden && kind === 'HIDDEN' ? undefined : kind;
  };
  for (const layout of active ? [active] : layouts) {
    if (floor && (layout.floor ?? 2) !== floor) continue;
    const columns = layout.width ?? 5, rows = layout.height ?? 4;
    const { lit, dark } = litRoads(frame, best, columns);
    const unchanged = prior?.grid && Object.entries(prior.nodes).filter(([key, kind]) => {
      const id = Number(key);
      return node(id % columns - prior.current % columns,
        Math.floor(id / columns) - Math.floor(prior.current / columns), kind === 'BATTLE_BOSS') === kind;
    }).length;
    for (const current of active || (setup && floor) ? layout.nodes : [layout.start]) {
      const midRun = !active && current !== layout.start;
      if (manual !== undefined) {
        if (current === manual) candidates.push({ current, layout, score: 1 });
        continue;
      }
      const col = current % columns, row = Math.floor(current / columns);
      const offsetX = (id: number) => id % columns - col;
      const offsetY = (id: number) => Math.floor(id / columns) - row;
      // At large zoom the game pans the outer rows into the playable area.
      const expectedY = Math.max(.18 * height, Math.min(.76 * height, .47 * height + ((rows - 1) / 2 - row) * pitch));
      const missX = Math.abs(x + ((columns - 1) / 2 - col) * pitch - width / 2) / pitch;
      const missY = Math.abs(y - expectedY) / pitch;
      const centred = missX <= .39 && missY <= .32;
      // When the camera follows the player across several tiles, neither
      // screen centre nor displacement locates the marker. Two independent
      // exits can register a confirmed layout even after a long detour.
      let exits = 0, cropped = false;
      for (const cell of layout.exits) {
        const dx = offsetX(cell), dy = offsetY(cell);
        if (!visible(x + dx * pitch, y - dy * pitch, pitch * .16 + 1)) cropped = true;
        if ([1, .97, 1.03].some(s => exit(x + dx * pitch * s, y - dy * pitch * s, pitch))) exits++;
      }
      const registered = (active || midRun) && exits >= 2;
      if (!centred && !prior?.grid && !registered) continue;
      const roads = layout.edges.filter(edge => edge.includes(current)).map(([a, b]) => a + b - 2 * current);
      const extra = roads.length ? lit.filter(delta => !roads.includes(delta)) : [];
      const missing = !active && lit.length ? dark.filter(delta => roads.includes(delta)) : [];
      const mismatch = extra.length + missing.length;
      if (mismatch > 1) continue;
      // Only evaluate expensive boss references for plausible translations.
      // The PC zoom button jumps between the two scales and recentres the
      // camera. Only reconsider the same tile, with corroborating landmarks.
      const scale = prior?.grid ? grid.pitch / prior.grid.pitch : 1;
      const toggle = current === prior?.current && Math.abs(Math.max(scale, 1 / scale) - 1.72) < .14;
      const drifted = prior?.grid && !centred && !toggle && Math.hypot((grid.x - prior.grid.x) / grid.pitch + offsetX(prior.current),
        (grid.y - prior.grid.y) / grid.pitch - offsetY(prior.current)) >= .65;
      if (drifted && !registered && !layout.bosses?.length && !exits) continue;
      const visibleExit = exits > 0 || layout.bosses?.some(id => node(offsetX(id), offsetY(id), true) === 'BATTLE_BOSS');
      // A new run can be opened mid-floor only for review. Exclude
      // layouts missing a visible exit or plausible neighbouring tiles.
      if (midRun && (!visibleExit || (layout.exits.length > 1 && exits < 2) ||
          (!registered && !layout.bosses?.length && lit.length < 1))) continue;
      // A single incorrect road should not veto an independently located
      // map. Preserve the pan guard when the disagreement is only a glint.
      if (mismatch) {
        const other = current + (extra[0] ?? missing[0]);
        const dx = offsetX(other), dy = offsetY(other);
        const end = { x: x + dx * pitch, y: y - dy * pitch };
        const locked = prior?.current === current && still;
        if (!(registered || visibleExit && centred || locked) || !layout.nodes.includes(other) ||
            Math.abs(dx) + Math.abs(dy) !== 1 || !clearTile(frame, best, pitch) || !clearTile(frame, end, pitch) ||
            !node(dx, dy, false, true) || readCorridor(frame, best, end) !== !!extra.length) continue;
      }
      let score = 0;
      if (prior?.grid) {
        // Predict relative motion in tile units. Pan can move the grid with
        // no player movement, so prefer matching previously seen landmarks.
        const old = prior.grid;
        const dx = (grid.x - old.x) / grid.pitch + offsetX(prior.current);
        const dy = (grid.y - old.y) / grid.pitch - offsetY(prior.current);
        const drift = Math.hypot(dx, dy);
        const rescaled = Math.abs(grid.pitch / old.pitch - 1);
        const zoom = current === prior.current && rescaled >= .075 && rescaled < .45 && drift < .65 && Math.abs(dy) < .35;
        const displaced = !centred && !zoom && !toggle && drift >= .4;
        const continuous = drift < .23;
        const stationary = continuous && prior.current === current && rescaled < .07;
        let shared = 0, conflicts = 0;
        let distinctive = false;
        for (const [key, kind] of Object.entries(prior.nodes)) {
          const id = Number(key);
          if (id === current || !layout.nodes.includes(id)) continue;
          const found = node(offsetX(id), offsetY(id), kind === 'BATTLE_BOSS');
          // A resolved event loses its icon when the player leaves. It
          // supplies neither a positive landmark nor a contradiction.
          if (id === prior.current && found === 'EMPTY' && kind !== 'EMPTY') continue;
          if (found === kind) {
            shared++;
            if (kind !== 'EMPTY' && Object.values(prior.nodes).filter(value => value === kind).length === 1) distinctive = true;
          } else if (found) conflicts++;
        }
        // A one-tile pan has the same marker displacement as a move. If
        // the surroundings still agree with the old position, do not move.
        if (current !== prior.current) {
          if (unchanged && unchanged >= shared && !(registered && exits >= 3 && shared >= 1)) continue;
          // A lone clearing or repeated combat icon cannot locate a move.
          if (!visibleExit && shared < 2 && !distinctive) continue;
        }
        // An arbitrary pan can make a different floor look like a match.
        // Reject a large unexplained shift even when common icons repeat.
        const aligned = (shared >= 1 && (continuous || centred)) ||
          (shared >= 2 && (drift < .4 || zoom || (toggle && distinctive)));
        // On a boss floor there may be only one anchor. Require multiple
        // matching neighbours as well before accepting a camera jump.
        const recovered = registered || (visibleExit && shared >= 2 && distinctive);
        if (displaced && !recovered) continue;
        if (conflicts || !(stationary || aligned || recovered || (visibleExit && centred))) continue;
        score = shared * 4 + Number(continuous) * 2 + Number(centred) + (exits || Number(!!visibleExit)) * 3;
      } else if (visibleExit) {
        // Several starting layouts have the same exit offsets. The outer
        // row can be clamped near the edge when the map is enlarged.
        score = 4 + (registered ? exits : 0) + Number(missX < .17 && missY < .17);
        if (midRun && !registered && !layout.bosses?.length &&
            layout.nodes.filter(id => id !== current && !layout.exits.includes(id) && node(offsetX(id), offsetY(id))).length < 2) continue;
      } else if (cropped && pitch > .23 * height && missX <= .22 && missY <= .22) {
        // In a tightly framed opening, three revealed neighbours on known
        // roads can identify the junction even if the exit is above the HUD.
        const adjacent = roads.map(delta => current + delta);
        const landmarks = adjacent.filter(id => node(offsetX(id), offsetY(id)));
        if (roads.length === 4 && landmarks.length >= 3 &&
            layout.exits.some(id => occupied(x + offsetX(id) * pitch, y - offsetY(id) * pitch, pitch))) score = 1;
      }
      if (score) candidates.push({ current, layout, score: score - mismatch * .5 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  if (!candidates.length || candidates[1]?.score === candidates[0].score) return;
  const { current, layout } = candidates[0];
  const columns = layout.width ?? 5;
  const nodes: Record<number, string> = {};
  for (const cell of layout.nodes) {
    if (cell === current || layout.exits.includes(cell)) continue;
    if (layout.bosses?.includes(cell)) {
      if (node(cell % columns - current % columns, Math.floor(cell / columns) - Math.floor(current / columns), true)) {
        nodes[cell] = 'BATTLE_BOSS';
      }
      continue;
    }
    const kind = node(cell % columns - current % columns, Math.floor(cell / columns) - Math.floor(current / columns));
    if (kind) nodes[cell] = kind;
  }
  const observation: FloorObservation = { layout, current, grid, nodes, energy: readEnergy(frame) };
  // A moving camera or player may momentarily put the wrong road under
  // the projected lattice. Wait for a stationary observation.
  if (survey === false || (prior?.grid && (prior.current !== current || !still))) return observation;
  if (survey && (layout !== active || !surveyView(survey, current, grid))) return observation;
  const points = new Map<number, { x: number; y: number }>();
  for (const cell of layout.nodes) {
    const dx = cell % columns - current % columns;
    const dy = Math.floor(cell / columns) - Math.floor(current / columns);
    const point = { x: x + dx * pitch, y: y - dy * pitch };
    if (!clearTile(frame, point, pitch) || layout.bosses?.includes(cell)) continue;
    if (cell === current || (layout.exits.includes(cell) ? exit(point.x, point.y, pitch) : node(dx, dy, false, true))) {
      points.set(cell, point);
    }
  }
  observation.roads = readRoads(frame, points, columns, survey?.settled);
  return observation;
}
