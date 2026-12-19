/* global ARKPEDIA_COMPILED_PUBLIC_ASSETS */
// Node tools and the content exporter use the original flat index. Next embeds
// just this grouped representation, so cold Workers never split every path or
// carry the same directory prefix thousands of times.
function groupByFolder({ files, hashes }) {
  const folders = new Map();
  for (const file of files) {
    const split = file.lastIndexOf('/');
    const folder = split < 0 ? '' : file.slice(0, split);
    const names = folders.get(folder) ?? [];
    names.push(file.slice(split + 1));
    folders.set(folder, names);
  }
  return { folders: [...folders], hashes };
}

module.exports = typeof ARKPEDIA_COMPILED_PUBLIC_ASSETS === 'undefined'
  ? groupByFolder(require('../../data/assets/public-asset-index.json'))
  : JSON.parse(ARKPEDIA_COMPILED_PUBLIC_ASSETS);
