import assert from 'node:assert/strict';
import {test} from 'node:test';
import {reviewLibraryEffects, reviewMusic} from '../../lib/story/storyReviewAudio';

test('local score accepts explicit music and the two score-lane dialogue stems with size metadata', () => {
  const { paths, sizes } = reviewMusic(JSON.stringify({
    'd_avg_ekg_loop.mp3':[100, 200],
    'd_avg_prommelody_throughdoor.mp3':[300, 400],
    'm_demo_loop.wav':[500, 600],
    'd_avg_demo.mp3':[1, 2],
    '../m_other.mp3':[1, 2],
    'm_https://example.org.mp3':[1, 2],
    'm_missing_meta.mp3':[],
    'm_bad_count.mp3':[0, -5],
    'm_no_extension':[1, 2],
  }));
  assert.deepEqual([...paths.keys()], ['d_avg_ekg_loop', 'd_avg_prommelody_throughdoor', 'm_demo_loop']);
  const url = paths.get('m_demo_loop')!;
  assert(url.endsWith('/m_demo_loop.wav'));
  assert.deepEqual(sizes.get(url), { bytes:500, pcm:600 });
  for (const invalid of ['not-json','null','{"m_demo.mp3":[1,1],"m_demo.wav":[1,1]}']) {
    assert.equal(reviewMusic(invalid).paths.size, 0);
  }
});

test('local game effects admit only reviewed effect filenames and the two PlaySound music-bank names', () => {
  const { paths, sizes } = reviewLibraryEffects(JSON.stringify({
    'd_avg_banquet_amb.mp3': [300, 400],
    'm_avg_thedeathofwitchking_piano_loop.mp3': [100, 200],
    'm_bat_white_trans.mp3': [900, 1000],
    'm_avg_decisivebattle_loop.mp3': [1, 2],
    'm_demo_loop.mp3': [1, 2],
    'd_avg_ekg_loop.mp3': [1, 2],
    'd_avg_prommelody_throughdoor.mp3': [1, 2],
    'd_avg_other.wav': [1, 2],
    'd_avg_link/../c.mp3': [1, 2],
    'd_avg_cello.mp3?bad': [1, 2],
    'd_avg_cello.mp3': [2, 0],
  }));
  assert.deepEqual([...paths.keys()], ['d_avg_banquet_amb', 'm_avg_thedeathofwitchking_piano_loop', 'm_bat_white_trans']);
  const url = paths.get('d_avg_banquet_amb')!;
  assert.equal(url, '/local-story-library-v49/d_avg_banquet_amb.mp3');
  assert.deepEqual(sizes.get(url), { bytes: 300, pcm: 400 });
  for (const invalid of [undefined, 'broken', 'null', '[]']) assert.equal(reviewLibraryEffects(invalid).paths.size, 0);
});
