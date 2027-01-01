import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { inferStoryAnswers, storyChoicePath, visibleStoryIndices } from '../../lib/story/storyChoices';
import { dialogueTiming } from '../../lib/story/storyCueTiming';

const decision = (options: string, values: string) => `[Decision(options="${options}", values="${values}")]`;
const predicate = (values: string) => `[Predicate(references="${values}")]`;

test('prompts retain ordered, repeated labels and values, with original indices for links', () => {
  const source = [
    'Here', decision('Yes;Yes;Wait', '1;2;2'), predicate('1'), 'First', predicate('2'), 'Second',
    predicate('1;2'), 'Both', decision('Go', '3'), predicate('3'), 'End',
  ];
  const lines = parseNativeStory(source.join('\n'));
  assert.equal(lines.length, source.length);
  assert.equal(lines[1].text, '1. Yes\n2. Yes\n3. Wait');
  assert.deepEqual(lines[1].decision, [
    { label:'Yes', value:'1' }, { label:'Yes', value:'2' }, { label:'Wait', value:'2' },
  ]);
  assert.deepEqual(lines[6].branch, { decision:1, values:['1','2'] });
  assert.deepEqual(visibleStoryIndices(lines, {}), [0,1,7,8,10]);
  assert.deepEqual(visibleStoryIndices(lines, { 1:0 }), [0,1,3,7,8,10]);
  assert.deepEqual(visibleStoryIndices(lines, { 1:1 }), [0,1,5,7,8,10]);
  assert.deepEqual(visibleStoryIndices(lines, { 1:2 }), [0,1,5,7,8,10]);
  assert.deepEqual(visibleStoryIndices(lines, { 1:99 }), [0,1,7,8,10]);
  assert.deepEqual(inferStoryAnswers(lines, 5, { 1:2 }), { 1:2 });
  assert.deepEqual(inferStoryAnswers(lines, 4, { 1:0, 8:0 }), { 1:1, 8:0 });
  assert.deepEqual(inferStoryAnswers(lines, 10), {});
});

test('nested prompts change the script value only along their own path', () => {
  const lines = parseNativeStory([
    decision('A;B', '1;2'), predicate('1'), decision('C;D', '3;4'),
    predicate('3'), 'AC', predicate('4'), 'AD', predicate('2'), 'B',
    predicate('2;3;4'), 'Common', decision('E;F', '1;2'), predicate('2'), 'F',
  ].join('\n'));
  assert.deepEqual(visibleStoryIndices(lines, {}), [0,10,11]);
  assert.deepEqual(visibleStoryIndices(lines, { 0:0 }), [0,2,10,11]);
  assert.deepEqual(visibleStoryIndices(lines, { 0:0, 2:1 }), [0,2,6,10,11]);
  assert.deepEqual(visibleStoryIndices(lines, { 0:1, 2:1 }), [0,8,10,11]);
  assert.deepEqual(inferStoryAnswers(lines, 6), { 0:0, 2:1 });
  assert.deepEqual(inferStoryAnswers(lines, 8, { 0:0, 2:0 }), { 0:1, 2:0 });
  assert.deepEqual(inferStoryAnswers(lines, 13), { 11:1 });
  assert.deepEqual(inferStoryAnswers(lines, 13, { 0:1, 2:0, 11:0 }), { 0:1, 2:0, 11:1 });
});

test('bare and wildcard predicate resets join on the next existing row', () => {
  for (const reset of ['[Predicate]', predicate('*')]) {
    const lines = parseNativeStory([
      decision('A;B', '1;2'), 'Shared introduction', predicate('1'), 'A', predicate('2'), 'B',
      reset, '[Scene]', '[name="Someone"]After both',
    ].join('\n'));
    assert.equal(lines[6].join, 0);
    assert.equal(lines[6].speaker, 'Someone');
    assert.deepEqual(visibleStoryIndices(lines, {}), [0,1,6]);
    assert.deepEqual(visibleStoryIndices(lines, { 0:1 }), [0,1,5,6]);
    assert.deepEqual(inferStoryAnswers(lines, 6), {});
  }
});

test('marked cues and frames follow the chosen path and ending without mutating source rows', () => {
  // The importer flushes at each numbered row. Row 1 actions precede the
  // first predicate and are shared. Row 3 actions still belong to A.
  const lines = parseNativeStory([
    decision('A;B', '1;2'), predicate('1'), 'A', predicate('2'), 'B', predicate('1;2'),
  ].join('\n'), {
    1:{ m:'shared.png' }, 2:{ m:'one.png' }, 3:{ m:'one-ending.png' }, 4:{ m:'two.png' },
  }, {
    1:[{ kind:'sound', key:'shared' }], 2:[{ kind:'sound', key:'left' }],
    3:[{ kind:'sound', key:'left-ending' }], 4:[{ kind:'sound', key:'right' }, { kind:'shake' }],
    5:[{ kind:'fade' }], 6:[{ kind:'stopSound' }],
  });
  const before = JSON.stringify(lines);
  const first = storyChoicePath(lines, { 0:0 });
  assert.equal(first.lines[1].frame?.m, 'one.png');
  assert.deepEqual(first.lines[1].cues, [{ kind:'sound', key:'shared' }, { kind:'sound', key:'left' }]);
  assert.deepEqual(first.lines[1].endCues, [{ kind:'sound', key:'left-ending' }, { kind:'stopSound' }]);
  const path = storyChoicePath(lines, { 0:1 });
  assert.deepEqual(path.indices, [0,4]);
  assert.equal(path.lines[1].frame?.m, 'two.png');
  assert.deepEqual(path.lines[1].cues, [{ kind:'sound', key:'shared' }, { kind:'sound', key:'right' }, { kind:'shake' }]);
  assert.deepEqual(path.lines[1].endCues, [{ kind:'fade' }, { kind:'stopSound' }]);
  assert.equal(JSON.stringify(lines), before);
  const terminal = parseNativeStory(decision('Wait', '1') + '\n' + predicate('1'), {}, { 2:[{ kind:'fade' }] });
  assert.deepEqual(storyChoicePath(terminal, { 0:0 }).lines[0].endCues, [{ kind:'fade' }]);
});

