// The game's storylines use stage-content IDs (often a rerun) while the
// reader has the original story ID. Join through verified stage pages and
// check the title too. Never infer a calendar or parse a rerun number.
export function projectStorylines(groups, entries, contents, index, links) {
  const library = new Map(entries.map(row => [row.id, row]));
  const stages = new Map();
  for (const [id, rows] of Object.entries(links)) {
    for (const [, slug] of rows) stages.set(slug, stages.has(slug) ? null : id);
  }
  const owners = new Map();
  for (const { slug, contentId } of index) {
    if (!stages.has(slug)) continue;
    if (!owners.has(contentId)) owners.set(contentId, new Set());
    owners.get(contentId).add(stages.get(slug));
  }
  function chapter(key, mainline) {
    const candidates = owners.get(key);
    if (candidates && candidates.size !== 1) return;
    // Operational Intelligence has no matching stage pages. It uses the
    // exact same activity ID and display name in the archive and Terminal.
    const row = library.get(candidates ? [...candidates][0] : key);
    const source = Object.hasOwn(contents, key) && contents[key];
    if (!row?.title || !source?.name || source.id !== key || source.kind !== (mainline ? 'story' : 'event')) return;
    if (mainline ? row.category !== 'main' : !['side', 'mini'].includes(row.category)) return;
    const title = mainline ? row.title.replace(/^Chapter \d+: /, '') : row.title;
    if (title.toLowerCase() === source.name.replace(/ - Retrospection$/, '').toLowerCase()) return row.id;
  }
  return groups.flatMap(({ id, label, mainline, contentIds }) => {
    if (!label || !/^(?:act_|ssLine_)\d+$/.test(id) || !contentIds?.length) return [];
    const chapters = contentIds.map(key => chapter(key, mainline));
    if (chapters.some(id => !id) || new Set(chapters).size !== chapters.length) return [];
    return [{ id, label, chapters }];
  });
}
