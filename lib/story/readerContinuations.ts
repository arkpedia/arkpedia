import type { StoryStats } from './nativeStory';
import type { StoryMap } from './storyMap';
import { buildTerraGraph } from './terraGraph';

/** Project the unambiguous, authored reading paths when compiling the reader.
 * Neither list order nor a missing local script may turn a fork into a straight line. */
export function readerContinuations(map: StoryMap, chapters: Map<string, StoryStats>) {
  const { nodes, edges } = buildTerraGraph(map);
  const ids = new Map(nodes.map(node => [node.id, node.link?.story]));
  const routes = new Map<string, Set<string | undefined>>();
  for (const edge of edges) {
    const from = ids.get(edge.from);
    if (!from || edge.dashed || !edge.directed) continue;
    const paths = routes.get(from) ?? new Set();
    paths.add(ids.get(edge.to));
    routes.set(from, paths);
  }
  for (const [from, paths] of routes) {
    if (paths.size !== 1) continue;
    const source = chapters.get(from);
    const [chapter] = paths;
    if (!source || !chapter || from === chapter) continue;
    const first = chapters.get(chapter)?.sections[0];
    if (first) source.next = { chapter, part:first.index };
  }
}