test('a visible decision respects explicit waits and finite holds, including a wait before the next predicate', () => {
  const lines = parseNativeStory([
    decision('A;B', '1;2'), predicate('1'), '[Delay(time=1.5)]', predicate('2'),
    '[Delay(time=2)]', predicate('1;2'), '[Delay(time=.2)]', decision('Go','1'),
  ].join('\n'), { 3:{ m:'one.png' }, 5:{ m:'two.png' } }, {
    3:[{ kind:'fade', duration:1, block:true }], 5:[{ kind:'fade', duration:2, block:false }],
    7:[{ kind:'sound', delay:.5 }, { kind:'dialog', duration:.1, textAt:.2 }],
  });
  const before = JSON.stringify(lines);
  assert.equal(dialogueTiming(lines[2]), undefined);
  for (const [answer, wait, total, actor] of [[0, 1.5, 2.7, 'one.png'], [1, 2, 2.2, 'two.png']] as const) {
    const path = storyChoicePath(lines, { 0:answer });
    assert.deepEqual(path.indices, [0,4]);
    const next = path.lines[1];
    assert.equal(next.frame?.m, actor);
    assert.equal(next.cues?.filter(c => c.kind === 'fade').length, 1);
    assert.equal(next.cues?.[1].at, wait);
    assert.equal(dialogueTiming(next)?.showAt, total);
  }
  assert.equal(JSON.stringify(lines), before);
  const terminal = parseNativeStory([decision('A;B', '1;2'), predicate('1'), '[Delay(time=1.5)]', predicate('1;2')].join('\n'));
  assert.deepEqual(storyChoicePath(terminal, { 0:0 }).lines[0].endCues, [{ kind:'textEnd', at:1.5 }]);
  assert.equal(storyChoicePath(terminal, { 0:1 }).lines[0].endCues, undefined);
});

test('respect authored predicate IDs, extra values and literal semicolons in English answers', () => {
  const lines = parseNativeStory([
    decision('A;B;Try again; please.', '1;2;3'), predicate('1'), 'A', predicate('1'), 'Again',
    predicate('1;2;3'), decision('One', '1;2;3'), predicate('1'), 'Last',
  ].join('\n'));
  assert.equal(lines[0].decision?.length, 3);
  assert.equal(lines[0].decision?.[2].label, 'Try again; please.');
  assert.deepEqual(lines[6].decision, [{ label:'One', value:'1' }]);
  assert.deepEqual(visibleStoryIndices(lines, { 0:0 }), [0,2,4,6,8]);
  assert.deepEqual(visibleStoryIndices(lines, { 0:1 }), [0,6,8]);
});

test('legacy rows without structured metadata remain readable', () => {
  const lines = parseNativeStory('Before\nAfter');
  assert.deepEqual(storyChoicePath(lines, {}), { lines, indices:[0,1] });
  assert.deepEqual(inferStoryAnswers(lines, 99, { 4:0 }), { 4:0 });
});

test('a neutral or single-slot change after a fork preserves the selected portraits and never mutates the script', () => {
  const lines = parseNativeStory([
    decision('A;B','1;2'), predicate('1'), 'A', predicate('2'), 'B',
    predicate('1;2'), 'Together', 'Change the left portrait', 'A new cast',
  ].join('\n'), {
    2:{ l:'p.png', r:'q.png', focus:'r' }, 4:{ l:'x.png', r:'y.png', focus:'l' },
    6:{ l:'x.png', r:'y.png', inheritPortraits:['l','r'] },
    7:{ l:'z.png', r:'y.png', focus:'l', inheritPortraits:['r'] }, 8:{ m:'m.png' },
  });
  const original = JSON.stringify(lines);
  for (const [choice, left, right] of [[0,'p.png','q.png'], [1,'x.png','y.png']] as const) {
    const active = storyChoicePath(lines, { 0:choice }).lines;
    assert.deepEqual(active[2].frame, { l:left, r:right });
    assert.deepEqual(active[3].frame, { l:'z.png', r:right, focus:'l' });
    assert.deepEqual(active[4].frame, { m:'m.png' });
  }
  assert.equal(JSON.stringify(lines), original);
});
