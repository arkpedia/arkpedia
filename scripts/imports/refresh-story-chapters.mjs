// The app's refresh also receives native Integrated Strategies chapters.
// Let the shared importer update the external catalogue, then restore the
// native links and stable section indices, even on a catalogue ID collision.
import fs from 'node:fs';

const library = 'data/story-library.json';
const sections = 'data/story-chapters.json';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const native = fs.existsSync(library) ? read(library).entries.filter(entry =>
  entry.category === 'rogue' && entry.from === 'tables') : [];
const original = native.length ? read(sections).chapters : {};
for (const { id } of native) if (!original[id]?.length) throw Error('Incomplete native IS chapter: ' + id);

await import('./import-story-chapters.mjs');
if (native.length) {
  const catalogue = read(library);
  const chapters = read(sections);
  for (const entry of native) {
    const at = catalogue.entries.findIndex(item => item.id === entry.id);
    if (at >= 0) catalogue.entries[at] = entry;
    else catalogue.entries.splice(catalogue.entries.findLastIndex(item => item.category === 'rogue') + 1, 0, entry);
    chapters.chapters[entry.id] = original[entry.id];
  }
  fs.writeFileSync(library, JSON.stringify(catalogue) + '\n');
  fs.writeFileSync(sections, JSON.stringify(chapters) + '\n');
}
