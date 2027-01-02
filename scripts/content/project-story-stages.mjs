import fs from 'node:fs';
import path from 'node:path';
import { projectStorylines } from './project-storylines.mjs';

const safe = value => typeof value === 'string' && /^[a-z0-9_-]+$/.test(value);
const event = entry => entry?.category === 'side' || entry?.category === 'mini';
const zoneOrder = new Intl.Collator('en', { numeric:true });
const standalone = variant => variant?.kind === 'adverse_environment' &&
  variant.of_stage_id === null && variant.of_stage_code === null && variant.shares_parent_level_file === false;

// H10–14 have only an Adverse Environment stage. They are separate
// operations, unlike challenge variants attached to an ordinary stage.
function standaloneHardStage(stage, variant, seen) {
  if (!standalone(variant) || !standalone(stage.variant) || stage.stage_type !== 'sub' ||
      stage.content?.kind !== 'story' || !Number.isInteger(stage.chapter) ||
      stage.content.id !== 'main_' + stage.chapter || stage.zone?.id !== stage.content.id ||
      seen.get(stage.content.id + '/' + stage.code) !== 1) return false;
  const match = /^H(\d+)-([1-9]\d*)$/.exec(stage.code);
  return match && Number(match[1]) === stage.chapter &&
    stage.id === 'hard_' + match[1].padStart(2, '0') + '-' + match[2].padStart(2, '0');
}

/** Only the browser index creates a destination. Files can outlive a
 * retired stage and a rerun can change the event ID while retaining the
 * original operation ID. Never resolve a stage by its display code alone. */
export function storyStageLinks(index, contents, entries, chapters, readStage, hasGeometry, battles = {}) {
  const library = new Map(entries.map(entry => [entry.id, entry]));
  const operations = new Map(Object.entries(battles).flatMap(([chapter, rows]) =>
    rows.map(([id, code, name]) => [id, { chapter, code, name }])));
  const groups = new Map();
  const seen = new Map();
  for (const { code, contentId } of index) {
    const key = contentId + '/' + code;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const { slug, code, name, variant, stageType, contentId } of index) {
    if ((variant && !standalone(variant)) || !safe(slug) || !/^[a-zA-Z0-9-]+$/.test(code ?? '') || !name ||
        !['main','sub','activity'].includes(stageType) || !Object.hasOwn(contents, contentId)) continue;
    const info = contents[contentId];
    if (info.id !== contentId || !['story','event'].includes(info.kind)) continue;
    const stage = readStage(slug);
    if (!stage?.battle || !safe(stage.id) || stage.code !== code || stage.slug !== slug ||
        stage.name !== name || stage.stage_type !== stageType || stage.content?.id !== info.id ||
        stage.content?.kind !== info.kind || stage.content?.name !== info.name || !stage.zone?.id ||
        !safe(stage.geometryKey) || !hasGeometry(stage.geometryKey)) continue;
    if ((variant || stage.variant) && !standaloneHardStage(stage, variant, seen)) continue;
    const owners = new Set();
    const operation = operations.get(stage.id);
    if (operation && operation.code === code && operation.name === name && library.has(operation.chapter)) {
      owners.add(operation.chapter);
    }
    if (info.kind === 'story') {
      if (library.get(contentId)?.category === 'main') owners.add(contentId);
      const chapter = 'main_' + stage.chapter;
      if (Number.isInteger(stage.chapter) && library.get(chapter)?.category === 'main') owners.add(chapter);
    } else {
      for (const id of [contentId, stage.event?.id, stage.id.split('_')[0]]) {
        if (event(library.get(id))) owners.add(id);
      }
      // These two retired events have completely different original
      // operation, rerun and archive IDs. Their OF-1 and GT-1 stage gates
      // are explicit in the game's story_review_table.
      const legacy = stage.id === 'a001_01' && contentId === 'act13d2' ? '1stact'
        : stage.id === 'a003_01' && contentId === 'act11d7' ? 'act3d0' : undefined;
      if (legacy && library.get(legacy)?.title === info.name &&
          chapters[legacy]?.some(part => part[1] === code && part[2] === name)) owners.add(legacy);
    }
    if (!groups.has(contentId)) groups.set(contentId, { owners:new Set(), rows:[] });
    const group = groups.get(contentId);
    for (const owner of owners) group.owners.add(owner);
    group.rows.push({ stage, direct:!!owners.size });
  }

  const result = {};
  for (const { owners, rows } of groups.values()) {
    if (owners.size !== 1) continue;
    const [chapter] = owners;
    // H15–17 have no chapter field. Require the exact content ID of the
    // regular campaign and the matching hard-operation family.
    const family = chapter === '1stact' ? 'a001_' : chapter === 'act3d0' ? 'a003_'
      : chapter.startsWith('main_') ? 'hard_' + chapter.slice(5).padStart(2, '0') + '-' : null;
    const stages = rows.filter(({ stage, direct }) => direct || (family && stage.id.startsWith(family)))
      .map(row => row.stage).sort((a, b) => zoneOrder.compare(a.zone.id, b.zone.id) ||
        a.order - b.order || zoneOrder.compare(a.code, b.code));
    if (!stages.length || new Set(stages.map(stage => stage.id)).size !== stages.length ||
        new Set(stages.map(stage => stage.slug)).size !== stages.length) continue;
    const counts = new Map();
    for (const { code } of stages) counts.set(code, (counts.get(code) ?? 0) + 1);
    result[chapter] = stages.map(({ code, slug, name }) => counts.get(code) > 1 ? [code, slug, name] : [code, slug]);
  }
  return result;
}

