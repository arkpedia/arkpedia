import type { StoryLine } from './nativeStory';

/** Original decision line -> option position. Duplicate labels and values are valid. */
export type StoryAnswers = Record<number, number>;

interface Route {
  value: string;
  active: boolean;
  edits: StoryAnswers;
  cost: number;
}

/** The script tests the most recent *played* decision. A nested question on
 * another path must leave the previous value intact. Keeping one route per
 * value and active flag bounds the search even in long sequences of choices. */
function walk(lines: StoryLine[], answers: StoryAnswers, target: number, search = false,
  visit?: (line: StoryLine, index: number) => void, beforeBranch?: (marker: StoryLine) => void) {
  let routes: Route[] = [{ value: '', active: true, edits: {}, cost: 0 }];
  for (let i = 0; i <= target; i++) {
    const line = lines[i];
    // The importer flushes pending actions at the next numbered row,
    // including predicates. Those commands ran *before* this test.
    if (line.branch && beforeBranch && routes.every(route => route.active)) beforeBranch(line);
    if (line.join !== undefined || line.branch) {
      for (const route of routes) route.active = line.branch ? line.branch.values.includes(route.value) : true;
    }
    if (routes.every(route => route.active)) visit?.(line, i);
    if (i === target || !line.decision) continue;

    const next = new Map<string, Route>();
    function keep(route: Route) {
      const key = Number(route.active) + ':' + route.value;
      const old = next.get(key);
      if (!old || route.cost < old.cost) next.set(key, route);
    }
    const selected = line.decision[answers[i]] ? answers[i] : undefined;
    for (const route of routes) {
      if (!route.active) { keep(route); continue; }
      for (const [index, option] of line.decision.entries()) {
        if (!search && selected !== undefined && index !== selected) continue;
        const candidate = { ...route, value: option.value };
        if (search && index !== selected) {
          candidate.edits = { ...route.edits, [i]:index };
          // Prefer any number of unanswered prompts over changing a previous answer.
          candidate.cost += selected === undefined ? 1 : lines.length + 1;
        }
        keep(candidate);
      }
    }
    routes = [...next.values()];
  }
  return routes;
}

/** Resolve a bookmark or #line link, including an old predicate marker.
 * Remove assumptions for unrelated prompts and already rejoined branches. */
export function inferStoryAnswers(lines: StoryLine[], index: number, answers: StoryAnswers = {}): StoryAnswers {
  if (!Number.isInteger(index) || index < 0 || index >= lines.length) return answers;
  const reachable = (selection: StoryAnswers) => walk(lines, selection, index).every(route => route.active);
  if (reachable(answers)) return answers;
  const best = walk(lines, answers, index, true).filter(route => route.active).sort((a, b) => a.cost - b.cost)[0];
  if (!best) return answers;
  const result = { ...answers, ...best.edits };
  for (const key of Object.keys(best.edits).map(Number)) {
    if (Object.hasOwn(answers, key)) result[key] = answers[key];
    else delete result[key];
    if (!reachable(result)) result[key] = best.edits[key];
  }
  return result;
}

/** While a prompt is unanswered only show rows common to all possible
 * replies. Marker rows keep their original addresses but never render. */
export function visibleStoryIndices(lines: StoryLine[], answers: StoryAnswers): number[] {
  const indices: number[] = [];
  walk(lines, answers, lines.length - 1, false, (line, index) => {
    if (!line.branch) indices.push(index);
  });
  return indices;
}

type Marker = Pick<StoryLine, 'scene' | 'frame' | 'caption' | 'stageText' | 'cues' | 'textAt' | 'endCues'>;

/** Shift only the following row's authored clock. cueTime applies blocking
 * holds once, in source order, across the joined cue list. */
function foldMarkers(markers: Marker[], line: StoryLine) {
  if (!markers.length) return line;
  const next = { ...line };
  for (const marker of markers.reverse()) {
    if (marker.textAt) {
      const offset = marker.textAt;
      const shift = (at = 0) => Math.round((offset + at) * 1000) / 1000;
      next.textAt = shift(next.textAt);
      if (next.cues) next.cues = next.cues.map(c => ({ ...c, at:shift(c.at),
        ...(c.kind === 'dialog' && c.textAt !== undefined && { textAt:shift(c.textAt) }) }));
      if (next.stageText) next.stageText = next.stageText.map(c =>
        c.kind === 'location' || c.kind === 'spell' || c.kind === 'clear' ? { ...c, at:shift(c.at) } : c);
    }
    if (marker.scene) next.scene = true;
    if (marker.frame && !next.frame) next.frame = marker.frame;
    if (marker.caption) next.caption = [marker.caption, next.caption].filter(Boolean).join('\n');
    if (marker.stageText) next.stageText = [...marker.stageText, ...next.stageText ?? []];
    if (marker.cues) next.cues = [...marker.cues, ...next.cues ?? []];
  }
  return next;
}

/** Compact reader rows and their corresponding source indices. Fold effects on
 * matching predicate markers into the next turn, or the outro at section end. */
export function storyChoicePath(source: StoryLine[], answers: StoryAnswers) {
  const indices: number[] = [];
  const lines: StoryLine[] = [];
  let markers: Marker[] = [];
  let current: StoryLine['frame'];
  walk(source, answers, source.length - 1, false, (line, index) => {
    if (line.branch) {
      // The boundary and any outro are after the test. All actions
      // leading up to it have already been collected on their own path.
      markers.push({ scene:line.scene, endCues:line.endCues });
      return;
    }
    indices.push(index);
    let active = foldMarkers(markers, line);
    if (active.frame?.inheritPortraits) {
      // The importer's still spans every alternative. A slot untouched
      // after a fork must retain the portrait from the actual reply.
      const { inheritPortraits, ...frame } = active.frame;
      for (const slot of inheritPortraits) {
        const actor = current?.[slot];
        if (actor) frame[slot] = actor;
        else delete frame[slot];
      }
      active = { ...active, frame };
    }
    if (active.frame) current = active.frame;
    lines.push(active);
    markers = [];
  }, ({ frame, cues, caption, stageText, textAt }) => {
    if (frame || cues || caption || stageText || textAt) markers.push({ frame, cues, caption, stageText, textAt });
  });
  const last = lines.length - 1;
  if (last >= 0 && markers.length) {
    const tail = foldMarkers(markers, { kind:'narration', text:'', cues:markers.flatMap(m => m.endCues ?? []) });
    const outro = tail.cues ?? [];
    const at = tail.textAt;
    if (at && !outro.some(c => (c.at ?? 0) >= at)) outro.push({ kind:'textEnd', at });
    if (outro.length) lines[last] = { ...lines[last], endCues: [...lines[last].endCues ?? [], ...outro] };
  }
  return { indices, lines };
}
