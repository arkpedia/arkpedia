const { directorySource } = require('./asset-redirect-source.cjs');

const escapeSource = text => text.replace(/[()[\]{}+?*:$\\^|./]/g, '\\$&');
/** One file name as a redirect source: a browser may send a character bare or escaped, and
 *  Next matches the path as it was sent. */
const fileSource = name => [...name].map(char => {
  if (/[A-Za-z0-9_~-]/.test(char)) return char;
  const bytes = [...Buffer.from(char)].map(byte => `%${byte.toString(16).padStart(2, '0').toUpperCase()}`).join('');
  return `(?:${escapeSource(char)}|${bytes})`;
}).join('');
/** One folder's names as few sources as Next allows: it refuses a source over 4,096 characters. */
function fileSources(prefix, names) {
  const sources = [];
  for (const name of names.map(fileSource)) {
    const last = sources.length - 1;
    if (last >= 0 && sources[last].length + name.length < 3_000) sources[last] += `|${name}`;
    else sources.push(name);
  }
  return sources.map(pattern => `${prefix}/:file(${pattern})`);
}

// Single files placed elsewhere precede their directory's redirect, and
// directory overrides precede broad folder redirects. Match a single filename:
// descendants have their own directory identity, never inherit a parent's alias.
function mediaRedirects(maps, pins, folders, template) {
  const output = [];
  for (const repository of ['arkpedia-image-assets', 'arkpedia-skin-assets']) {
    const map = maps[repository]?.[pins[repository]];
    if (!map) continue;
    const rules = [
      ...Object.entries(map.files ?? {}).flatMap(([revision, groups]) => Object.entries(groups).map(([group, names]) => [group, revision, names])),
      ...Object.entries(map.overrides),
    ];
    for (const [group, revision, names] of rules) {
      const destination = template.replace('{repository}', repository).replace('{revision}', revision).replace('{path}', `${group.split('/').map(encodeURIComponent).join('/')}/:file`);
      const aliases = folders[repository].includes(group.split('/')[0]) ? [group] : [];
      if (repository === 'arkpedia-skin-assets') {
        if (group === 'originals' || group.startsWith('originals/')) aliases.push(group.replace(/^originals/, 'skin-originals'));
        if (group === 'variants' || group.startsWith('variants/')) aliases.push(group.replace(/^variants/, 'skin-variants'));
      }
      for (const alias of aliases) {
        const escaped = alias.replace(/[()[\]{}+?*:$\\]/g, '\\$&');
        for (const source of names ? fileSources(`/${escaped}`, names) : [directorySource(escaped, alias)]) output.push({ source, destination, permanent: false });
      }
    }
  }
  return output;
}
module.exports = { mediaRedirects };
