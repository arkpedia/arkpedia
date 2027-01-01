import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { parseNativeStory, type StoryLine, type StoryPeople, type StoryStats } from '../../lib/story/nativeStory';
import { measureEpisode } from '../../lib/story/nativeStoryStats';
import { storyDialogue } from '../../lib/story/storyDialogue';
import { savedLineNumber, storyRowPosition } from '../../lib/story/storyRowAddress';
import { cueTime, dialogueTiming } from '../../lib/story/storyCueTiming';
import { storyChoicePath, type StoryAnswers } from '../../lib/story/storyChoices';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { appearanceSource, storyChapterSnapshot, storyLinesSnapshot, storyPeopleSnapshot } from '../../lib/story/storySnapshot';
import { dialogueChapter, dialoguePeople } from '../../lib/story/storyDialogueCounts';
import { exchanges } from '../../lib/story/storyConnections';
import { withRelaunchAnchor } from './story-sandbox-people';

test('complete quoted names and per-line delays retain the next turn and its original address', () => {
  const rows = parseNativeStory([
    '[name="A"]One', "[name='O\\'Brien']Two", '[Delay(time=1.5)]', '[name="B",delay=0.1]Three',
    '[name="C"]Four', '[name="D"]Five',
  ].join('\n'), { 3:{ focus:'r' }, 4:{ focus:'l' } }, { 3:[{ kind:'shake', at:1.5, duration:0.3 }] });
  assert.deepEqual(rows.map(row => row.speaker), ['A', "O'Brien", 'B', 'C', 'D']);
  assert.deepEqual(rows.map((row,i) => row.rowId ?? i), [0,3,4,1,2]);
  assert.equal(rows[2].textAt, 1.6);
  assert.equal(dialogueTiming(rows[2])?.showAt, 1.6);
  assert.equal(rows[2].frame?.focus, 'r');
  assert.equal(rows[3].cues, undefined);
  assert.equal(rows[3].frame?.focus, 'l');
  const [compressed] = parseNativeStory('[name="A",delay=0.1]After the wait', undefined,
    { 0:[{ kind:'shake', at:5.5, duration:0.3 }] });
  assert.equal(compressed.textAt, 5.6);
  const { cast, pairs } = measureEpisode(rows, name => ({ name, id:name }));
  for (const member of cast) assert.equal(rows[storyRowPosition(rows, member.firstLine)].speaker, member.name);
  assert.equal(pairs.find(pair => pair.a === 'C' && pair.b === 'D')?.firstLine, 1);
  assert.equal(storyDialogue('[name="A, \\"B\\""]Line')?.speaker, 'A, "B"');
  for (const invalid of ["[name='A\"]Mixed", '[name="B",delay=0.1,unused=1]Extra', '[name="C",delay=1..1]Invalid',
    '[name="D",delay=-1]Negative', '[name="E",delay=]Missing']) assert.equal(storyDialogue(invalid), undefined);
});

const root = process.env.STORY_READER_FIXTURE_DIR;
const fresh = 'public/story-reader';
const read = (dir:string, file:string) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'));

test('the immutable reader gains 22 rows and keeps every prior transcript address and choice', { skip:!root }, t => {
  const hash = (lines:StoryLine[]) => createHash('sha256').update(JSON.stringify(lines.map(line =>
    [line.kind, line.speaker, line.text, line.decision, line.branch, line.join]))).digest('hex');
  let sections = 0, legacy = 0, total = 0;
  const changed:Record<string,number> = {};
  const timing = { prompts:0, explicit:0, holdsOnly:0, markers:0, hideLog:0, log:0 };
  const flags = (line:StoryLine) => line.stageText?.flatMap(c => c.kind === 'sticker' && c.hideLog !== undefined ? [c.hideLog] : []) ?? [];
  const compiled = existsSync(join(fresh, 'people.json'));
  for (const file of readdirSync(root!).sort()) {
    if (!file.endsWith('.json')) continue;
    const id = file.slice(0, -5);
    const stats:StoryStats = read(root!, id);
    if (!Array.isArray(stats.sections)) continue;
    for (const { index } of stats.sections) {
      const key = id + '/' + index;
      const old:StoryLine[] = read(root!, key);
      const rows = applyStoryEffects(id, index, old);
      const byId:StoryLine[] = [];
      for (const [i, line] of rows.entries()) {
        if (line.decision) {
          timing.prompts++;
          const clock = dialogueTiming(line);
          if (line.textAt) {
            timing.explicit++;
            assert(clock && clock.showAt >= line.textAt, key + ':' + i);
          } else if (clock?.showAt) timing.holdsOnly++;
        }
        if (line.branch && line.textAt) timing.markers++;
        for (const hide of flags(line)) timing[hide ? 'hideLog' : 'log']++;
        const address = line.rowId ?? i;
        assert.equal(savedLineNumber(id, index, address), i + 1, key);
        assert.equal(byId[address], undefined, key);
        byId[address] = line;
      }
      assert.equal(byId.length, rows.length, key);
      assert.equal(hash(byId.slice(0, old.length)), hash(old), key);
      if (compiled) {
        const current:StoryLine[] = read(fresh, key);
        assert.equal(hash(current), hash(rows), key);
        assert.deepEqual(current.map(line => line.rowId), rows.map(line => line.rowId), key);
        assert.deepEqual(current.map(flags), rows.map(flags), key);
      }
      if (old.length !== rows.length) {
        changed[key] = rows.length - old.length;
        assert.equal(applyStoryEffects(id, index, rows), rows);
        const stale = [...old];
        stale[0] = { ...old[0], text:'unrelated revision' };
        assert.equal(applyStoryEffects(id, index, stale), stale);
        if (compiled) {
          const current:StoryLine[] = read(fresh, key);
          const cast = storyChapterSnapshot(stats, id).sections.find(part => part.index === index)!.cast;
          assert.deepEqual(current.map(line => line.person), storyLinesSnapshot(rows, id, cast).map(line => line.person));
          assert.equal(applyStoryEffects(id, index, current), current);
        }
      }
      legacy += old.length;
      total += rows.length;
      sections++;
    }
  }
  assert.deepEqual(changed, { 'act15mini/0':21, 'story_weedy_set_1/0':1 });
  assert.deepEqual({ sections, legacy, total }, { sections:1981, legacy:411478, total:411500 });
  assert.deepEqual(timing, { prompts:4120, explicit:257, holdsOnly:69, markers:5, hideLog:24, log:12 });
  t.diagnostic(JSON.stringify({ sections, legacy, total, compiled, changed, timing }));
});

