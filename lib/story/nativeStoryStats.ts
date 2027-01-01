import type { StoryFrame, StoryLine, StoryPair, StorySpeaker } from './nativeStory';

export type Identity = Pick<StorySpeaker, 'id' | 'name' | 'icon'>;

export function tally() {
  const cast = new Map<string, StorySpeaker>();
  const pairs = new Map<string, StoryPair>();
  function speaker(person: Identity, firstLine: number, lines = 1) {
    const current = cast.get(person.id);
    if (current) current.lines += lines;
    else cast.set(person.id, { ...person, firstLine, lines });
  }
  function pair(a: string, b: string, count: number, firstLine?: number) {
    if (b < a) [a,b] = [b,a];
    const key = JSON.stringify([a,b]);
    const current = pairs.get(key);
    if (current) current.count += count;
    else pairs.set(key, { a, b, count, firstLine });
  }
  return {
    speaker, pair,
    merge(group: { cast: StorySpeaker[]; pairs: StoryPair[] }) {
      for (const member of group.cast) speaker(member, member.firstLine, member.lines);
      for (const { a, b, count } of group.pairs) pair(a, b, count);
    },
    result: () => ({
      cast: [...cast.values()].sort((a,b) => b.lines - a.lines),
      pairs: [...pairs.values()].sort((a,b) => b.count - a.count),
    }),
  };
}

/** One transition between named voices, within one scene. Anonymous speakers and alternate
 * choices break the chain. Counts estimate shared dialogue, never a relationship or affiliation. */
export function measureEpisode(lines: StoryLine[], identify: (label: string, frame?: StoryFrame) => Identity) {
  const totals = tally();
  let frame: StoryFrame | undefined;
  let previous: {id: string; line: number} | undefined;
  let words = 0;
  for (const [i, line] of lines.entries()) {
    frame = line.frame ?? frame;
    if (line.scene || line.kind === 'choice') previous = undefined;
    if (!(line.kind === 'choice' && line.text.startsWith('Choice: '))) {
      words += line.text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
    }
    if (!line.speaker) continue;
    if (!/[\p{L}\p{N}]/u.test(line.speaker)) { previous = undefined; continue; }
    const person = identify(line.speaker, frame);
    line.person = person.id;
    const rowId = line.rowId ?? i;
    totals.speaker(person, rowId);
    if (previous && previous.id !== person.id) totals.pair(previous.id, person.id, 1, previous.line);
    previous = { id: person.id, line: rowId };
  }
  return { ...totals.result(), words };
}

export const estimateMinutes = (words: number) => Math.max(1, Math.ceil(words / 220));
