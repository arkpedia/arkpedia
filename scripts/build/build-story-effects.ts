import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { parseNativeStory, type StoryLine, type StoryStats, type StoryFrame } from '../../lib/story/nativeStory';
import { storyPictures } from '../../lib/story/storyPicture';
import { cueTime } from '../../lib/story/storyCueTiming';
import { storyRowKey, type PackedPatch, type VisualPatch, type VisualCues } from '../../lib/story/storyRowKey';
import { isStoryAudio, pinnedStoryCues, verifyStoryAudio } from '../../lib/story/storyAudioCorrections';
import { restorePinnedDialogue, type DialogueInsertion } from '../../lib/story/storyDialogue';
import { dialogueGaps } from '../../lib/story/storyRowAddress';
import { STORY_REVISION } from '../../lib/story/storyRelease';

// Offline replay. Pass the pinned EN checkout, data importer/scripts/imports,
// and the unpacked story-reader/ directory at STORY_REVISION, in that order.
// Append --check to compare playback with the source without writing files.
const [en, importer, root, option] = process.argv.slice(2);
if (!root || (option && option !== '--check')) throw Error('Expected EN checkout, imports directory, reader directory and optionally --check');
const verify = option === '--check';
const applyEffects = verify ? require('../../lib/story/storyEffects').applyStoryEffects : undefined;
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const revision = execFileSync('git', ['-C', en, 'rev-parse', 'HEAD'], { encoding:'utf8' }).trim();
const source = path.join(en, 'en/gamedata/story');
const { storySource } = require(path.resolve(importer, 'story-source.mjs'));
const { storyCues } = require(path.resolve(importer, 'story-cues.mjs'));
const { characterFile } = require(path.resolve(importer, 'story-illustrations.mjs'));
const cues = storyCues(read(path.join(source, 'story_variables.json')));
const art = read(path.join(importer, 'story-art-index.json'));
const cutins = read(path.join(importer, 'story-cutins.json'));
if (!/^[a-f0-9]{40}$/.test(cutins.revision) || !/^[a-f0-9]{40}$/.test(cutins.directory)
  || !cutins.files.length || cutins.files.some((f:string) => !/^cutin\/characters\/cutin_char_\d+\.png$/.test(f))) {
  throw Error('Invalid cut-in manifest');
}
if (verify) assert.deepEqual(read('lib/story/storyCutins.json'), cutins);
else fs.writeFileSync('lib/story/storyCutins.json', JSON.stringify(cutins, null, 2) + '\n');
const portraits = read(path.join(importer, 'story-portraits.json'));
if (!/^[a-f0-9]{40}$/.test(portraits.revision)) throw Error('Invalid portrait manifest revision');
if (verify) assert.deepEqual(read('lib/story/storyPortraits.json'), portraits);
else fs.writeFileSync('lib/story/storyPortraits.json', JSON.stringify(portraits, null, 2) + '\n');
const itemArt = read(path.join(importer, 'story-items.json'));
if (!/^[a-f0-9]{40}$/.test(itemArt.revision)) throw Error('Invalid AVG item manifest revision');
if (verify) assert.deepEqual(read('lib/story/storyItems.json'), itemArt);
else fs.writeFileSync('lib/story/storyItems.json', JSON.stringify(itemArt, null, 2) + '\n');
const pictures = new Set(art.backgrounds);
const episodes: Record<string, [string, VisualPatch[], DialogueInsertion?]> = {};

