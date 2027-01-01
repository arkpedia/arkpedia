import fs from 'node:fs';
import path from 'node:path';
import { actor, fillNpcPortraits, npcArchiveBuilder } from './build-npc-archive';
import { storyPortraitIndex } from './build-story-portraits';
import { storyNameIndex } from './build-story-names';
import { mergeStorySpeakers } from './build-story-people';
import { operatorIdentities } from './build-story-operators';
import { isImpersonation, recurringSpeakers } from './story-npc-aliases';
import { operatorNameInChapter, storyOperatorAliases } from './story-operator-aliases';
import { mergeReaderCatalogue } from './story-reader-catalogue';
import { getAllOperators } from '../../lib/operators/operators';
import { mangaFiles } from '../../lib/story/mangaReader';
import { parseNativeStory, type StoryCue, type StoryFrame, type StoryEpisode, type StoryLine, type StoryPeople, type StoryStats } from '../../lib/story/nativeStory';
import { namedStoryPeople, namedStoryStats } from '../../lib/story/namedSpeakers';
import { estimateMinutes, measureEpisode, tally, type Identity } from '../../lib/story/nativeStoryStats';
import { readerContinuations } from '../../lib/story/readerContinuations';
import { nativeChapterRows, type StoryChapters } from '../../lib/story/storyChapters';
import { getOperatorIconPath, operatorPortraitFile } from '../../lib/operators/operatorIcon';

interface SourcePart {
  cues?: Record<number, StoryCue[]>;
  frames?: Record<number, StoryFrame>; code: string; title: string; tag: string; path: string; picture?: string; text: string; summary?: string;
}

