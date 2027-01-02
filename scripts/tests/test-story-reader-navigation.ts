import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryLine } from '../../lib/story/nativeStory';
import { canAutoRead, dialogueLog, filmResumeTime, readingInterval, textPace, textSteps } from '../../lib/story/readerNavigation';
import { defaultReaderOptions, parseReaderSettings, READER_SETTINGS_KEY } from '../../lib/story/readerSettings';
import { currentLineInset, scriptPictures } from '../../lib/story/readerScript';
import { storyChoicePath } from '../../lib/story/storyChoices';
import { storyFilmVolume, storyPlaybackVolume, validStoryAudio } from '../../lib/story/storyAudioPreferences';
import { exportStoryFile, storyFileStores } from '../../lib/story/storyProgress';

const line:StoryLine = { kind:'dialogue', speaker:'Ch’en', text:'The bridge is open.' };
const prompt:StoryLine = { kind:'choice', text:'Choice', decision:[{ label:'East', value:'1' }, { label:'West', value:'2' }] };
const source:StoryLine[] = [
  line, prompt,
  { kind:'choice', text:'', branch:{ decision:1, values:['1'] } }, { ...line, text:'East exit' },
  { kind:'choice', text:'', branch:{ decision:1, values:['2'] } }, { ...line, text:'West exit' },
  { ...line, join:1, rowId:8, text:'Welcome to Bolívar.' },
  { ...line, rowId:6, text:'Notice', stageText:[{ kind:'sticker', hideLog:true }] },
  { ...line, rowId:7, text:'End' },
];

test('the dialogue log retains the selected path and numbered search keeps stable IDs after insertions', () => {
  const answers = { 1:1 };
  const { lines, indices } = storyChoicePath(source, answers);
  const log = (q:string) => dialogueLog(lines, indices, answers, 4, q);
  assert.deepEqual(log('').map(row => row.index), [6,5,1,0]);
  assert.deepEqual(log('east'), []);
  assert.deepEqual(log('west').map(row => row.index), [1,5]);
  assert.equal(log('bolivar')[0].rowId, 8);
  assert.equal(log('7')[0].rowId, 8);
  assert.equal(log('#8')[0].rowId, 6);
  assert.equal(log('chen').length, 5);
  assert.deepEqual(log('End').map(row => row.index), [8]);
  const waiting = storyChoicePath(source, {});
  assert.deepEqual(dialogueLog(waiting.lines, waiting.indices, {}, 1, '').map(row => row.index), [0]);
  assert.deepEqual(dialogueLog(waiting.lines, waiting.indices, {}, 1, 'exit'), []);
});

test('auto-play allows replies but stops at media, handoffs and the final line', () => {
  assert.ok(canAutoRead(source, 0));
  assert.equal(canAutoRead(source, 1), true);
  assert.equal(canAutoRead([{ ...prompt, decision:prompt.decision?.slice(0, 1) }, line], 0), true);
  assert.equal(canAutoRead(source, source.length - 1), false);
  for (const trigger of ['video', 'home', 'battle', 'tutorial'] as const) {
    assert.equal(canAutoRead([{ ...line, cues:[{ kind:'panel', id:'test', group:'trigger', trigger }] }, line], 0), false);
  }
});

test('reading speed scales with words and leaves time after timed printing or punctuation', () => {
  const paragraph = { ...line, text:'word '.repeat(22) };
  assert.equal(readingInterval(paragraph, 100, 1), 6000);
  assert.equal(readingInterval(paragraph, 200, 1), 3000);
  assert.equal(readingInterval({ ...line, text:'…' }, 100, 1), 1000);
  assert.equal(readingInterval(line, 300, 2, .1), line.text.length * 100 + 2160);
  assert.equal(textPace(undefined, 25), undefined);
  assert.equal(textPace(.1, 25), .1);
  assert.equal(textPace(.1, 50), .05);
  assert.equal(textPace(.1, 0), 0);
});

