import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audioSources } from '../../lib/story/storyAudioSources';
import { storyAudioFrames } from '../../lib/story/storyAudioState';
import { audioLibrary } from '../../lib/story/storyReviewAudio';
import { inheritedStoryAudio, toggleStoryMute, validStoryAudio } from '../../lib/story/storyAudioPreferences';
import { parseSettings } from '../../lib/settings/siteSettings';

test('a score and an effect use their exact banks and never resolve an unknown script key', t => {
  t.mock.method(audioLibrary, 'music', (key:string) => ['intro','theme'].includes(key) ? 'music/' + key : undefined);
  t.mock.method(audioLibrary, 'effect', ({ key }:{key:string}) => key === 'door' ? 'effect/door' : undefined);
  const [frame] = storyAudioFrames([{ kind:'dialogue', text:'', cues:[
    {kind:'music',key:'theme',intro:'intro'}, {kind:'sound',key:'door'}, {kind:'sound',key:'theme'},
  ] }]);
  assert.deepEqual(audioSources(frame.tracks.get('music')!), {asset:'music/theme',intro:'music/intro'});
  assert.equal(audioSources(frame.shots[0]).asset, 'effect/door');
  assert.equal(audioSources(frame.shots[1]).asset, undefined);
});

test('event music, consent, volume and personal player state apply only before an explicit Story choice', () => {
  const inherited = inheritedStoryAudio(true, true, 35, false);
  assert.deepEqual(inherited, {music:true,effects:true,muted:false,volume:{music:.35,effects:.35}});
  for (const value of [inheritedStoryAudio(false,true,35,false), inheritedStoryAudio(true,false,35,false),
    inheritedStoryAudio(true,true,0,false), inheritedStoryAudio(true,true,35,true)]) {
    assert.equal(value.music || value.effects, false);
  }
  const levels = { ...inherited, effects:false, volume:{music:.18,effects:0} };
  const muted = toggleStoryMute(levels);
  const restored = parseSettings(JSON.stringify({version:3,values:{storyAudio:muted}})).values.storyAudio!;
  assert.equal(restored.muted, true);
  assert.deepEqual(toggleStoryMute(restored), levels);
  for (const invalid of [{...muted, path:'test'}, {...muted,volume:{...levels.volume,key:1}},
    {...muted,volume:{...levels.volume,music:1.01}}, {...muted,effects:1}, {muted:true}, false]) {
    assert.equal(validStoryAudio(invalid), false);
    assert.equal(parseSettings({version:3,values:{storyAudio:invalid}}).values.storyAudio, undefined);
  }
});
