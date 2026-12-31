import type { StoryLibraryEntry } from './storyLibrary';
import { storyListSections, UNPLACED, type StoryElement, type StoryMap, type StoryPicture } from './storyMap';

export interface TerraNode extends StoryPicture {
  arcId: string;
  title: string;
  notes: string[];
}

export interface TerraArc {
  id: string;
  name: string;
  nodes: TerraNode[];
  notes: string[];
}

/** One cover at the origin gives library landmarks the normal map layout.
 * Keep this view out of the authored graph, arc picker and reading order. */
export function standaloneStory({ id, title, image, url }: StoryLibraryEntry): TerraArc {
  const arcId = 'library-' + id;
  return {
    id: arcId, name: title, notes: [],
    nodes: [{
      type: 'picture', id, arcId, title, notes: [], x: 0, y: 0, width: 1, height: 1,
      image: image?.replace(/^\//, '') ?? null, link: { title, story: id, url },
    }],
  };
}

export interface TerraEdge {
  from: string;
  to: string;
  dashed: boolean;
  directed: boolean;
}

function arcId(name: string) {
  if (name === UNPLACED) return 'unplaced';
  // The third main-story frame is headed "Rhodes Island   Ursus(Third Main Story)".
  if (/ursus\s*\(third main story\)/i.test(name)) return 'ursus';
  return name.split('(')[0].trim().toLowerCase().replace(/\s+/g, '-');
}

// Canva connectors meet the edges of covers, including the corners. Measuring
// to centres instead would favour a smaller picture over a wide one.
function nearest(nodes: TerraNode[], x: number, y: number, limit: number) {
  let match: TerraNode | undefined;
  for (const node of nodes) {
    const dx = Math.max(node.x - x, 0, x - node.x - node.width);
    const dy = Math.max(node.y - y, 0, y - node.y - node.height);
    const distance = Math.hypot(dx, dy);
    if (distance <= limit) {
      match = node;
      limit = distance;
    }
  }
  return match;
}

function connections(elements: StoryElement[], board: TerraNode[]) {
  const edges: TerraEdge[] = [];
  for (const line of elements) {
    if (line.type !== 'line') continue;
    // Lone Trail's arrow ends just under three pen widths short of
    // Retracing Our Steps. The legend examples and divider touch no covers.
    const a = nearest(board, line.x1, line.y1, 3 * line.width);
    const b = nearest(board, line.x2, line.y2, 3 * line.width);
    if (!a || !b || a === b) continue;
    const dashed = !!line.dash?.length;
    if (line.start) edges.push({ from: b.id, to: a.id, dashed, directed: true });
    if (line.end || !line.start) edges.push({ from: a.id, to: b.id, dashed, directed: !!line.end });
  }
  return edges;
}

/** A possible reading order. Both kinds of arrows point forward, but only
 * solid arrows require prior reading. The List order breaks ties between
 * parallel paths. Neither a tie nor adjacent rows imply a relationship. */
function readingOrder(input: TerraNode[], edges: TerraEdge[]) {
  const before = new Map(input.map(node => [node.id, new Set<string>()]));
  for (const edge of edges) {
    if (edge.directed) before.get(edge.to)!.add(edge.from);
  }
  const nodes: TerraNode[] = [];
  const remaining = new Set(input);
  while (remaining.size) {
    // If an edit introduces a cycle, keep every story and arrow visible.
    const pending = [...remaining];
    const next = pending.find(node => !before.get(node.id)!.size) ?? pending[0];
    nodes.push(next);
    remaining.delete(next);
    for (const sources of before.values()) sources.delete(next.id);
  }
  return nodes;
}

function annotations(elements: StoryElement[], board: TerraNode[], arcs: TerraArc[]) {
  const guide: string[] = [];
  const labels = elements.filter(element => element.type === 'text');
  const symbols = new Map<string, string>();
  for (const shape of elements) {
    if (shape.type !== 'shape' || !shape.fill) continue;
    const y = shape.y + shape.height / 2;
    if (shape.label || nearest(board, shape.x + shape.width / 2, y, 10)) continue;
    // The unlabelled star and heart are also drawn in the key. Match by
    // contour to read their captions from the board independently of colour.
    const caption = labels.find(label => label.x > shape.x && label.x < shape.x + 400
      && label.y <= y && y <= label.y + label.height);
    if (caption) symbols.set(shape.path, caption.text);
  }
  for (const element of elements) {
    if (element.type === 'line' || element.type === 'picture') continue;
    const x = element.x + element.width / 2, y = element.y + element.height / 2;
    if (element.type === 'shape') {
      const badge = element.label?.text ?? symbols.get(element.path);
      if (badge) nearest(board, x, y, 10)?.notes.push(badge);
      continue;
    }
    const { text } = element;
    if (arcs.some(arc => arc.name === text.trim())) continue;
    // Italics describe the frame's themes. The anime note applies to the
    // Chernobog arc. Other short notes sit next to individual stories.
    const node = nearest(board, x, y, 300);
    if (!node) guide.push(text);
    else if (element.italic || /watch the anime/i.test(text)) arcs.find(arc => arc.id === node.arcId)!.notes.push(text);
    else node.notes.push(text);
  }
  return guide;
}

/** Use the original, unextended map. storyListSections includes each comic
 * once, filing off-board ones by section without inventing prerequisite arrows. */
export function buildTerraGraph(map: StoryMap) {
  const arcs: TerraArc[] = storyListSections(map).map(({ name, note, stories }) => {
    const id = arcId(name);
    return {
      id, name, notes: note ? [note] : [],
      nodes: stories.map(picture => ({
        ...picture, arcId: id, notes: [],
        // The unlinked cover following Critical Phase Transition has its
        // title printed only on the art. Leave the link absent.
        title: picture.link?.title ?? (picture.id === 'MAHdC2AP9x8' ? 'Relaunch Anchor' : 'Untitled'),
      })),
    };
  });
  const pictures = arcs.flatMap(arc => arc.nodes);
  const board = pictures.filter(node => !node.manga);
  const edges = connections(map.elements, board);
  const guide = annotations(map.elements, board, arcs);
  const nodes = readingOrder(board, edges).concat(pictures.filter(node => node.manga));
  for (const arc of arcs) arc.nodes = nodes.filter(node => node.arcId === arc.id);
  return { arcs, nodes, edges, guide };
}
