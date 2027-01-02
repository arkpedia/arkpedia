/** Offline only. Run after seeding the Story bundles:
 * node --import tsx scripts/audits/story-language-coverage.ts "$EN" "$PACK" "$STORY_READER_FIXTURE_DIR"
 * EN contains the pinned Git tree and English blobs. PACK contains the
 * regional text blobs, or pass "-" with a complete local EN checkout.
 * Outputs counts and coordinates only. No media or network access needed. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import pin from '../../config/story-catalogue-supplement.json';
import extra from '../../config/story-supplement.json';
import { companionRows, companionSourceUrl, storyTextUrl } from '../../lib/story/companionText';
import { dialogueSource } from '../../lib/story/dialogueSearchSource';
import { parseNativeStory, type StoryLine, type StoryStats } from '../../lib/story/nativeStory';
import { extendStoryStats } from '../../lib/story/nativeStoryHooks';
import { regionalLines, storyLanguages, type RegionalLanguage, type StoryLanguage } from '../../lib/story/readerLanguage';
import { unnamedSpeaker, unlinkedEnglishSpeakers } from '../../lib/story/regionalSpeakers';
import { canonicalStoryPart } from '../../lib/story/storyAliases';
import { isStoryAudio } from '../../lib/story/storyAudioCorrections';
import { inferStoryAnswers, storyChoicePath } from '../../lib/story/storyChoices';
import { displayRegionalDoctorLines, prepareRegionalDoctorText } from '../../lib/story/storyDoctor';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { catalogueReader, isCompanionEpisode, storyExtensionUrl, storyReaderUrl } from '../../lib/story/storyRelease';
import { storyChapterSnapshot, storyLinesSnapshot } from '../../lib/story/storySnapshot';
import { storyTextFrame } from '../../lib/story/storyText';

const [en, pack, root] = process.argv.slice(2);
assert(root && catalogueReader, 'Expected local tree, blob repository and pinned reader directory');
const decode = (raw:Buffer) => new TextDecoder('utf-8', { fatal:true }).decode(raw);
function json<T>(file:string, digest?:string):T {
  const raw = readFileSync(file);
  if (digest) assert.equal(createHash('sha256').update(raw).digest('hex'), digest, file);
  return JSON.parse(decode(raw));
}
const git = (dir:string, args:string[], input?:string) => execFileSync('git', ['--no-replace-objects', '-C', dir, ...args],
  { input, maxBuffer:32 * 1024 * 1024, env:{ ...process.env, GIT_NO_LAZY_FETCH:'1' } });

// Read the pinned tree directly, not a previously generated list of matches.
function tree(language:StoryLanguage) {
  const prefix = language + '/gamedata/story/';
  const files = git(en, ['ls-tree','-rz',pin.source,'--',prefix]);
  const ids = new Map<string,string>();
  for (const entry of decode(files).split('\0')) {
    const match = /^100644 blob ([a-f0-9]{40})\t(.+)\.txt$/.exec(entry);
    if (match?.[2].startsWith(prefix)) ids.set(match[2].slice(prefix.length), match[1]);
  }
  return ids;
}
const trees = new Map(storyLanguages.map(l => [l,tree(l)]));
function scripts(language:StoryLanguage, paths:string[]) {
  const ids = trees.get(language)!;
  const present = paths.filter(path => ids.has(path));
  const files = new Map<string,Buffer>();
  if (!present.length) return files;
  const input = present.map(path => ids.get(path)).join('\n') + '\n';
  const raw = git(language === 'en' || pack === '-' ? en : pack, ['cat-file','--batch'], input);
  let cursor = 0;
  for (const path of present) {
    const start = raw.indexOf(10, cursor) + 1;
    const [hash, type, size] = raw.toString('ascii', cursor, start - 1).split(' ');
    assert(hash === ids.get(path) && type === 'blob' && +size > 0, 'Missing local blob ' + language + '/' + path);
    cursor = start + Number(size) + 1;
    files.set(path, raw.subarray(start, cursor - 1));
  }
  assert.equal(cursor, raw.length);
  return files;
}

// The regional script supplies only text. Compare the commands that set up
// its speaking actors independently, so equal row counts cannot hide swaps.
function parse(body:Buffer, language:StoryLanguage) {
  const text = decode(body);
  const raw = text.split(/\r?\n/);
  const actors = new Map<number,string>();
  const parsed = parseNativeStory(language === 'en' ? text : prepareRegionalDoctorText(text), undefined, undefined,
    (index, row, overlay) => {
      const command = raw[index].trim();
      const kind = /^\[(charslot|character|characterclear)\b/i.exec(command)?.[1];
      if (overlay || !kind) return;
      const fields = Array.from(command.matchAll(/\b(name2?|focus|slot)\s*=\s*"?([#\w$-]+)/gi),
        m => (m[1] + '=' + m[2]).toLowerCase()).sort();
      actors.set(row, (actors.get(row) ?? '') + '|' + kind.toLowerCase() + ':' + fields.join(','));
    });
  return { actors, lines:language === 'en' ? parsed : displayRegionalDoctorLines(parsed, language, '') };
}

type Section = { id:string; part:number; path:string; revision:string; key:string; lines:StoryLine[] };
const counts = () => ({ native:0, companion:0, distinct:0, searched:0, rows:0, speakers:0, profiles:0, captions:0,
  masks:0, audioCues:0, decisions:0, options:0, predicates:0, routes:0, reflowed:0,
  maxNativeBytes:0, maxBucketBytes:0, absent:[] as string[], fallback:[] as string[],
  correctedLabels:[] as string[], unlinked:[] as string[], concealed:[] as string[], differentActors:[] as string[] });
const report = { en:counts(), jp:counts(), kr:counts(), cn:counts(), tw:counts() };
const mediaKeys = ['kind','rowId','person','frame','scene','cues','endCues','textAt','card','sticker','branch','join'] as const;

// Replay every individual reply including nested decisions. Use canonical
// addresses, not a Cartesian product of unrelated earlier choices.
function checkPaths(section:Section, lines:StoryLine[], language:StoryLanguage) {
  const stats = report[language];
  const { key, lines:source } = section;
  for (const [index,line] of source.entries()) {
    if (!line.decision) continue;
    const choose = inferStoryAnswers(source, index);
    for (const [option] of line.decision.entries()) {
      const selection = { ...choose, [index]:option };
      const original = storyChoicePath(source, selection);
      const local = storyChoicePath(lines, selection);
      const where = language + '/' + key + '#' + index + '/' + option;
      assert(original.indices.includes(index), where);
      assert.deepEqual(local.indices, original.indices, where);
      for (const [i, row] of local.lines.entries()) {
        const enRow = original.lines[i];
        assert(row.text === lines[local.indices[i]].text && row.person === enRow.person && row.textAt === enRow.textAt, where);
        if (row.frame !== enRow.frame) assert.deepEqual(row.frame, enRow.frame, where);
        if (row.cues !== enRow.cues) assert.deepEqual(row.cues, enRow.cues, where);
        if (row.endCues !== enRow.endCues) assert.deepEqual(row.endCues, enRow.endCues, where);
      }
      stats.routes++;
    }
  }
}

// Use the real search and Compare loader with a strictly offline transport.
// Test the actual raw package rather than passing already patched rows in.
async function search(section:Section, language:StoryLanguage, expected:StoryLine[], english:Set<number>,
  regional?:Buffer, notice?:'missing' | 'reflowed' | 'partial') {
  const { id, part, path, revision, key } = section;
  const where = language + '/' + key;
  const url = storyTextUrl(revision,id,part,path,language);
  const previous = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (input, init) => {
    const target = String(input);
    assert(init?.referrerPolicy === 'no-referrer' && init.redirect === 'error', where);
    if (target === url) {
      const companion = isCompanionEpisode(id, part);
      assert(regional && ++requests === 1 && init.credentials === (companion ? 'same-origin' : 'omit'), where);
      return new Response(new Uint8Array(regional), { headers:{ 'Content-Type':companion ? 'application/json' : 'text/plain' } });
    }
    const file = target === storyReaderUrl(id) ? id : target === storyReaderUrl(key) ? key : undefined;
    assert(file || target === storyExtensionUrl(id), where + ' ' + target);
    return new Response(readFileSync(target.startsWith('/story-reader-supplement/') ? 'public' + target : join(root,file + '.json')));
  };
  try {
    const loaded = await dialogueSource(new AbortController().signal, language)({
      id, part, key, name:id, category:'main', section:[part,'','',''],
    });
    assert(loaded && loaded.revision === revision && loaded.path === path && loaded.lines.length === expected.length, where);
    assert.equal(requests, Number(!!regional), where);
    assert.equal(loaded.notice, notice, where);
    assert.deepEqual(loaded.english ?? new Set<number>(), english, where);
    for (const [i,row] of loaded.lines.entries()) {
      const source = expected[i];
      assert(row.text === source.text && row.speaker === source.speaker && row.caption === source.caption &&
        row.person === source.person && row.rowId === source.rowId && row.join === source.join, where + '#' + i);
      if (row.decision || source.decision) assert.deepEqual(row.decision,source.decision,where);
      if (row.branch || source.branch) assert.deepEqual(row.branch,source.branch,where);
    }
    report[language].searched++;
  } finally { globalThis.fetch = previous; }
}

async function check(section:Section, language:StoryLanguage, local:StoryLine[], regional?:Buffer,
  sourceActors?:Map<number,string>, localActors?:Map<number,string>, reflowed?:boolean) {
  const { lines:source, id, part, path, key } = section;
  const result = language === 'en' ? { lines:source, english:new Set<number>(), unlinked:unlinkedEnglishSpeakers(source, path) ?? new Set<number>() }
    : regionalLines(source, local, language, path);
  assert(result && result.lines.length === source.length, language + '/' + key);
  const { lines, english, unlinked } = result;
  const stats = report[language];
  if (isCompanionEpisode(id, part)) stats.companion++;
  else stats.native++;
  if (canonicalStoryPart(id, part) === part) stats.distinct++;
  let cursor = 0;
  for (const [i,row] of lines.entries()) {
    const original = source[i];
    const coordinate = key + '#' + i;
    const where = language + '/' + coordinate;
    for (const field of mediaKeys) assert(row[field] === original[field], where + ' ' + field);
    stats.rows++;
    if (row.speaker) stats.speakers++;
    if (row.person) stats.profiles++;
    if (row.caption) stats.captions++;
    if (row.frame?.mask) stats.masks++;
    stats.audioCues += (row.cues?.filter(isStoryAudio).length ?? 0) + (row.endCues?.filter(isStoryAudio).length ?? 0);
    if (row.branch) stats.predicates++;
    if (row.decision) { stats.decisions++; stats.options += row.decision.length; }
    if (english.has(i)) {
      assert(row === original, where);
      stats.fallback.push(coordinate);
      continue;
    }
    // Independently account for every input row, including CN animation
    // repeats, the reordered exchanges and two split dialogue lines.
    let at = cursor++;
    if (language === 'cn' && key === 'act45side/0') {
      if (i === 39 || i === 40) at += 4;
      if (i === 43 || i === 44) at -= 4;
    }
    if (localActors?.get(at) !== sourceActors?.get(i)) stats.differentActors.push(coordinate);
    const projected = local[at];
    assert(projected && projected.kind === row.kind && projected.caption === row.caption, where);
    let text = projected.text;
    if (language === 'cn' && ['main_15/11#6','main_15/14#170','main_15/16#175'].includes(coordinate)) {
      const glyphs = new Set<string>();
      while (local[cursor]?.text === '■') {
        const sticker = local[cursor++].stageText?.find(c => c.kind === 'sticker');
        assert(sticker?.kind === 'sticker' && sticker.id, where);
        glyphs.add(sticker.id);
      }
      text += ' ■'.repeat(glyphs.size);
    }
    if (language === 'cn' && ['act45side/7#138','act45side/15#217'].includes(coordinate)) text += '\n' + local[cursor++].text;
    assert(text === row.text && !/[\uE000\uE001\uFFFD]/.test(text), where);
    if (row.speaker !== projected.speaker) {
      assert(lines.some((candidate, j) => j !== i && candidate.speaker === row.speaker &&
        candidate.person === row.person && local[j]?.speaker === row.speaker && candidate.speaker), where);
      stats.correctedLabels.push(coordinate);
    }
    if (unnamedSpeaker(row)) {
      assert(unlinked.has(i), where);
      stats.concealed.push(coordinate);
    } else if (unlinked.has(i)) stats.unlinked.push(coordinate);
    assert.deepEqual(row.decision, projected.decision, where);
    assert.deepEqual(row.branch?.values, projected.branch?.values, where);
    for (const cue of row.stageText ?? []) if ('ink' in cue) {
      for (const run of cue.ink ?? []) assert(run.start >= 0 && run.start < run.end && run.end <= text.length, where);
    }
    if (row.stageText?.some(c => c.kind === 'speech' && c.multi)) {
      assert.deepEqual(storyTextFrame(lines, i).speech.map(part => part.index),
        storyTextFrame(source, i).speech.map(part => part.index), where);
    }
  }
  assert.equal(cursor, local.length, language + '/' + key);
  checkPaths(section, lines, language);
  await search(section, language, lines, english, regional, reflowed ? 'reflowed' : english.size ? 'partial' : undefined);
}

function inventory(directory:string) {
  const parts:Omit<Section,'lines'>[] = [];
  for (const file of readdirSync(directory).sort()) {
    if (!file.endsWith('.json')) continue;
    const chapter = json<StoryStats>(join(directory,file));
    if (!Array.isArray(chapter.sections)) continue;
    const id = file.slice(0,-5);
    for (const { index:part, path } of chapter.sections) {
      parts.push({ id, part, path, revision:chapter.revision, key:id + '/' + part });
    }
  }
  return parts;
}

function open(part:Omit<Section,'lines'>):Section {
  const { id, key } = part;
  const path = (file:string) => {
    const url = storyReaderUrl(file);
    return url.startsWith('/story-reader-supplement/') ? 'public' + url : join(root,file + '.json');
  };
  const extension = storyExtensionUrl(id);
  const chapter = extendStoryStats(storyChapterSnapshot(json<StoryStats>(path(id)), id),
    extension ? json<StoryStats>('public' + extension) : undefined);
  const episode = chapter.sections.find(item => item.index === part.part);
  assert(episode && episode.path === part.path, key);
  const lines = applyStoryEffects(id, part.part, json<StoryLine[]>(path(key)));
  return { ...part, lines:storyLinesSnapshot(lines, id, episode.cast) };
}

async function audit() {
  // This CLI always audits a fresh, anonymous reading session.
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{ getItem:() => null } });
  const companionRoot = 'public/story-reader-supplement';
  const original = [...inventory(root), ...inventory(join(companionRoot,extra.revision))];
  const additions = inventory(join(companionRoot,pin.revision));
  assert.deepEqual([original.length, additions.length], [1988,946]);
  for (let start = 0; start < original.length; start += 64) {
    const batch = original.slice(start,start+64).map(open);
    const actors = new Map<string,Map<number,string>>();
    for (const language of storyLanguages) {
      const files = scripts(language, batch.map(row => row.path));
      for (const section of batch) {
        const { revision, id, part, key, path } = section;
        assert.equal(revision, pin.source);
        const body = files.get(path);
        const url = storyTextUrl(revision,id,part,path,language);
        if (language !== 'en') assert.equal(url, body ?
          'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/' + revision + '/' + language + '/gamedata/story/' + path + '.txt'
          : undefined, language + '/' + key);
        if (!body) {
          report[language].absent.push(key);
          await search(section, language, section.lines, new Set(), undefined, 'missing');
          continue;
        }
        assert(body.length <= 256 * 1024, key);
        report[language].maxNativeBytes = Math.max(report[language].maxNativeBytes, body.length);
        const parsed = parse(body, language);
        if (language === 'en') actors.set(key, parsed.actors);
        await check(section, language, parsed.lines, language === 'en' ? undefined : body, actors.get(key), parsed.actors);
      }
    }
  }

  type LocalEpisode = { rows:StoryLine[]; reflowed?:boolean };
  async function companion(language:RegionalLanguage) {
    const raw = json<{ episodes:Record<string,LocalEpisode> }>(
      join('.cache/story-supplement',pin.revision,'importer/story-catalogue-languages',language + '.json'), pin.languages[language].sha256);
    for (const part of additions) {
      const { id, path, key, revision } = part;
      const url = storyTextUrl(revision, id, part.part, path, language);
      const expected = raw.episodes[key];
      assert.equal(!!url, !!expected, key);
      if (!url) {
        report[language].absent.push(key);
        const section = open(part);
        await search(section, language, section.lines, new Set(), undefined, 'missing');
        continue;
      }
      assert(companionSourceUrl(revision, path, language), key);
      const body = readFileSync('public' + url);
      assert(body.length <= 512 * 1024, key);
      report[language].maxBucketBytes = Math.max(report[language].maxBucketBytes, body.length);
      const rows = companionRows(decode(body),id,part.part,path,language);
      assert(rows && rows.reflowed === expected.reflowed && JSON.stringify(rows) === JSON.stringify(expected.rows), key);
      if (rows.reflowed) report[language].reflowed++;
      await check(open(part), language, displayRegionalDoctorLines(rows, language, ''), body, undefined, undefined, rows.reflowed);
    }
  }
  for (const part of additions) {
    const section = open(part);
    await check(section, 'en', section.lines);
  }
  for (const language of storyLanguages) if (language !== 'en') await companion(language);
  for (const language of storyLanguages) {
    const stats = report[language];
    assert.deepEqual(stats.fallback.sort(), language === 'cn'
      ? ['act45side/13#20','act45side/13#34','act45side/15#77','act45side/15#85'] : []);
    assert.deepEqual(stats.differentActors.sort(), language === 'cn'
      ? ['act10mini/0#329','main_4/2#75','story_sqrrel_set_1/0#194'] : []);
    assert.equal(stats.absent.length, language === 'tw' ? 31 : 0);
    assert.equal(stats.searched, 2934);
    assert.equal(stats.correctedLabels.length, { en:0, jp:2, kr:20, cn:1, tw:1 }[language]);
    assert.deepEqual(stats.unlinked.sort(), [...(language === 'jp' ? ['act13d5/16#131'] : []), 'act5d0/8#14','story_tachak_set_1/0#141']);
    assert.deepEqual(stats.concealed.sort(), language === 'jp' ? ['act4d0/1#37'] : language === 'kr'
      ? ['act32side/1#54','main_12/10#104','main_12/6#50','main_12/6#61','main_12/9#118'] : []);
    assert.equal(stats.routes, 7025);
    assert.equal(stats.routes, stats.options);
  }
  console.log(JSON.stringify({ package:pin.package, source:pin.source, supplement:pin.revision, report }, null, 2));
}

audit().catch(error => { console.error(error); process.exitCode = 1; });
