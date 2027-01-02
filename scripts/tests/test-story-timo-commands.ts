import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import pin from '../../config/story-catalogue-supplement.json';
import { sceneImage, type StoryLine } from '../../lib/story/nativeStory';
import { actorPosition, portraitFrames } from '../../lib/story/storyActorFrames';
import { inferStoryAnswers, storyChoicePath, type StoryAnswers } from '../../lib/story/storyChoices';
import { dialogueTiming } from '../../lib/story/storyCueTiming';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { shakeFrames, shakeSpan } from '../../lib/story/storyMotionFrames';
import { storyEnding, storyPictures, type Motion } from '../../lib/story/storyPicture';
import { catalogueReader } from '../../lib/story/storyRelease';

const camera:Motion = { kind:'shake', x:0, y:8, vibrato:17, randomness:0, duration:3, start:0 };

test('a vertical camera shake without scatter moves only along its authored axis', () => {
  for (const cue of [camera, { ...camera, duration:-1, fadeout:false }, { ...camera, duration:1.5, y:25, vibrato:1 }]) {
    const frames = shakeFrames(cue);
    assert.equal(frames[0].translate, '0 0');
    assert.equal(frames.at(-1)?.translate, '0 0');
    const samples = frames.slice(1,-1).map(f => String(f.translate).split(' ').map(parseFloat));
    assert.ok(samples.some(([,y]) => y !== 0));
    assert.ok(samples.every(([x,y]) => x === 0 && Math.abs(y) <= 12));
    if (cue.fadeout === false) {
      assert.equal(shakeSpan(cue), 1);
      assert.deepEqual(new Set(samples.map(([,y]) => y)), new Set([-4,4]));
    }
  }
  const still = shakeFrames({ ...camera, y:0 });
  assert.ok(still.every(f => f.translate === '0 0' || f.translate === '0px 0px'));
  const horizontal = shakeFrames({ ...camera, x:40, y:0, vibrato:1, duration:1, fadeout:false });
  assert.equal(horizontal[1].translate, '12px 0px');
});

test('a single portrait shake deflects and settles before a later exit without changing the text clock', () => {
  const line:StoryLine = { kind:'narration', text:'Next', frame:{ l:'actor.png' }, cues:[
    { kind:'actor', slot:'l', action:'shake', times:1, power:10, duration:.2, block:true },
    { kind:'actor', slot:'l', action:'move', x:-200, y:0, opacity:0, at:.8, duration:1 },
  ] };
  const [turn,still] = storyPictures([line, { kind:'narration', text:'Later' }]);
  const { frames, duration } = portraitFrames(turn.tracks.l!)!;
  assert.equal(duration, 2);
  assert.equal(dialogueTiming(line)?.showAt, 1);
  const sample = (at:number) => frames.find(f => f.offset! * duration === at);
  assert.notEqual(sample(.1)?.translate, undefined);
  assert.notEqual(sample(.1)?.translate, sample(0)?.translate);
  assert.equal(sample(.2)?.translate, sample(0)?.translate);
  assert.equal(sample(1)?.translate, sample(0)?.translate);
  assert.equal(sample(2)?.opacity, 0);
  assert.equal(still.tracks.l?.actions.length, 0);
});

const root = process.env.STORY_READER_FIXTURE_DIR;

function episode(chapter:string, part:number) {
  const raw = JSON.parse(readFileSync(join(root!,chapter,part + '.json'), 'utf8'));
  return applyStoryEffects(chapter,part,raw);
}

test('WB-3 keeps the right-slot grad marker and applies the authored slide and fade together', { skip:!root }, () => {
  const lines = episode('act23side', 7);
  const route = storyChoicePath(lines, inferStoryAnswers(lines, 86));
  const index = route.indices.indexOf(86);
  assert.ok(index >= 0);
  const row = route.lines[index];
  assert.equal(row.text, '(Anguished groaning)');
  assert.equal(dialogueTiming(row)?.showAt, 5);
  const picture = storyPictures(route.lines)[index];
  const right = picture.passingCast.find(track => track.slot === 'r')!;
  assert.equal(right.frame.r, 'avg_npc_794_1$1.png');
  const [move, fade] = right.actions.filter(cue => cue.start === 1);
  assert.deepEqual([move.xFrom,move.yFrom,move.x,move.y,move.duration], [100,0,350,-60,.5]);
  assert.deepEqual([fade.opacityFrom,fade.opacity,fade.duration,fade.gradient], [1,0,.5,true]);
  const { frames, duration } = portraitFrames(right)!;
  const at = (time:number) => frames.find(frame => frame.offset! * duration === time)!;
  assert.deepEqual([at(1).translate,at(1).opacity], [actorPosition('r',100,0),1]);
  assert.deepEqual([at(1.5).translate,at(1.5).opacity], [actorPosition('r',350,-60),0]);
  assert.ok(frames.filter(frame => frame.offset! * duration >= 1.5).every(frame => frame.opacity === 0));
  const middle = picture.tableaux[0].tracks.m!;
  const later = middle.actions.find(cue => cue.opacity === 0)!;
  assert.deepEqual([later.start,later.duration], [2,.5]);
  assert.equal(right.end, 3.5);
  assert.equal(picture.tracks.r, undefined);
  assert.equal(picture.tracks.m?.start, 3.5);
});

