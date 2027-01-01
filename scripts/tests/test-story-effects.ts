import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parseNativeStory, sceneImage, type StoryLine } from '../../lib/story/nativeStory';
import items from '../../lib/story/storyItems.json';
import portraits from '../../lib/story/storyPortraits.json';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { storyPictures } from '../../lib/story/storyPicture';
import { storyRowKey } from '../../lib/story/storyRowKey';
import data, { loadStoryEffects, patchStoryEffects } from '../../lib/story/storyEffectPackage';

const beach = 'data/story-reader/act3d0.json';
test('act3d0/8 keeps the beach at row 25, then shows the hotel on row 26 and direct seek', {
  skip:!existsSync(beach),
}, () => {
  const part = JSON.parse(readFileSync(beach, 'utf8')).sections[8];
  const lines = applyStoryEffects('act3d0', 8, parseNativeStory(part.text, part.frames, part.cues));
  const pictures = storyPictures(lines);
  assert.deepEqual(pictures[25].frame.panorama?.files, ['backgrounds/bg_beach_1.png','backgrounds/bg_beach_2.png']);
  assert.equal(lines[26].text, "Doctor, I'm glad you're fine.");
  for (const picture of pictures.slice(26)) {
    assert.equal(picture.frame.bg, 'backgrounds/bg_hotel.png');
    assert.equal(picture.frame.panorama, undefined);
  }
  assert.deepEqual(storyPictures(lines.slice(26))[0].frame, pictures[26].frame);
});

test('centered EN stickers keep their script coordinates while removing markup', () => {
  const script = '[Sticker(id="st1", text="<color=#d41f1f>Warning</color>", x=300,y=300, alignment="center", size=24, width=700,duration=1.3)]';
  const [line] = parseNativeStory(script);
  assert.equal(line.text, 'Warning');
  assert.deepEqual(line.sticker, { color:'#d41f1f', x:300, y:300, alignment:'center', size:24, width:700, duration:1.3 });
  assert.equal(parseNativeStory(script.replace('300', '9999'))[0].sticker, undefined);
  assert.equal(parseNativeStory(script.replace('#d41f1f', 'invalid'))[0].sticker, undefined);
});

test('the compatibility supplement refuses shifted or unrelated rows', () => {
  const row: StoryLine = { kind:'dialogue', text:'Example', speaker:'???', frame:{ bg:'backgrounds/bg_white.png' } };
  const lines = [row];
  assert.equal(applyStoryEffects('act21mini', 0, lines), lines);
  assert.equal(applyStoryEffects('other', 0, lines), lines);
  assert.notEqual(storyRowKey(lines), storyRowKey([row, row]));
  assert.notEqual(storyRowKey(lines), storyRowKey([{ ...row, frame:{} }]));
  assert.notEqual(storyRowKey(lines), storyRowKey([{ ...row, cues:[{ kind:'fade' }] }]));
  assert.notEqual(storyRowKey(lines), storyRowKey([{ ...row, endCues:[{ kind:'fade' }] }]));
  assert.equal(storyRowKey(lines), storyRowKey([{ ...row, person:'local' }]));
  assert.ok(Object.hasOwn(data.episodes, 'act21mini/0'));
});

test('lazy visual chunks cover exactly their routed episodes and reuse one download per chapter', async () => {
  const chapters = new Map<string,string>();
  const chunks = new Map<string,Set<string>>();
  for (const [episode, name] of Object.entries(data.episodes)) {
    const [chapter] = episode.split('/');
    assert.match(name, /^\d{2}$/);
    if (chapters.has(chapter)) assert.equal(name, chapters.get(chapter));
    chapters.set(chapter, name);
    if (!chunks.has(name)) chunks.set(name, new Set());
    chunks.get(name)!.add(episode);
  }
  assert.equal(chunks.size, 32);
  for (const episodes of chunks.values()) {
    const [chapter, part] = episodes.values().next().value!.split('/');
    const shard = await loadStoryEffects(chapter, Number(part));
    assert.ok(shard);
    assert.deepEqual(new Set(Object.keys(shard.episodes)), episodes);
    for (const [, changes] of Object.values(shard.episodes)) {
      for (const [, change] of changes) if (typeof change === 'number') assert.ok(shard.repeated[change]);
    }
  }
  assert.equal(await loadStoryEffects('../missing', 0), undefined);
});

