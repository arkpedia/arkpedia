import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { inferStoryAnswers, storyChoicePath, visibleStoryIndices } from '../../lib/story/storyChoices';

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
  const lines = parseNativeStory([
    decision('A;B', '1;2'), predicate('1'), 'A', predicate('2'), 'B', predicate('1;2'),
  ].join('\n'), {
    1:{ m:'one.png' }, 3:{ m:'two.png' },
  }, {
    1:[{ kind:'sound', key:'left' }], 3:[{ kind:'sound', key:'right' }], 4:[{ kind:'shake' }],
    5:[{ kind:'fade' }], 6:[{ kind:'stopSound' }],
  });
  const before = JSON.stringify(lines);
  const path = storyChoicePath(lines, { 0:1 });
  assert.deepEqual(path.indices, [0,4]);
  assert.equal(path.lines[1].frame?.m, 'two.png');
  assert.deepEqual(path.lines[1].cues, [{ kind:'sound', key:'right' }, { kind:'shake' }]);
  assert.deepEqual(path.lines[1].endCues, [{ kind:'fade' }, { kind:'stopSound' }]);
  assert.equal(JSON.stringify(lines), before);
  const terminal = parseNativeStory(decision('Wait', '1') + '\n' + predicate('1'), {}, { 2:[{ kind:'fade' }] });
  assert.deepEqual(storyChoicePath(terminal, { 0:0 }).lines[0].endCues, [{ kind:'fade' }]);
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