test('OS-ST-4 clears the prior cast at the slotless direction command and preserves the narration delay', { skip:!root }, () => {
  const lines = episode('act46side', 24);
  const route = storyChoicePath(lines, inferStoryAnswers(lines, 260));
  const index = route.indices.indexOf(260);
  assert.ok(index > 0);
  const row = route.lines[index];
  assert.match(row.text, /^Enya takes the terminal/);
  assert.equal(dialogueTiming(row)?.showAt, 3.5);
  assert.ok(row.cues?.some(cue => cue.kind === 'sound' && cue.key === 'd_avg_keyboard' && !cue.at));
  assert.ok(!row.cues?.some(cue => cue.kind === 'actor'));
  const pictures = storyPictures(route.lines);
  assert.match(pictures[index-1].frame.m!, /1046_sbell2/);
  for (const picture of [pictures[index], pictures[index+1]]) {
    assert.deepEqual(Object.keys(picture.tracks), []);
    assert.equal(picture.passingCast.length, 0);
    assert.equal(picture.tableaux.length, 0);
    assert.ok(!picture.frame.l && !picture.frame.m && !picture.frame.r);
  }
});

test('all five previously stationary shakes survive the episode patch, reply path and motion sampler', { skip:!root }, () => {
  function turn(chapter:string, index:number) {
    const lines = episode(chapter,0);
    const route = storyChoicePath(lines, inferStoryAnswers(lines, index));
    const position = route.indices.indexOf(index);
    assert.ok(position >= 0);
    return storyPictures(route.lines)[position];
  }
  const shiver = turn('story_rockr_set_1', 81).tracks.r!;
  const exit = turn('main_15', 33).passingCast.find(track => track.slot === 'l')!;
  for (const track of [shiver,exit]) {
    assert.equal(track.actions[0].times, 1);
    const { frames, duration } = portraitFrames(track)!;
    const start = frames.filter(f => f.offset! * duration <= .2);
    assert.equal(new Set(start.map(f => f.translate)).size, 2);
    assert.equal(start[0].translate, start.at(-1)?.translate);
  }
  const vertical = [turn('story_cast3_set_1', 217), turn('story_rockr_set_1', 223)]
    .flatMap(p => p.shakes.filter(c => c.randomness === 0 && c.x === 0 && c.y));
  assert.deepEqual(vertical.map(c => [c.start,c.duration,c.y]), [[0,3,8],[2,-1,8],[0,1.5,25]]);
  for (const cue of vertical) {
    const points = shakeFrames(cue).map(f => String(f.translate).split(' ').map(parseFloat));
    assert.ok(points.every(([x]) => x === 0) && points.some(([,y]) => y !== 0));
  }
});

test('earlier answers never retarget the three vacant-slot commands preceded by a decision', { skip:!root }, () => {
  const key = Symbol('authored actor');
  for (const [id,part,index,position,slot,combinations] of [
    ['main_17',2,190,11,'m',16], ['main_17',5,72,8,'m',4], ['act37side',3,202,1,'r',32],
  ] as const) {
    const source = episode(id,part).slice(0,index+1);
    const cue = source[index].cues![position];
    assert.ok(cue.kind === 'actor' && cue.slot === slot);
    Object.assign(cue,{ [key]:true });
    let answers:StoryAnswers[] = [{}];
    for (const [i,line] of source.entries()) if (line.decision) {
      answers = answers.flatMap(selection => line.decision!.map((_,n) => ({ ...selection,[i]:n })));
    }
    assert.equal(answers.length,combinations);
    for (const selection of answers) {
      const { lines, indices } = storyChoicePath(source,selection);
      assert.equal(indices.at(-1),index);
      assert.ok(lines.at(-1)?.cues?.includes(cue));
      const picture = storyPictures(lines).at(-1)!;
      const tracks = [...Object.values(picture.tracks), ...picture.passingCast,
        ...picture.tableaux.flatMap(t => Object.values(t.tracks))];
      assert.ok(!tracks.some(track => track.actions.some(a => Reflect.get(a,key))));
    }
  }
});

