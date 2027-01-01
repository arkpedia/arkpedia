/** Offline comparison against raw English scripts. Filter the source by
 * reply before importing, then compare with the packaged reader's path.
 * Arguments are the EN checkout, data importer/scripts/imports, reader directory. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseNativeStory, type StoryCue, type StoryFrame, type StoryLine, type StoryStats } from '../../lib/story/nativeStory';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { inferStoryAnswers, storyChoicePath, type StoryAnswers } from '../../lib/story/storyChoices';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';

const [en, importer, root] = process.argv.slice(2);
assert(root, 'Expected EN checkout, imports directory and story-reader directory');
const read = (file:string) => JSON.parse(readFileSync(file, 'utf8'));
const source = join(en, 'en/gamedata/story');
const revision = execFileSync('git', ['-C', en, 'rev-parse', 'HEAD'], { encoding:'utf8' }).trim();
const { storySource } = require(resolve(importer,'story-source.mjs'));
const { storyCues } = require(resolve(importer,'story-cues.mjs'));
const art = read(join(importer, 'story-art-index.json'));
const pictures = new Set(art.backgrounds);
const readCue = storyCues(read(join(source, 'story_variables.json')));
const total = { sections:0, prompts:0, replies:0, predicates:0, paths:0, rows:0, timed:0, instantClears:0 };
type Observation = { row:number; command:string; textIndex:number };
type Command = { index:number; decision:boolean; references?:string[] };
type Replay = { text:string; frames:Record<number,StoryFrame>; cues:Record<number,StoryCue[]> };

// Keep every single alternative and all routes inferred for predicate
// addresses. Avoid the Cartesian product of unrelated decisions.
function scenarios(lines:StoryLine[]) {
  const cases:StoryAnswers[] = [{}];
  for (const [index, line] of lines.entries()) {
    if (line.branch) {
      total.predicates++;
      cases.push(inferStoryAnswers(lines,index-1), inferStoryAnswers(lines,index));
    }
    if (!line.decision) continue;
    total.prompts++;
    const reached = inferStoryAnswers(lines,index);
    for (const [option] of line.decision.entries()) cases.push({ ...reached, [index]:option });
  }
  return cases;
}

function compare(section:string, file:string, lines:StoryLine[]) {
  total.sections++;
  const raw = readFileSync(join(source,file + '.txt'), 'utf8').replace(/^\uFEFF/, '');
  const trace:Observation[] = [];
  const replay:Replay = storySource(raw,file,pictures,undefined,readCue,(entry:Observation) => {
    if (/^\[(decision|predicate)\b/i.test(entry.command)) trace.push(entry);
  });
  const addresses:number[] = [];
  parseNativeStory(replay.text, replay.frames, replay.cues, (i,row) => { addresses[i] = row; });
  const commands = new Map<number,Command>();
  for (const { row,command,textIndex } of trace) commands.set(row, {
    index:addresses[textIndex], decision:/^\[decision\b/i.test(command),
    references:/references\s*=\s*"([^"]*)"/i.exec(command)?.[1].split(';'),
  });

  const original = raw.split(/\r?\n/);
  const seen = new Set<string>();
  const replies = new Set<string>();
  for (const attempt of scenarios(lines)) {
    let active = true, value = '';
    const answers:StoryAnswers = {};
    const selected = original.filter((_, n) => {
      const rule = commands.get(n+1);
      if (!rule) return active;
      if (!rule.decision) {
        active = !rule.references || rule.references.includes('*') || rule.references.includes(value);
        return false;
      }
      if (!active) return false;
      const option = attempt[rule.index] ?? 0;
      const reply = lines[rule.index].decision?.[option];
      assert(reply, 'Missing reply at ' + section + ':' + rule.index);
      value = reply.value;
      answers[rule.index] = option;
      return true;
    });
    const key = JSON.stringify(answers);
    if (seen.has(key)) continue;
    seen.add(key);
    total.paths++;
    const isolated:Replay = storySource(selected.join('\n'),file,pictures,undefined,readCue);
    const fresh = parseNativeStory(isolated.text, isolated.frames, isolated.cues);
    const path = storyChoicePath(lines,answers);
    assert.equal(path.lines.length,fresh.length,section + ' ' + key);
    let actual:StoryFrame = {}, expected:StoryFrame = {};
    for (const [i,line] of path.lines.entries()) {
      const reference = fresh[i];
      const where = section + ':' + path.indices[i] + ' ' + key;
      assert.equal(line.text,reference.text,where);
      if (line.decision || reference.decision) {
        assert.deepEqual(line.decision,reference.decision,where);
        replies.add(path.indices[i] + '/' + answers[path.indices[i]]);
      }
      if (line.frame) actual = line.frame;
      if (reference.frame) expected = JSON.parse(JSON.stringify(reference.frame));
      assert.deepEqual(actual,expected,where);
      const time = dialogueTiming(line)?.showAt;
      assert.equal(time,dialogueTiming(reference)?.showAt,where);
      if (line.cues || reference.cues) {
        const cues:StoryCue[] = JSON.parse(JSON.stringify(reference.cues ?? []));
        let projected = line.cues ?? [];
        // Without any predicates a zero-time empty cast can collapse into
        // the static frame. Delayed clears and intervening casts must match.
        if (!cues.some(c => c.kind === 'scene' && c.plane === 'cast')) {
          projected = projected.filter(c => {
            if (c.kind !== 'scene' || c.plane !== 'cast' || c.duration || cueTime(line,c)) return true;
            const cast = c.frame ?? actual;
            if (cast.l || cast.r || cast.m) return true;
            total.instantClears++;
            return false;
          });
        }
        assert.deepEqual(projected,cues,where);
      }
      if (line.endCues || reference.endCues) {
        assert.deepEqual(line.endCues ?? [],JSON.parse(JSON.stringify(reference.endCues ?? [])),where);
      }
      if (time) total.timed++;
      total.rows++;
    }
  }
  for (const [index,line] of lines.entries()) {
    for (const [option] of line.decision?.entries() ?? []) {
      assert(replies.has(index + '/' + option), 'Unreached reply ' + section + ':' + index + '/' + option);
      total.replies++;
    }
  }
}

for (const name of readdirSync(root).sort()) {
  if (!name.endsWith('.json')) continue;
  const stats:StoryStats = read(join(root,name));
  if (!Array.isArray(stats.sections)) continue;
  assert.equal(stats.revision,revision);
  assert.equal(stats.artRevision,art.revision);
  const chapter = name.slice(0,-5);
  for (const part of stats.sections) {
    const id = chapter + '/' + part.index;
    const pinned:StoryLine[] = read(join(root,id + '.json'));
    if (pinned.some(row => row.decision)) compare(id,part.path,applyStoryEffects(chapter,part.index,pinned));
  }
}
assert(total.paths && total.rows, 'No English reply paths found');
console.log(JSON.stringify({ revision, ...total }));