/** The Terminal already offers mode-specific maps, node setup variants
 * and card searches. Keep one link to that page per verified owner. */
export function storyModeChapters(index, contents, entries) {
  const modes = new Map([
    ...['rogue_1','rogue_2','rogue_3','rogue_4','rogue_5'].map(id =>
      [id, ['rogue','integrated_strategies','integrated_strategies']]),
    ...['sandbox_1','sandbox_2'].map(id => [id, ['sandbox','reclamation','reclamation']]),
    ['legion', ['extra','sss','climb_tower']],
  ]);
  return entries.filter(({ id, title, category }) => {
    const expected = modes.get(id), content = contents[id];
    if (!expected || !title || category !== expected[0] || content?.id !== id ||
        content.name !== title || content.kind !== expected[1]) return false;
    return index.some(row => row.contentId === id && row.contentName === title &&
      row.stageType === expected[2] && !row.variant && !row.variantOf && safe(row.slug) && row.name && row.code);
  }).map(entry => entry.id);
}

export function projectStoryStages(root = process.cwd()) {
  const read = (file, fallback) => fs.existsSync(path.join(root, file))
    ? JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) : fallback;
  const index = read('public/stages-index.json', []);
  const contents = read('data/stages-content.json', {});
  const entries = read('data/story-library.json', {}).entries ?? [];
  const links = storyStageLinks(index, contents, entries, read('data/story-chapters.json', {}).chapters ?? {},
    slug => read('data/stages/' + slug + '.json'),
    key => fs.existsSync(path.join(root, 'data/stage-geometry', key + '.json')),
    read('config/story-battle.json', {}).index);
  const modes = storyModeChapters(index, contents, entries);
  const lines = projectStorylines(read('data/story-groups.json', []), entries, contents, index, links);
  const dir = path.join(root, '.cache/story-supplement');
  fs.mkdirSync(dir, { recursive:true });
  for (const [name, data] of [['stage-links',links], ['stage-modes',modes], ['storylines',lines]]) {
    const file = path.join(dir, name + '.json');
    const body = JSON.stringify(data) + '\n';
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== body) fs.writeFileSync(file, body);
  }
  return links;
}