const read = (file: string) => JSON.parse(fs.readFileSync('data/' + file + '.json', 'utf8'));
const write = (file: string, content: unknown) => {
  const target = path.join('public/story-reader', file + '.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(content) + '\n');
};
const clean = (name: string) => name.replace(/[’‘]/g, "'").trim().toLowerCase();
function operatorCast(files: Set<string>) {
  const people = new Map<string, Identity>();
  const operators: Record<string, { name: string; rarity: number }> = read('game-account-map').chars;
  for (const [id, op] of Object.entries(operators)) {
    const icon = files.has(operatorPortraitFile(op)) ? getOperatorIconPath(op) : undefined;
    people.set(clean(op.name), { id, name: op.name, icon });
  }
  return people;
}

// Only disambiguate shortened labels in the chapter whose cast identifies them.
const byChapter: Record<string, Record<string,string>> = {
  act11d0: { Severin: 'Severin Hawthorn' },
  act44side: { Mio: 'Mio (Ato)' },
  act30side: { Enciodes: 'SilverAsh', Enya: 'Pramanix', Arctosz: 'Arctosz Paleroche', Ratatos: 'Ratatos Browntail', Sciurus: 'Sciurus Browntail' },
};

function buildReader() {
  if (fs.existsSync('data/story-manga.json')) mangaFiles(read('story-manga'), write);
  if (fs.existsSync('data/story-chronology.json')) write('chronology', read('story-chronology'));
  const nativeSections: StoryChapters = {};
  if (!fs.existsSync('data/story-reader/index.json')) {
    write('native-sections', nativeSections);
    write('catalogue', null);
    return;
  }
  const { revision, artRevision, ids } = read('story-reader/index');
  const npcs = fs.existsSync('data/story-npcs.json') ? npcArchiveBuilder(read('story-npcs'), revision, artRevision) : undefined;
  const external = { ...read('story-chapters'), entries: read('story-library').entries };
  const paired = fs.existsSync('data/story-reader-library.json') || fs.existsSync('data/story-reader-chapters.json');
  const { entries: library, chapters } = mergeReaderCatalogue(external, paired
    ? { entries: read('story-reader-library').entries, chapters: read('story-reader-chapters').chapters }
    : external, paired ? ids : []);
  const art = read('story-library-art').images;
  const files = new Set<string>(read('assets/public-asset-index').files);
  const people = operatorCast(files);
  const all = tally();
  const nameIndex = storyNameIndex();
  const portraitsFile = 'public/local-story-portraits-v25/manifest.json';
  const portraits = fs.existsSync(portraitsFile)
    ? storyPortraitIndex(JSON.parse(fs.readFileSync(portraitsFile, 'utf8')), artRevision) : undefined;
  const names = new Map<string, Set<string>>();
  const results = new Map<string, StoryStats>();
  const journeys: StoryPeople['journeys'] = {};
  const bySpeaker: StoryPeople['chapters'] = {};
  const episodes = new Map<string, StoryLine[]>();
  for (const { id, title, category, url } of library) {
    if (!ids.includes(id) || !/^[a-z0-9_-]+$/i.test(id)) continue;
    const source: SourcePart[] = read('story-reader/' + id).sections;
    const sections = nativeChapterRows(chapters, id, source);
    // Monthly records and ending texts share their season's title art.
    const season = category === 'rogue' ? /^(rogue_\d+)(?:_|$)/.exec(id)?.[1] : undefined;
    const cover = art[id] ?? (season && art[season]);
    const totals = tally();
    const parts: StoryEpisode[] = [];
    let words = 0;
    // Reader indices can have holes, introductory scenes, duplicate interludes and bonus pages.
    // An ambiguous match is external only. Use the official order within a repeated signature.
    for (const [index, code, name, tag] of sections) {
      const rows = source.filter(s => s.code === code && s.title === name && s.tag === tag);
      const slots = sections.filter(([,c,n,t]) => c === code && n === name && t === tag);
      if (!rows.length || rows.length !== slots.length) continue;
      const row = rows[slots.findIndex(([i]) => i === index)];
      const lines = parseNativeStory(row.text, row.frames, row.cues);
      if (!lines.length) continue;
      const counts = measureEpisode(lines, (name, frame) => {
        if (isImpersonation(id, index, name)) return { name, id: id + '_' + index + '_' + name };
        // The narrator deliberately leaves the final, unframed use of this
        // title open to interpretation. Only the earlier portrait is certain.
        const dragon = id === 'act41side' && index === 0 && name === 'The Red Dragon'
          && actor(frame)?.startsWith('avg_450_necras_1/');
        const canonical = dragon ? 'Necrass' : byChapter[id]?.[name] ?? name;
        const operator = people.get(clean(canonical));
        const speaker = npcs?.identify(id, index, name, frame)
          ?? (operator && operatorNameInChapter(id, operator.name) ? operator : undefined)
          ?? npcs?.canonical(id, name, canonical, frame)
          ?? { name, id: id + '_' + name };
        if (speaker.name !== name) {
          const labels = names.get(speaker.id) ?? new Set<string>();
          labels.add(name);
          names.set(speaker.id, labels);
        }
        return speaker;
      });
      nameIndex.record(id, index, lines);
      portraits?.record(lines);
      npcs?.record({ chapter: id, title, category, recordTitle: category === 'record' ? parts[0]?.title ?? name : undefined }, index, lines);
      words += counts.words;
      totals.merge(counts);
      episodes.set(id + '/' + index, lines);
      const image = row.picture && /^(?:images|backgrounds)\/[a-z0-9_-]+\.png$/.test(row.picture)
        ? 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/' + artRevision + '/assets/dyn/avg/' + row.picture : undefined;
      parts.push({ index, code, title: name, tag, path: row.path, summary: row.summary, art: image ?? (season ? cover : undefined),
        minutes: estimateMinutes(counts.words), cast: counts.cast, pairs: counts.pairs });
    }
    if (paired && parts.length !== source.length) throw Error('Missing readable native sections in ' + id);
    if (!parts.length) continue;
    if (!Object.hasOwn(external.chapters, id)) nativeSections[id] = sections.filter(([index]) => parts.some(p => p.index === index));
    const chapter: StoryStats = { title, url, cover, revision, artRevision, sections: parts, minutes: estimateMinutes(words), ...totals.result() };
    results.set(id, chapter);
    all.merge(chapter);
    for (const person of chapter.cast) {
      (bySpeaker[person.id] ??= []).push(id);
      (journeys[person.id] ??= []).push({ chapter:id, title, category, lines:person.lines, firstLine:person.firstLine,
        recordTitle:category === 'record' ? parts[0].title : undefined,
        firstPart:parts.find(part => part.cast.some(member => member.id === person.id))!.index });
    }
  }
  if (fs.existsSync('data/story-map.json')) readerContinuations(read('story-map'), results);
  write('native-sections', nativeSections);
  write('catalogue', { entries: library, chapters: { ...nativeSections, ...chapters }, completeLibrary: external.completeLibrary === true });
  const peopleFile: StoryPeople = { ...all.result(), chapters: bySpeaker, journeys };
  const archive = npcs?.finish(peopleFile);
  if (archive) fillNpcPortraits(archive, peopleFile, results.values());
  const records = getAllOperators();
  const forms = fs.existsSync('data/operator-forms.json') ? read('operator-forms') : {};
  const operators = operatorIdentities(records, forms, storyOperatorAliases, peopleFile.cast, files);
  mergeStorySpeakers(archive, peopleFile, results, [...operators, ...recurringSpeakers(peopleFile.cast)]);

  // Enrich the final People cast, including operators who speak only under
  // an alias. No biography or global roster is sent to the reader.
  const roster = new Map(records.map(op => [op.internalName, op]));
  for (const member of peopleFile.cast) {
    const spoken = names.get(member.id);
    if (spoken) member.aliases = [...new Set([...(member.aliases ?? []), ...spoken])];
    const op = roster.get(member.id);
    if (!op) continue;
    const { basicInfo, faction, class: role, review } = op;
    const bio = typeof review?.official === 'string' ? review.official.trim() : undefined;
    const snippet = bio && bio.length > 340 ? bio.slice(0, 338).replace(/\s+\S*$/, '') + '…' : bio;
    member.profile = { class: role ?? undefined, race: basicInfo?.Race, origin: basicInfo?.['Place of Birth'],
      faction: faction ?? undefined, snippet };
  }
  nameIndex.finish(peopleFile);
  portraits?.finish(peopleFile, results.values());
  // Keep the original dialogue turns through measurement and alias resolution.
  // Filtering sooner would count A → Guard → B as an exchange between A and B.
  const named = namedStoryPeople(peopleFile);
  if (archive) {
    for (const npc of archive.entries) {
      if (npc.peopleId && !named.journeys[named.redirects?.[npc.peopleId] ?? npc.peopleId]) {
        delete npc.peopleId;
        delete npc.speakerIds;
      }
    }
    write('npcs', archive);
  }
  for (const [id, stats] of results) {
    const chapter = namedStoryStats(stats);
    for (const part of chapter.sections) {
      const path = id + '/' + part.index;
      const lines = episodes.get(path)!;
      const cast = new Set(part.cast.map(member => member.id));
      for (const line of lines) if (line.person && !cast.has(line.person)) delete line.person;
      write(path, lines);
    }
    write(id, chapter);
  }
  write('people', named);
  console.log(episodes.size + ' readable sections, ' + named.cast.length + ' named speakers.');
}
buildReader();