test('all eleven controller-free signals honor their scripted layers, clears and seek boundaries', { skip:!root }, () => {
  const pictures = (chapter:string, part:number, index:number) => {
    const source = episode(chapter,part);
    const route = storyChoicePath(source,inferStoryAnswers(source,index));
    return storyPictures(route.lines).slice(route.indices.indexOf(index));
  };
  for (const [index,start,until] of [[32,7.3,9.3],[193,3,5],[405,3,undefined]] as const) {
    const [hit,next] = pictures('act21mini',4,index);
    const item = hit.passing.find(a => a.cue.motif === 'distorsion')!;
    assert.equal(item.cue.start,start);
    assert.equal(item.until,until);
    assert.ok(!next?.ambient.some(a => a.cue.motif === 'distorsion'));
  }
  for (const [chapter,part,index,start,span] of [
    ['act44side',5,63,2,18], ['act44side',12,116,4.5,78], ['act44side',13,158,1,7],
    ['act47side',0,49,0,13], ['act47side',16,120,.7,5], ['act47side',17,257,1.5,6],
  ] as const) {
    const rows = pictures(chapter,part,index);
    const field = rows[0].ambient.find(a => a.cue.motif === 'picturetube')!;
    assert.equal(field.cue.start,start);
    assert.ok(rows[span-1].ambient.includes(field));
    assert.ok(!rows[span]?.ambient.includes(field));
  }
  for (const [part,index,start] of [[13,244,1],[15,42,3]]) {
    const [turn,next] = pictures('main_16',part,index);
    const panel = turn.panels.find(p => p.motif === 'screendistortion')!;
    assert.equal(panel.start,start);
    assert.equal(panel.bg,'images/66_i09.png');
    assert.ok(next.panels.includes(panel));
  }
});

test('only the two archived Luo pictures and seventeen identified faces use the alternative sources', () => {
  const art = pin.artRevision;
  for (const name of ['31_luo_i1.png','31_luo_i2.png']) {
    assert.equal(sceneImage(art,'images/' + name),
      'https://raw.githubusercontent.com/fexli/ArknightsResource/6def0f62d59cbdf42f07046cb0064d07c53be578/avgs/' + name);
    assert.equal(sceneImage(art,'images/' + name,true), undefined);
    assert.equal(sceneImage('1'.repeat(40),'images/' + name), undefined);
  }
  assert.equal(sceneImage(art,'images/../31_luo_i1.png'), undefined);
  assert.doesNotMatch(sceneImage(art,'images/31_luo_i3.png')!, /fexli/);
  for (const [id, count, file] of [[598,10,'Ah_Gen.png?9e5b42'],[604,7,'Biu.png?db3987']] as const) {
    for (let i = 1; i <= count; i++) {
      const face = 'avg_npc_' + id + '_1#' + i + '$1.png';
      assert.equal(sceneImage(art,face,true), 'https://arknights.wiki.gg/images/' + file);
      assert.equal(sceneImage(art,face), undefined);
      assert.ok(sceneImage('2'.repeat(40),face,true)?.endsWith('/characters/' + encodeURIComponent(face)));
    }
    for (const suffix of ['#0$1.png','#' + (count+1) + '$1.png','#1$2.png']) {
      assert.doesNotMatch(sceneImage(art,'avg_npc_' + id + '_1' + suffix,true)!, /wiki\.gg/);
    }
  }
});

const companion = (key:string) => JSON.parse(readFileSync(
  join('public','story-reader-supplement',pin.revision,key + '.json'), 'utf8',
)) as StoryLine[];

test('restored Luo actors retain their original slot, movement and settling pose when seeking', { skip:!catalogueReader }, () => {
  const pictures = (part:number) => storyPictures(companion('act13mini/' + part));
  const bridge = pictures(0);
  const gen = bridge[177].tracks.l!;
  assert.equal(gen.frame.l,'avg_npc_598_1#2$1.png');
  assert.deepEqual(gen.actions.map(c => [c.start,c.xFrom,c.x]), [[1.02,0,-200],[1.53,-200,0]]);
  assert.equal(bridge[178].tracks.l?.actions.length,0);
  const biu = pictures(5)[17].tracks.m!;
  assert.equal(biu.frame.m,'avg_npc_604_1#2$1.png');
  // The entrance and the two adjustments straddle two blocking 2 s fades.
  assert.deepEqual(biu.actions.map(c => [c.start,c.y]), [[2,540],[5,480],[6,0]]);
  assert.ok(new Set(portraitFrames(biu)?.frames.map(f => f.translate)).size >= 3);
  for (const index of [238,244,247]) assert.equal(bridge[index].frame.bg,'images/31_luo_i1.png');
  const second = pictures(4)[6];
  assert.equal(second.frame.bg,'images/31_luo_i2.png');
  assert.equal(second.pan?.duration,30);
  const masked = pictures(1);
  assert.deepEqual(masked[34].frame.mask?.m,[.2,.7]);
  assert.deepEqual(masked[35].frame.mask?.m,[.2,.7]);
  assert.equal(masked[33].frame.mask,undefined);
});

