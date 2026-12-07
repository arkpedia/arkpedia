#!/usr/bin/env node
/**
 * The story library's new groups from the English game tables (scripts/lib/story-library-from-tables.mjs),
 * after story-chapters: it adds what Timo's catalogue has not given the library -- every night
 * while arknights.timo.beer refuses GitHub's runners, otherwise only a group the reader has not
 * listed yet. Writes data/story-library.json and data/story-chapters.json only when a group is
 * added or one added before changes, so a quiet night writes the same bytes.
 *
 * A main story chapter, side story or vignette added this way opens at its start in Timo's reader,
 * without the chapter popup's sections or a cover: each is reported (published-partial) until
 * Timo's catalogue lists it. A run that cannot read the tables or the library, or whose tables no
 * longer reproduce what Timo published, fails, and the stage keeps yesterday's files.
 *
 *   node scripts/imports/import-story-tables.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { libraryFromTables } from '../lib/story-library-from-tables.mjs';
import { beginStage } from '../lib/quarantine.mjs';

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function operatorRecords(data) {
  const records = new Map();
  for (const folder of fs.readdirSync(data).filter(name => /^operators-\dstar$/.test(name))) {
    for (const file of fs.readdirSync(path.join(data, folder)).filter(name => name.endsWith('.json'))) {
      const record = readJson(path.join(data, folder, file));
      if (record?.internalName) records.set(record.internalName, record);
    }
  }
  return records;
}

export function importStoryTables({ root = process.cwd(), en = process.env.ARKPEDIA_EN || path.join(root, '.cache/upstream/en-gamedata'), now = Date.now() } = {}) {
  const data = path.join(root, 'data');
  const excel = path.join(en, 'en/gamedata/excel');
  const libraryFile = path.join(data, 'story-library.json'), chaptersFile = path.join(data, 'story-chapters.json');
  const library = readJson(libraryFile), chapterFile = readJson(chaptersFile);
  const tables = { review: readJson(path.join(excel, 'story_review_table.json')), characters: readJson(path.join(excel, 'character_table.json')), uniequip: readJson(path.join(excel, 'uniequip_table.json')) };
  const result = libraryFromTables({ entries: library.entries, chapters: chapterFile.chapters }, tables, operatorRecords(data), now);

  const write = (file, value) => {
    const text = `${JSON.stringify(value)}\n`;
    if (fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  };
  write(libraryFile, { ...library, entries: result.entries });
  write(chaptersFile, { ...chapterFile, chapters: result.chapters });

  const report = beginStage(root, 'story-tables');
  for (const entry of result.added.filter(entry => ['main', 'side', 'mini'].includes(entry.category))) {
    report.add({ key: `story-table:${entry.id}`, action: 'published-partial', sourceRef: entry.url,
      reason: `${entry.title} is in the library from the English game tables and opens at its start in Timo's reader; its sections and cover come with Timo's catalogue.` });
  }
  report.commit();
  console.log(`Story library from the tables: ${result.added.length} group(s) added (${result.added.map(entry => entry.id).join(', ') || 'none'}); `
    + `${result.compared - result.mismatched.length} of ${result.compared} published groups reproduced.`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { importStoryTables(); } catch (error) {
    console.error(`import-story-tables: ${error.message}; yesterday's library stays.`);
    process.exitCode = 1;
  }
}
