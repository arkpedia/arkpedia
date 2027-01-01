import { parseNativeStory, type StoryLine } from './nativeStory';
import { storyRowPosition } from './storyRowAddress';
import { STORY_REVISION } from './storyRelease';
import supplement from '../../config/story-supplement.json';

// Offsets use the same UTF-16 units as the lettering runs. All positions
// refer to the original text, before personalizing any of the choices.
type Mark = [offset:number, titled:0 | 1];
type Row = { text:Mark[]; choices?:Record<number,Mark[]> };
export type DoctorMarkers = {
  version:number; package:string; revision:string;
  episodes:Record<string, { key:string; rows:Record<number,Row> }>;
};

/** A changed script, choice or row address invalidates the whole overlay.
 * Ignore People IDs and visual patches, which have independent revisions. */
export function doctorScriptKey(lines:StoryLine[]) {
  let key = 2166136261;
  for (const [i, line] of lines.entries()) {
    const row = JSON.stringify([line.rowId ?? i, line.kind, line.speaker, line.text,
      line.decision?.map(answer => [answer.label, answer.value]), line.branch?.decision, line.branch?.values]);
    for (let j = 0; j < row.length; j++) key = Math.imul(key ^ row.charCodeAt(j), 16777619);
  }
  return lines.length + '-' + (key >>> 0).toString(36);
}

/** Keep a single bare name. Each script occurrence supplies its own title. */
export function doctorName(raw:unknown):string | null {
  if (typeof raw !== 'string' || raw.length > 128 || /[\p{C}\p{Zl}\p{Zp}]/u.test(raw)) return null;
  const name = raw.normalize('NFC').trim().replace(/\s+/gu, ' ')
    .replace(/^(?:dr\.\s*|(?:dr|doctor)(?: |$))+/i, '');
  if (!name) return '';
  return Array.from(name).length <= 24 && /[\p{L}\p{N}]/u.test(name)
    && /^[\p{L}\p{N}\p{M}\p{P} ]+$/u.test(name) ? name : null;
}

type Edit = { start:number; end:number; label:string };

function adjusted(text:string, edits:Edit[]) {
  let cursor = 0, result = '';
  for (const { start, end, label } of edits) {
    result += text.slice(cursor, start) + label;
    cursor = end;
  }
  const shifted = (index:number) => edits.reduce((n, { start, end, label }) => {
    if (index <= start) return n;
    if (index < end) return n - (index - start);
    return n + label.length - (end - start);
  }, index);
  return { text:result + text.slice(cursor), shifted };
}

function withText(line:StoryLine, edit:ReturnType<typeof adjusted>) {
  const next = { ...line, text:edit.text };
  if (line.stageText) next.stageText = line.stageText.map(cue =>
    'ink' in cue && cue.ink ? { ...cue, ink:cue.ink.map(run =>
      ({ ...run, start:edit.shifted(run.start), end:edit.shifted(run.end) })) } : cue);
  return next;
}

function replace(text:string, marks:Mark[], name:string) {
  const edits:Edit[] = [];
  let cursor = 0;
  if (!Array.isArray(marks) || !marks.length) return;
  for (const mark of marks) {
    if (!Array.isArray(mark) || mark.length !== 2) return;
    const [offset, title] = mark;
    if (!Number.isInteger(offset) || offset < cursor || (title !== 0 && title !== 1)
        || text.slice(offset, offset + 6) !== 'Doctor') return;
    cursor = offset + 6;
    edits.push({ start:offset, end:cursor, label:title ? 'Dr. ' + name : name });
  }
  return adjusted(text, edits);
}

/** Personalize the complete section once, before projecting a path or log.
 * Never mutate the source, the speaker, a branch value or a public row ID. */
export function doctorLines(lines:StoryLine[], chapter:string, part:number, raw:string, data?:DoctorMarkers) {
  if (!raw || data?.version !== 1 || data.package !== STORY_REVISION || data.revision !== supplement.reader.revision) return lines;
  const episode = data.episodes?.[chapter + '/' + part];
  const name = doctorName(raw);
  if (!name || !episode?.rows || doctorScriptKey(lines) !== episode.key) return lines;
  const result = lines.slice();
  for (const [id, row] of Object.entries(episode.rows)) {
    const index = storyRowPosition(lines, Number(id));
    const line = lines[index];
    if (!line || !row || String(line.rowId ?? index) !== id) return lines;
    const edit = replace(line.text, row.text, name);
    if (!edit) return lines;
    const next = withText(line, edit);
    if (!!line.decision !== !!row.choices) return lines;
    if (row.choices) {
      if (!line.decision) return lines;
      next.decision = line.decision.slice();
      for (const [option, marks] of Object.entries(row.choices)) {
        const answer = line.decision[Number(option)];
        if (!answer || String(Number(option)) !== option) return lines;
        const label = replace(answer.label, marks, name);
        if (!label) return lines;
        next.decision[Number(option)] = { ...answer, label:label.text };
      }
    }
    result[index] = next;
  }
  return result;
}

const titles = { jp:'ドクター', kr:'박사', tw:'博士', cn:'博士' };
type Region = keyof typeof titles;

/** Keep user input out of command arguments. Each sentinel has the same
 * length as the parser's ordinary placeholder and carries no personal data. */
export function prepareRegionalDoctorText(raw:string) {
  if (raw.includes('\uE000')) throw Error('Reserved Doctor marker in source');
  return raw.replace(/(?:Dr\.[ \t]*)?\{@?(?:nickname|playerName)\}/gi, match =>
    '\uE000' + (match.startsWith('{') ? 'bare' : /\s/.test(match) ? 'spac' : 'head') + '\uE001');
}

export function displayRegionalDoctorLines(lines:StoryLine[], language:Region, raw:string) {
  const title = titles[language];
  const name = doctorName(raw);
  function personalize(text:string) {
    const edits:Edit[] = [];
    for (const match of text.matchAll(/\uE000(bare|head|spac)\uE001/g)) {
      const start = match.index, end = start + match[0].length;
      const prefix = match[1] === 'bare' ? '' : match[1] === 'head' ? 'Dr.' : 'Dr. ';
      // Korean commonly supplies a separate title and honorific after
      // the name. Keep the original suffix, including 님 where present.
      const rest = text.slice(end);
      const suffix = !name && rest.trimStart().startsWith(title);
      edits.push({ start, end:suffix ? end + rest.length - rest.trimStart().length : end,
        label:name ? prefix + name : suffix ? '' : title });
    }
    return edits.length ? adjusted(text, edits) : undefined;
  }
  return lines.map(line => {
    const edit = personalize(line.text);
    if (!edit) return line;
    const next = withText(line, edit);
    if (line.decision) next.decision = line.decision.map(answer => {
      const label = personalize(answer.label);
      return label ? { ...answer, label:label.text } : answer;
    });
    return next;
  });
}

export function parseRegionalStory(raw:string, language:Region, name = '') {
  return displayRegionalDoctorLines(parseNativeStory(prepareRegionalDoctorText(raw)), language, name);
}