test('conversation waits attach once to a speech or prompt and popup endings retain their final wait', { skip:!catalogueReader }, () => {
  const prompt = companion('act21side/28');
  for (let i = 0; i < 3; i++) {
    const route = storyChoicePath(prompt,{10:i});
    const at = route.indices.indexOf(10);
    assert.equal(route.lines[at].decision?.length,3);
    assert.equal(dialogueTiming(route.lines[at])?.showAt,2);
    assert.equal(dialogueTiming(route.lines[at + 1])?.showAt,1);
  }
  assert.equal(dialogueTiming(companion('rogue_1_month_team_1/0')[2])?.showAt,.5);
  for (const key of ['act17d7/2','act17d7/3']) {
    const rows = companion(key);
    assert.ok(rows.every(row => row.text.length > 1 && !/\\|<@|<\/>/.test(row.text)));
    assert.ok(rows.slice(1).every(row => dialogueTiming(row)?.showAt === 2));
    assert.deepEqual(storyEnding(rows.at(-1)!,rows)?.cues,[{ kind:'textEnd', at:2 }]);
  }
});

test('each reachable supplemental row restores its occupied portrait slots and targetable actions', { skip:!catalogueReader }, () => {
  const groups = [
    ...pin.routes.modules.map(suffix => ['uniequip_' + suffix, [0]] as const),
    ...Object.entries(pin.routes.standalone), ...Object.entries(pin.routes.extensions),
  ];
  const totals = { sections:0, choices:0, options:0, routes:0, visible:0, endings:0, occupied:0, timed:0 };
  const vacant:string[] = [];
  // Tracks retain a copy of the cue, including this test-only identity.
  // Equal timestamps alone cannot distinguish simultaneous movements.
  const id = Symbol('actor');
  for (const [chapter, indices] of groups) for (const part of indices) {
    const key = chapter + '/' + part;
    const source = companion(key);
    totals.sections++;
    const seen = new Set<number>();
    for (const [index, row] of source.entries()) {
      if (row.decision) { totals.choices++; totals.options += row.decision.length; }
      if (row.branch || seen.has(index)) continue;
      const route = storyChoicePath(source,inferStoryAnswers(source,index));
      assert.ok(route.indices.includes(index), key + '#' + index);
      totals.routes++;
      const ending = storyEnding(route.lines.at(-1)!,route.lines);
      const lines = ending ? [...route.lines,ending] : route.lines;
      for (const line of lines) for (const cue of line.cues ?? []) {
        if (cue.kind === 'actor') Object.assign(cue,{ [id]:Symbol() });
      }
      for (const [i,picture] of storyPictures(lines).entries()) {
        const at = route.indices[i] ?? -1;
        if (seen.has(at)) continue;
        seen.add(at);
        const address = key + '#' + at;
        const tracks = [...Object.values(picture.tracks), ...picture.passingCast,
          ...picture.tableaux.flatMap(t => Object.values(t.tracks))];
        const actions = tracks.flatMap(t => t.actions);
        for (const cue of lines[i].cues ?? []) {
          if (cue.kind === 'actor' && !cue.groupJump && !actions.some(a => Reflect.get(a,id) === Reflect.get(cue,id))) {
            vacant.push([address,cue.slot,cue.action].join('/'));
          }
        }
        if ((dialogueTiming(lines[i])?.showAt ?? 0) > 0) totals.timed++;
        if (at === -1) { totals.endings++; continue; }
        totals.visible++;
        for (const slot of ['l','m','r'] as const) {
          const file = picture.frame[slot];
          const portrait = file?.endsWith('/char_empty.png') ? undefined : file;
          assert.equal(picture.tracks[slot]?.frame[slot],portrait,address + '/' + slot);
          if (portrait) {
            totals.occupied++;
            assert.ok(sceneImage(pin.artRevision,portrait,true),address);
          }
        }
        if (picture.frame.bg) assert.ok(sceneImage(pin.artRevision,picture.frame.bg),address);
      }
    }
  }
  assert.deepEqual(totals, { sections:946, choices:226, options:380, routes:1005,
    visible:22379, endings:71, occupied:4862, timed:3338 });
  assert.deepEqual(vacant.sort(), ['act17d7/0#39/r/jump','act17d7/1#39/r/jump']);
});