// Only these two omissions have been reviewed. Require an exact match to
// the retained transcript before projecting any new text or moving cues.
function missingDialogue(key:string, old:StoryLine[], lines:StoryLine[]):DialogueInsertion | undefined {
  if (old.length === lines.length) return;
  const expected = dialogueGaps[key];
  assert(expected && expected.original === old.length && lines.length === old.length + expected.count,
    'Unexpected transcript change in ' + key);
  assert(!lines.some(line => line.decision || line.branch || line.join != null), 'Review branch IDs in ' + key);
  const { at, count } = expected;
  const rows:DialogueInsertion['rows'] = lines.slice(at, at + count).map((line, i) => {
    const { speaker, text } = line;
    assert(speaker && line.kind === 'dialogue' && (line.rowId ?? at + i) === old.length + i);
    const identities = new Set(old.filter(row => row.speaker === speaker).map(row => row.person));
    assert(identities.size === 1 && !identities.has(undefined), 'Unresolved speaker in ' + key);
    const audio = line.cues?.filter(isStoryAudio).length;
    return audio ? [speaker, text, audio] : [speaker, text];
  });
  return { at, rows };
}
function cueChanges(row:string, original: StoryLine['cues'], after: StoryLine['cues']): VisualCues | undefined {
  const before = pinnedStoryCues(row, original);
  if (before === original && JSON.stringify(original) === JSON.stringify(after)) return;
  verifyStoryAudio(row, before, after);
  if (!after && !original) return;
  const previous = before.map(c => JSON.stringify(c));
  return after?.map((cue): VisualCues[number] => {
    const index = previous.indexOf(JSON.stringify(cue));
    if (index >= 0) return index;
    if (cue.kind === 'panel' || cue.kind === 'tableau' || cue.kind === 'scene' || cue.kind === 'dialog' ||
      cue.kind === 'textEnd' || cue.kind === 'castFocus') return cue;
    if (cue.kind === 'fade' || cue.kind === 'actor' || cue.kind === 'curtain' || cue.kind === 'shake'
      || cue.kind === 'focus' || cue.kind === 'impact' || cue.kind === 'ambient'
      || cue.kind === 'pan' || cue.kind === 'filter') {
      // Reuse unchanged animation settings when only a new field was added.
      const source: Record<string,unknown> = { ...cue };
      const match = before?.findIndex(c => c.kind === cue.kind &&
        Object.entries(c).every(([k,v]) => JSON.stringify(v) === JSON.stringify(source[k])));
      if (before && match != null && match >= 0) {
        return [match, Object.fromEntries(Object.entries(cue).filter(([k]) => !(k in before[match])))];
      }
      return cue;
    }
    throw Error('Unexpected nonvisual change: ' + cue.kind);
  });
}
const missingArt: string[] = [], unaccounted: string[] = [], skipped: string[] = [];
let total = 0, rows = 0, commands = 0, masked = 0, stills = 0, cutawaysOnly = 0, sharedMasks = 0;
function audit(key: string, script: string, expected: StoryLine[], actual: StoryLine[]) {
  // Compare serialized records because undefined properties disappear in
  // the package. Person IDs are intentionally assigned by the cast pass.
  const project = (lines: StoryLine[]) => JSON.parse(JSON.stringify(lines.map(({ person: _person, ...line }) => line)));
  assert.deepEqual(project(actual), project(expected), 'Reader data differs from importer in ' + key);
  rows += actual.length;
  const sourceMasks = script.split(/\r?\n/).filter(line => /^\s*\[(?:charslot|character)\b.*\b(?:bstart|bend|black(?:start|end)[12]?)\s*=/i.test(line));
  if (!sourceMasks.length) return;
  commands += sourceMasks.length;
  masked++;
  const pictures = storyPictures(actual);
  for (const [i, line] of actual.entries()) {
    for (const cue of line.cues ?? []) {
      if (cue.kind !== 'tableau' || !cue.mask) continue;
      const { tableaux, tracks, passingCast } = pictures[i];
      const shot = tableaux.find(item => item.cue === cue);
      const start = shot?.start ?? cueTime(line, cue);
      const end = shot?.end ?? Math.max(start + cue.duration, cueTime(line, { ...cue, at:cue.at + cue.duration }));
      // Some portraits remain on a single track across several temporary
      // frames. Check the actual owner for every visible masked slot.
      if (!shot) sharedMasks++;
      for (const slot of ['l','m','r'] as const) {
        const mask = cue.mask[slot], file = cue[slot];
        if (!mask || !file || file.endsWith('/char_empty.png')) continue;
        if (shot && !shot.tracks[slot]) continue; // rendered directly from the tableau
        const assigned = shot?.tracks[slot];
        const matches = (track:NonNullable<typeof assigned>) => track.slot === slot && track.frame[slot] === file &&
          track.frame.mask?.[slot]?.[0] === mask[0] && track.frame.mask[slot]?.[1] === mask[1];
        const candidates = [tracks[slot], ...passingCast, ...tableaux.map(t => t.tracks[slot])];
        // A zero-time placement can be followed by the same masked
        // portrait's visible motion on a continuous layer.
        const found = (!assigned || matches(assigned)) && candidates.some(track => track && matches(track) &&
          Math.max(start, track.start) < Math.min(end, track.end ?? Infinity));
        if (!found) skipped.push(key + ' row ' + i + ' slot ' + slot + ' at ' + cue.at);
      }
    }
  }
  if (pictures.some(p => p.frame.mask)) stills++;
  else if (pictures.some(p => p.tableaux.some(item => item.cue.mask))) cutawaysOnly++;
  else {
    const names = sourceMasks.flatMap(line => {
      const first = /\bname\s*=\s*"([^"]+)"/i.exec(line)?.[1].toLowerCase();
      const second = /\bname2\s*=\s*"([^"]+)"/i.exec(line)?.[1].toLowerCase();
      const right = /\bblackstart2\s*=/i.test(line);
      return [...(first && (!right || !second || /\bblackstart1?\s*=/i.test(line)) ? [first] : []),
        ...(second && right ? [second] : [])];
    });
    if (names.length && names.every(name => !characterFile(name))) missingArt.push(key);
    else unaccounted.push(key);
  }
}
for (const file of fs.readdirSync(root).sort()) {
  if (!file.endsWith('.json')) continue;
  const stats: StoryStats = read(path.join(root, file));
  if (!Array.isArray(stats.sections)) continue;
  if (stats.revision !== revision || stats.artRevision !== art.revision) throw Error('Source revision mismatch: ' + file);
  for (const part of stats.sections) {
    total++;
    const key = file.slice(0, -5) + '/' + part.index;
    const script = fs.readFileSync(path.join(source, part.path + '.txt'), 'utf8').replace(/^\uFEFF/, '').trim();
    const replay = storySource(script, part.path, pictures, undefined, cues);
    const lines = parseNativeStory(replay.text, replay.frames, replay.cues);
    const pinned: StoryLine[] = read(path.join(root, key + '.json'));
    if (verify) audit(key, script, lines, applyEffects(file.slice(0, -5), part.index, pinned));
    const insertion = missingDialogue(key, pinned, lines);
    const old = restorePinnedDialogue(pinned, insertion);
    if (lines.length !== old.length || lines.some((l, i) => l.text !== old[i].text || l.speaker !== old[i].speaker ||
      l.kind !== old[i].kind || l.rowId !== old[i].rowId)) {
      throw Error('Script does not match reader: ' + key);
    }
    if (insertion) {
      const audio = (rows:StoryLine[]) => rows.flatMap(row => [...row.cues ?? [], ...row.endCues ?? []]).filter(isStoryAudio);
      assert.deepEqual(audio(old), audio(pinned), 'Reordered audio in ' + key);
    }
    const patches: VisualPatch[] = [];
    // Carry only the extra frame properties across consecutive stills.
    // A long scene can otherwise repeat an identical panorama every turn.
    let previous = '{}';
    for (const [i, line] of lines.entries()) {
      const patch: VisualPatch[1] = {};
      const original = old[i].frame;
      if (original && line.frame) {
        const base = original as Record<string, unknown>;
        const fields = Object.entries(line.frame).filter(([k, v]) => v !== undefined && JSON.stringify(v) !== JSON.stringify(base[k]));
        const extra: StoryFrame = Object.fromEntries(fields);
        if (Object.keys(original).some(k => line.frame?.[k as keyof StoryFrame] === undefined)) {
          patch.frame = line.frame;
        } else if (JSON.stringify(extra) !== previous) {
          patch.extra = fields.length ? extra : null;
          previous = JSON.stringify(extra);
        }
      } else if (!!original !== !!line.frame) patch.frame = line.frame ?? null;
      const row = key + ':' + (line.rowId ?? i);
      const cues = cueChanges(row, old[i].cues, line.cues);
      const outro = cueChanges(row + '.end', old[i].endCues, line.endCues);
      if (cues) patch.cues = cues;
      if (outro) patch.outro = outro;
      if (line.sticker) patch.sticker = line.sticker;
      if (line.stageText) patch.stageText = line.stageText;
      if (line.textAt != null) patch.textAt = line.textAt;
      if (Object.keys(patch).length) patches.push([i, patch]);
    }
    if (patches.length || insertion) {
      episodes[key] = [storyRowKey(pinned), patches];
      if (insertion) episodes[key][2] = insertion;
    }
  }
}
// Keep a chapter together so Continue usually reuses its previous chunk.
// Balance by source size with a stable chapter tie break. Each chunk has
// its own dictionary, so no client downloads the other chapters' defaults.
const chapterSizes = new Map<string, number>();
for (const [section, changes] of Object.entries(episodes)) {
  const chapter = section.split('/')[0];
  chapterSizes.set(chapter, (chapterSizes.get(chapter) ?? 0) + JSON.stringify(changes).length);
}
const groups = Array.from({ length:32 }, (_, i) => ({
  id:String(i).padStart(2, '0'), weight:0, entries:{} as typeof episodes,
}));
const lookup = new Map<string, typeof groups[number]>();
for (const [chapter, size] of [...chapterSizes].sort(([a,x],[b,y]) => y - x || (a < b ? -1 : a > b ? 1 : 0))) {
  const group = groups.reduce((smallest, item) => item.weight < smallest.weight ? item : smallest);
  group.weight += size;
  lookup.set(chapter, group);
}
const routes:Record<string,string> = {};
for (const [section, changes] of Object.entries(episodes)) {
  const group = lookup.get(section.split('/')[0])!;
  group.entries[section] = changes;
  routes[section] = group.id;
}