test('CJK text without spaces gets a full reading interval and prints whole graphemes', () => {
  for (const text of ['路口', 'まち', '도로']) {
    assert.equal(readingInterval({ ...line, text:text.repeat(22) }, 100, 1), 6000);
    assert.equal(readingInterval({ ...line, text:text.repeat(22) }, 200, 1), 3000);
  }
  assert.equal(readingInterval({ ...line, text:'。…！' }, 100, 1), 1000);
  assert.equal(readingInterval({ ...line, text:'𠮷野🌻か\u3099' }, 100, 1, .5), 3160);
  const { steps, length } = textSteps('𠮷野🌻か\u3099、今。');
  assert.deepEqual(steps.map(item => item.token), ['𠮷', '野', '🌻', 'か\u3099', '、', '今', '。']);
  assert.deepEqual(steps.map(item => item.at), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(length, 7);
  assert.deepEqual(textSteps('🌻 To cafe\u0301').steps.map(item => item.at), [0, 1, 2, 4, 5]);
});

test('old settings and complete new preferences round-trip while playback state and invalid data stay out', () => {
  const legacy = { fontSize:18, mode:'scene', mangaMode:'page' };
  const settings = { ...legacy, options:defaultReaderOptions };
  const { focusBar, blurSides, currentLine, scriptPictures, highlightLine, scriptPortraits, parallelEnglish, fullScript, ...before } = defaultReaderOptions;
  assert.equal(fullScript, false);
  assert.deepEqual([focusBar, blurSides], ['none', false]);
  assert.deepEqual([currentLine, scriptPictures, highlightLine, scriptPortraits, parallelEnglish],
    ['lineTop','backdropOnly',true,true,false]);
  const compact = { ...legacy, options:{ ...before, focusBar:'grey', blurSides:true } };
  const script = { ...legacy, mode:'script', mangaMode:'spread', options:{ ...defaultReaderOptions, speed:295, bottom:64,
    minimum:9.5, side:64, speaker:'inline', style:'comfortable', theme:'contrast', position:'subtitles', portraits:false,
    fullScript:true, currentLine:'lineMiddle', scriptPictures:'backdropPictures', highlightLine:false, scriptPortraits:false, parallelEnglish:true } };
  for (const value of [legacy, { ...legacy, options:before }, settings, compact, script]) {
    const raw = JSON.stringify(value);
    assert.ok(raw.length <= 512);
    assert.deepEqual(parseReaderSettings(raw), value);
    const file = exportStoryFile({ getItem:key => key === READER_SETTINGS_KEY ? raw : null });
    assert.equal(storyFileStores(file).find(item => item.key === READER_SETTINGS_KEY)?.raw, raw);
  }
  for (const fields of [{ speed:0 }, { minimum:-1 }, { opacity:101 }, { textSpeed:11 }, { style:'other' },
    { portraits:1 }, { automatic:true }, { side:'32' }, { theme:undefined }, { name:'Doctor' },
    { focusBar:'white' }, { blurSides:'false' }, { currentLine:'unknown' }, { scriptPictures:'all' },
    { fullScript:1 }, { highlightLine:0 }, { scriptPortraits:'true' }, { parallelEnglish:null }]) {
    assert.equal(parseReaderSettings(JSON.stringify({ ...legacy, options:{ ...defaultReaderOptions, ...fields } })), null);
  }
});

test('Script can align the current text while keeping the beginning of a long paragraph readable', () => {
  for (const [placement, offset] of [['lineTop',0],['lineMiddle',90],['lineBottom',180]] as const) {
    assert.equal(currentLineInset(240, 60, placement), offset);
    assert.equal(currentLineInset(240, 400, placement), 0);
  }
});

test('inline Script pictures come from actual changes in the selected route', () => {
  const revision = 'b'.repeat(40);
  const still = { ...line, frame:{ bg:'images/visible.png' } };
  const rows = source.map((row, index) => index === 3 ? { ...row, frame:{ bg:'images/other.png' } } :
    index === 5 ? still : row);
  const { lines } = storyChoicePath(rows, { 1:1 });
  const pictures = scriptPictures([...lines, still, { ...line, frame:{ bg:'backgrounds/bg_black.png' } },
    still, { ...line, frame:{ bg:'https://invalid/other.png' } }], revision);
  assert.deepEqual(pictures.filter(Boolean).map(url => url?.split('/').at(-1)), ['visible.png','visible.png']);
  assert.deepEqual(scriptPictures([still], 'bad-revision'), [undefined]);
  assert.deepEqual(scriptPictures([still]), [undefined]);
  const files = ['backgrounds/bg_beach_1.png','backgrounds/bg_beach_2.png'];
  const panorama = { files, columns:2, widths:[920,920], heights:[720], x:-180, y:0, zoom:1 };
  const beach = { ...line, frame:{ bg:files[0], panorama } };
  const tiles = scriptPictures([beach, { ...line, frame:{ panorama:{ ...panorama, x:130 } } },
    { ...line, frame:{ panorama:{ ...panorama, files:[files[0], '../wrong.png'] } } },
    { ...line, frame:{ bg:files[0], tiled:true } }], revision);
  assert.deepEqual(tiles.map(url => url?.split('/').at(-1)), ['bg_beach_1.png',undefined,undefined,'bg_beach_1.png']);
});

test('closing a film after a rewind clears its resume point but interrupted loading leaves it alone', () => {
  const video = { currentTime:6.25, duration:10, readyState:2, ended:false };
  assert.equal(filmResumeTime(video), 6.25);
  assert.equal(filmResumeTime({ ...video, readyState:0, currentTime:0, duration:NaN }), undefined);
  assert.equal(filmResumeTime({ ...video, currentTime:0 }), 0);
  assert.equal(filmResumeTime({ ...video, currentTime:video.duration }), 0);
  assert.equal(filmResumeTime({ ...video, ended:true }), 0);
});

test('master volume scales both lanes and films while legacy levels, toggles and mute are preserved', () => {
  const audio = { music:true, effects:true, muted:true, volume:{ music:.24, effects:.68 } };
  assert.ok(validStoryAudio(audio));
  assert.ok(validStoryAudio({ ...audio, master:.5 }));
  for (const master of [null, true, -1, 1.01, NaN, '1']) assert.equal(validStoryAudio({ ...audio, master }), false);
  assert.equal(validStoryAudio({ ...audio, master:1, extra:1 }), false);
  assert.deepEqual(storyPlaybackVolume(audio), audio.volume);
  assert.deepEqual(storyPlaybackVolume({ ...audio, master:1 }), audio.volume);
  assert.deepEqual(storyPlaybackVolume({ ...audio, master:.5 }), { music:.12, effects:.34 });
  assert.equal(storyFilmVolume(audio), .68);
  assert.equal(storyFilmVolume({ ...audio, master:.5 }), .34);
  assert.equal(storyFilmVolume({ ...audio, master:.5, effects:false }), .12);
  assert.equal(storyFilmVolume({ ...audio, master:0 }), 0);
  assert.equal(storyFilmVolume({ ...audio, music:false, effects:false }), 0);
  assert.deepEqual(audio, { music:true, effects:true, muted:true, volume:{ music:.24, effects:.68 } });
});