test('the 1-1 clinic decision follows both blocking fades and opens with the new background', { skip:!root }, () => {
  // EN level_main_01-01_end lines 48–52. Neither blocker names a
  // duration. The image clears between them and the backdrop animates
  // alongside the prompt, so only the two 0.4 second holds delay it.
  const key = 'main_1/1';
  const check = (line:StoryLine) => {
    assert.deepEqual(line.decision, [{ label:'A clinic for the Infected?', value:'1' }]);
    assert.equal(line.textAt, undefined);
    assert.deepEqual(line.cues?.map(c => [c.kind, cueTime(line, c), 'duration' in c ? c.duration : undefined]), [
      ['fade', 0, .4], ['scene', .4, undefined], ['fade', .4, .4], ['scene', .8, 1],
    ]);
    assert.equal(dialogueTiming(line)?.showAt, .8);
  };
  check(applyStoryEffects('main_1', 1, read(root!, key))[26]);
  if (existsSync(join(fresh, 'people.json'))) check(read(fresh, key)[26]);
});

test('the picked branch supplies the next image, waits, neutral portrait and local sound metadata', { skip:!root }, () => {
  const routed = (id:string, part:number, answers:StoryAnswers, target:number) => {
    const key = id + '/' + part;
    const resolve = (rows:StoryLine[]) => {
      const path = storyChoicePath(rows, answers);
      return path.lines[path.indices.indexOf(target)];
    };
    const next = resolve(applyStoryEffects(id, part, read(root!, key)));
    if (existsSync(join(fresh, 'people.json'))) {
      const current = resolve(read(fresh, key));
      assert.deepEqual([next.frame,next.cues,next.textAt], [current.frame,current.cues,current.textAt], key + ':' + target);
    }
    return next;
  };
  for (const [answer, image] of ['images/61_i20.png','backgrounds/61_g8_catastrophicsquare.png','backgrounds/61_g6_pcsderivativemaze.png'].entries()) {
    const next = routed('act42side',24,{ 61:answer },66);
    assert.deepEqual(next.cues?.map(c => c.kind), ['filter','scene','scene','filter','scene']);
    assert.deepEqual(next.cues?.at(-1), { kind:'scene', plane:'cast', at:4 });
    assert.deepEqual(next.cues?.flatMap(c => c.kind === 'scene' && c.frame?.bg ? [c.frame.bg] : []), [image]);
    assert.equal(next.textAt,4);
    assert.equal(dialogueTiming(next)?.showAt,answer ? 8 : 4);
    const join = routed('act14side',2,{ 104:answer },116);
    assert.equal(dialogueTiming(join)?.showAt,answer ? 1 : undefined);
    assert.equal(join.cues?.find(c => c.kind === 'musicVolume')?.at,answer ? 1 : undefined);
    assert.deepEqual(join.cues?.map(c => c.kind), ['scene','musicVolume','scene']);
    assert.deepEqual(join.cues?.filter(c => c.kind === 'scene').map(c => c.at ?? 0),answer ? [1,1] : [0,0]);
    const neutral = routed('main_17',10,{ 310:answer },321);
    assert.equal(neutral.frame?.focus,undefined);
    assert(neutral.frame?.m?.endsWith('#' + [2,7,8][answer] + '$1.png'));
    const cleared = routed('act25side',8,{ 295:answer },306);
    assert(cleared.frame?.bg);
    assert.equal(cleared.frame.m, undefined);
  }
  assert.equal(dialogueTiming(routed('act14side',2,{ 104:2 },113)), undefined);
  for (const i of [24,32,41]) {
    const turn = routed('act14side',19,{ 22:0, 30:0, 39:0 },i);
    assert.deepEqual(turn.cues?.filter(c => c.kind === 'sound'), [{ kind:'sound', key:'d_avg_chess', volume:1, delay:.5 }]);
  }
});