const directory = 'lib/story/storyEffectData';
if (!verify) fs.mkdirSync(directory, { recursive:true });
function writeOrCheck(file:string, data:unknown) {
  const json = JSON.stringify(data) + '\n';
  if (verify) assert.equal(fs.readFileSync(file, 'utf8') === json, true, 'Regenerate ' + file);
  else fs.writeFileSync(file, json);
}
for (const { id, entries } of groups) {
  const frequency = new Map<string, number>();
  for (const [, patches] of Object.values(entries)) for (const [, change] of patches) {
    const key = JSON.stringify(change);
    frequency.set(key, (frequency.get(key) ?? 0) + 1);
  }
  const common = [...frequency].filter(([,n]) => n > 1).sort((a,b) => b[1] - a[1]);
  const indices = new Map(common.map(([key],i) => [key,i]));
  const packed:Record<string,[string,PackedPatch[], DialogueInsertion?]> = {};
  for (const [section,[hash, patches, insertion]] of Object.entries(entries)) {
    packed[section] = [hash, patches.map(([i, change]) => [i, indices.get(JSON.stringify(change)) ?? change])];
    if (insertion) packed[section][2] = insertion;
  }
  writeOrCheck(path.join(directory, id + '.json'), { repeated:common.map(([key]) => JSON.parse(key)), episodes:packed });
}
writeOrCheck(directory + '.json', { package:STORY_REVISION, source:'ArknightsAssets/ArknightsGamedata',
  revision, artRevision:art.revision, episodes:routes });
if (verify) {
  assert.deepEqual(fs.readdirSync(directory).filter(name => name.endsWith('.json')).sort(), groups.map(group => group.id + '.json'));
  console.log({ revision, rows, commands, masked, stills, cutawaysOnly, sharedMasks, missingArt, unaccounted, skipped });
  assert.deepEqual(unaccounted, [], 'Unexplained missing masks');
  assert.deepEqual(skipped, [], 'Skipped masked actors');
}
console.log(total, 'sections checked,', Object.keys(episodes).length, 'supplemented in', groups.length, 'chunks');
