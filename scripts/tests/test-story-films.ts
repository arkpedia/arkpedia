import assert from 'node:assert/strict';
import test from 'node:test';
import type { NativeStorySection, StoryLine } from '../../lib/story/nativeStory';
import { filmSuccessor, storyFilmCue, storyFilmOpening, storyFilms, storyFilmSource } from '../../lib/story/storyFilms';

function line(target:string):StoryLine {
  return { kind:'narration', text:'', cues:[
    { kind:'fade', duration:2, at:1 },
    { kind:'fade', duration:.7, at:1.5 },
    { kind:'panel', group:'trigger', id:'1', trigger:'video', target, at:1.5 },
  ] };
}

test('film cues use the scene clock and accept only the six named entry points', () => {
  assert.deepEqual(storyFilmCue(line('ss01')), { film:'ss01', at:4.2 });
  assert.deepEqual(Object.values(storyFilms).sort(), ['01.mp4','02.mp4','03.mp4','SS01.mp4','TA02.mp4','main_13_01.mp4']);
  for (const target of ['__proto__','constructor','../01','https://invalid.test/private.mp4','TA02.mp4','SS01']) {
    assert.equal(storyFilmCue(line(target)), undefined);
  }
  for (const key of Object.keys(storyFilms) as (keyof typeof storyFilms)[]) {
    const source = storyFilmSource(key);
    assert(source && typeof source !== 'string');
    assert.equal(source.codec,'h264');
  }
  assert.equal(storyFilmSource('constructor' as '01'), undefined);
});

test('only an opted-in localhost development reader can replace a released film', () => {
  const original = process.env;
  const local = { hostname:'localhost' };
  assert.equal(typeof window, 'undefined');
  assert.equal(typeof location, 'undefined');
  try {
    process.env = { ...original, NODE_ENV:'development', NEXT_PUBLIC_LOCAL_STORY_MEDIA:'1' };
    assert.equal(typeof storyFilmSource('ss01'), 'object');
    Object.assign(globalThis, { window:{}, location:local });
    for (const hostname of ['localhost','127.0.0.1','[::1]']) {
      local.hostname = hostname;
      assert.equal(storyFilmSource('ss01'), '/__local-story/videos/SS01.mp4');
      assert.equal(storyFilmSource('constructor' as '01'), undefined);
    }
    local.hostname = 'localhost.example';
    assert.equal(typeof storyFilmSource('ss01'), 'object');
    local.hostname = 'localhost';
    process.env.NEXT_PUBLIC_LOCAL_STORY_MEDIA = '0';
    assert.equal(typeof storyFilmSource('ss01'), 'object');
    process.env = { ...original, NODE_ENV:'production', NEXT_PUBLIC_LOCAL_STORY_MEDIA:'1' };
    assert.equal(typeof storyFilmSource('ss01'), 'object');
  } finally {
    Reflect.deleteProperty(globalThis,'window');
    Reflect.deleteProperty(globalThis,'location');
    process.env = original;
  }
});

test('the 14-22 two-second opening appears only between the matching native scripts', () => {
  const section:NativeStorySection = { code:'14-21', index:38, tag:'after', title:'', path:'obt/main/level_main_14-19_end' };
  const next = { ...section, code:'14-22', index:41, path:'obt/main/level_main_14-20_end' };
  assert.deepEqual(storyFilmOpening(section, next), { film:'02', at:2 });
  assert.equal(storyFilmOpening(section), undefined);
  assert.equal(storyFilmOpening(next, section), undefined);
  assert.equal(storyFilmOpening(section, { ...next, path:'another' }), undefined);
  assert.equal(filmSuccessor('main_14', [section, next]), next);
  assert.equal(filmSuccessor('main_13', [section, next]), undefined);
  assert.equal(filmSuccessor('main_14', [section]), undefined);
  assert.equal(filmSuccessor('main_14', [section, { ...section, index:39 }, next]), undefined);
  for (const change of [{ index:40 }, { tag:'before' }, { code:'14-21' }, { path:'other' }]) {
    assert.equal(filmSuccessor('main_14', [section, { ...next, ...change }]), undefined);
  }
});
