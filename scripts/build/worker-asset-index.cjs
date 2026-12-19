// Only the Worker bundle needs a compact index. The file on disk and the
// publicAssets.ts reader are shared with the data importer and stay unchanged.
module.exports = function workerAssetIndex(source) {
  const { files, hashes } = JSON.parse(source);
  const groups = [];
  for (const file of files) {
    const split = file.lastIndexOf('/') + 1;
    const prefix = file.slice(0, split);
    // Group adjacent paths only. A parent folder may occur on both sides of
    // a subfolder, and the importer relies on the original listing order.
    if (groups.at(-1)?.[0] !== prefix) groups.push([prefix, []]);
    groups.at(-1)[1].push(file.slice(split));
  }
  const packed = JSON.stringify({ groups, hashes });
  return `
    const { groups, hashes } = JSON.parse(${JSON.stringify(packed)});
    const files = [];
    for (const [prefix, names] of groups) {
      for (const name of names) files.push(prefix + name);
    }
    module.exports = { files, hashes };
  `;
};