test('an in-scene action stays on its restored turn and the closing sequence remains last', { skip:!root }, () => {
  const weedy = applyStoryEffects('story_weedy_set_1', 0, read(root!, 'story_weedy_set_1/0'));
  const closure = weedy[storyRowPosition(weedy, 231)];
  assert.equal(closure.speaker, 'Closure');
  assert.equal(closure.frame?.focus, 'r');
  assert.equal(closure.textAt, 5.6);
  assert.equal(closure.cues?.filter(c => c.kind === 'shake' && c.at === 5.5).length, 1);
  assert.equal(dialogueTiming(closure)?.showAt, 12.1);
  const blaze = weedy[storyRowPosition(weedy, 37)];
  assert.equal(blaze.speaker, 'Blaze');
  assert.equal(blaze.frame?.focus, 'l');
  assert.equal(blaze.cues, undefined);
  const vignette = applyStoryEffects('act15mini', 0, read(root!, 'act15mini/0'));
  assert.equal(vignette[403].endCues, undefined);
  assert.equal(vignette[412].textAt, 3.5);
  assert.equal(vignette[412].cues?.filter(c => c.kind === 'actor').length, 2);
  assert.equal(vignette[412].cues?.filter(c => c.kind === 'stopSound').length, 1);
  assert.equal(vignette[424].endCues?.filter(c => c.kind === 'stopSound').length, 0);
  assert.equal(vignette[424].endCues?.filter(c => c.kind === 'stopMusic').length, 1);
});

test('pinned episode, journey, label and exchange counts agree with the fresh compile exactly once', {
  skip:!root || !existsSync(join(fresh, 'people.json')),
}, () => {
  const raw:StoryPeople = read(root!, 'people');
  const corrected = dialoguePeople(raw);
  assert.notEqual(corrected, raw);
  assert.equal(dialoguePeople(corrected), corrected);
  const current:StoryPeople = read(fresh, 'people');
  assert.equal(dialoguePeople(current), current);
  const people = storyPeopleSnapshot(raw);
  assert.equal(appearanceSource(people), raw);
  assert.equal(appearanceSource(storyPeopleSnapshot(people)), raw);
  const cast = (group:Pick<StoryStats,'cast'>) => group.cast.map(({id,lines,firstLine}) =>
    [id,lines,firstLine]).sort();
  const pairs = (group:Pick<StoryStats,'pairs'>) => group.pairs.map(({a,b,count,firstLine}) =>
    [a,b,count,firstLine]).sort();
  const expected = withRelaunchAnchor(people, fresh);
  assert.deepEqual(cast(expected), cast(current));
  assert.deepEqual(pairs(expected), pairs(current));
  const anchor = Object.keys(expected.chapters).filter(id => expected.chapters[id].includes('sandbox_2'));
  for (const id of new Set(['char_248_mgllan','char_341_sntlla','char_4228_closur', ...anchor])) {
    assert.deepEqual(expected.journeys[id], current.journeys[id], id);
    assert.deepEqual(expected.cast.find(s => s.id === id)?.names, current.cast.find(s => s.id === id)?.names, id);
  }
  for (const id of ['act15mini','story_weedy_set_1']) {
    const pinned:StoryStats = read(root!, id);
    const now:StoryStats = read(fresh, id);
    const chapter = storyChapterSnapshot(pinned, id);
    assert.equal(dialogueChapter(now, id), now);
    assert.equal(dialogueChapter(chapter, id), chapter);
    const drift = structuredClone(pinned);
    drift.sections[0].pairs[0].count += 1;
    drift.sections[0].cast.find(c => c.id === (id === 'act15mini' ? 'char_248_mgllan' : 'char_4228_closur'))!.lines++;
    assert.equal(dialogueChapter(drift, id), drift);
    const summary = (data:StoryStats) => [data,...data.sections].map(group =>
      [group.minutes, cast(group), pairs(group)]);
    assert.deepEqual(summary(chapter), summary(now));
    if (id === 'story_weedy_set_1') {
      const [pair] = exchanges(chapter, 'char_400_weedy', 'char_4228_closur');
      assert.equal(pair.line, 36);
      assert.equal(pair.count, 16);
    }
  }
});