test('identical restored cues retain separate blocking positions', () => {
  const line:StoryLine = { kind:'dialogue', text:'Test', cues:[{ kind:'fade', opacity:1, duration:2 }] };
  const rows = [line];
  const patched = patchStoryEffects({
    repeated:[], episodes:{ 'example/0':[storyRowKey(rows), [[0,{ cues:[0,0] }]]] },
  }, 'example', 0, rows);
  assert.notEqual(patched[0].cues![0], patched[0].cues![1]);
  assert.equal(line.cues?.length, 1);
});

test('only the pinned cropped expressions use the complete portrait for their exact pose', () => {
  const { revision, files } = portraits.replacements;
  assert.equal(revision, data.artRevision);
  const expected = new Set<string>();
  for (const [family, poses] of [['avg_4179_monstr_1', [13, 13, 14]], ['avg_npc_2052_1', [10]]] as const) {
    for (const [index, count] of poses.entries()) {
      for (let expression = 1; expression <= count; expression++) {
        const name = `${family}#${expression}$${index + 1}.png`;
        expected.add(name);
        const file = family + '/' + name;
        assert.equal(sceneImage(revision, file, true), 'https://raw.githubusercontent.com/akgcc/arkdata/'
          + portraits.revision + '/assets/avg/characters/' + encodeURIComponent(name));
        assert.equal(sceneImage(revision, file), undefined);
        assert.match(sceneImage('f'.repeat(40), file, true)!, /ArknightsAssets2\//);
      }
    }
  }
  assert.deepEqual([...files].sort(), [...expected].sort());
  for (const file of ['avg_4179_monstr_1/avg_4179_monstr_1$1.png', 'avg_4179_monstr_1/avg_4179_monstr_1#14$1.png',
    'other/avg_4179_monstr_1#4$1.png', 'avg_npc_750_1/avg_npc_750_1#2$1.png', 'avg_497_ctable_1/avg_497_ctable_1#1$1.png']) {
    assert.match(sceneImage(revision, file, true)!, /ArknightsAssets2\//, file);
  }
});

test('independent verified inventories survive new AVG revisions and reject unlisted resources', () => {
  const future = 'f'.repeat(40);
  const cutin = 'cutin/characters/cutin_char_18.png';
  assert.equal(sceneImage(future, cutin, true),
    'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/c3e445e67f358120b445f98e9f59cc3ca65d0a5d/assets/dyn/' + cutin);
  assert.equal(sceneImage(future, cutin), undefined);
  assert.equal(sceneImage(future, 'cutin/characters/cutin_char_6.png', true), undefined);
  assert.equal(sceneImage(future, 'cutin/characters/../cutin_char_18.png', true), undefined);
  assert.equal(sceneImage(future, cutin + '?other', true), undefined);
  const key = 'mirror/avg_npc_1563_1#1$1.png';
  assert.equal(sceneImage(future, key, true),
    'https://raw.githubusercontent.com/akgcc/arkdata/' + portraits.revision + '/assets/avg/characters/avg_npc_1563_1%231%241.png');
  assert.equal(sceneImage(future, key), undefined);
  assert.equal(sceneImage(future, 'mirror/unlisted.png', true), undefined);
  assert.equal(sceneImage(future, 'mirror/../escape.png', true), undefined);
  assert.equal(sceneImage(future, 'items/cgitem_71_i01.png'),
    'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/' + items.revision + '/assets/dyn/avg/items/cgitem_71_i01.png');
  assert.equal(sceneImage(future, 'items/unlisted.png'), undefined);
  assert.equal(sceneImage(future, 'items/cgitem_71_i01.png', true), undefined);
});

const mountain = 'data/story-reader/act14side.json';
test('unresolved lungmen image tween keeps its authored movement over the preceding image', {
  skip:!existsSync(mountain),
}, () => {
  const part = JSON.parse(readFileSync(mountain, 'utf8')).sections[13];
  const lines = applyStoryEffects('act14side', 13, parseNativeStory(part.text, part.frames, part.cues));
  const shot = storyPictures(lines)[301];
  assert.equal(shot.frame.bg, 'images/24_i07.png');
  assert.equal(shot.pan?.x, 490);
  assert.equal(shot.pan?.y, -400);
  assert.equal(shot.pan?.zoom, 1.5);
  assert.equal(shot.pan?.duration, 20);
});
