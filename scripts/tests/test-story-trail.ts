import test from 'node:test';
import assert from 'node:assert/strict';
import { returnPath } from '../../lib/story/storyTrail';

const chapter = '/story?view=list&chapter=main_5';
const read = '/story/read?chapter=main_5&part=0';
const person = '/story/people?person=char_010_chen';

test('contextual returns skip extra profiles or episodes without skipping their source', () => {
  const fromReader = returnPath(read, person);
  assert.deepEqual(fromReader, { to: 'reader', steps: 1 });
  const another = returnPath(person, '/story/people?person=char_308_swire', fromReader);
  assert.deepEqual(another, { to: 'reader', steps: 2 });
  assert.deepEqual(returnPath(person, read, another), { to: 'people', steps: 1 });
  assert.deepEqual(returnPath(read, read + '1', returnPath(chapter, read)), { to: 'chapter', steps: 2 });
  assert.deepEqual(returnPath(chapter, person), { to: 'chapter', steps: 1 });
  assert.deepEqual(returnPath(person, '/story?story=main_5'), { to: 'people', steps: 1 });
});

test('direct profile exploration goes to the previous profile, never an arbitrary URL', () => {
  const previous = { to: 'profile', steps: 1 } as const;
  assert.deepEqual(returnPath(person, '/story/people'), previous);
  assert.deepEqual(returnPath(person, '/story/people', previous), previous);
  assert.equal(returnPath('/', person), undefined);
  assert.equal(returnPath('/story/read?manga=example', person), undefined);
  assert.equal(returnPath(person, '/story'), undefined);
});
