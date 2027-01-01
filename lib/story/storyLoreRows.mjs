const transcripts = new Set(['dialogue','other','message','guide']);
const groups = {
  is:new Set(['scene','choice','floor','boss','collectible','ending','challenge','guide']),
  ra:new Set(['scene','choice','route','quest','stage','item',...transcripts]),
};
const fields = new Set(['id','title','text','detail','choices','entrance','next']);
const scriptFields = new Set(['id','title','lines','aliases']);
const text = value => typeof value === 'string' && !!value.trim() && value.length <= 8192;
const identifier = id => typeof id === 'string' && /^[a-z0-9][\w-]{0,160}$/i.test(id);
const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));

const tutorials = {
  act3fun:[['act3fun_guide_01_a',19],['act3fun_guide_01_b',5],['act3fun_guide_03',4]],
  act4fun:[...'abcde'].map((letter,i) => ['training_act4fun_01_' + letter, [8,2,6,3,6][i]]),
};

export function validTutorials(data, revision, language) {
  if (!only(data, ['version','revision','language','chapters']) || data.version !== 1 ||
      data.revision !== revision || data.language !== language || !only(data.chapters, Object.keys(tutorials))) return false;
  return Object.entries(tutorials).every(([id, parts]) => {
    const groups = data.chapters[id];
    if (!only(groups,['guide']) || !Array.isArray(groups.guide) || groups.guide.length !== parts.length) return false;
    return parts.every(([key, size],i) => {
      const row = groups.guide[i];
      return only(row, ['id','title','lines']) && row.id === key && text(row.title) && row.title.length <= 256 &&
        Array.isArray(row.lines) && row.lines.length === size && row.lines.every(line =>
          only(line, ['speaker','text','instruction']) && text(line.speaker) && line.speaker.length <= 128 &&
          text(line.text) && (line.instruction === undefined || line.instruction === true));
    });
  });
}

// The longest verified path has 21 nested replies. Never accept an action,
// external target or an executable expression as a field transcript.
function validLines(lines, kind, depth = 0) {
  if (depth > 24 || !Array.isArray(lines) || lines.length > 256 || !depth && !lines.length) return false;
  return lines.every(line => {
    if (only(line, ['text','speaker'])) {
      return text(line.text) && (line.speaker === undefined || kind !== 'message' && text(line.speaker) && line.speaker.length <= 128);
    }
    if (kind === 'guide' || kind === 'boss' || !only(line, ['choices']) || !Array.isArray(line.choices) ||
        !line.choices.length || line.choices.length > 4) return false;
    return line.choices.every(option => only(option, ['label','conditional','lines']) && text(option.label) &&
      (option.conditional === undefined || option.conditional === true) && validLines(option.lines, kind, depth + 1));
  });
}

export function validLore(id, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) return false;
  const is = /^rogue_[0-6]$/.test(id);
  if (!is && !/^(?:act1sandbox|sandbox_[12])$/.test(id)) return false;
  const kinds = is ? groups.is : groups.ra;
  const scripts = new Set();
  for (const [kind, rows] of Object.entries(value)) {
    const transcript = transcripts.has(kind);
    if (!kinds.has(kind) || (kind === 'challenge' && id !== 'rogue_3') ||
        (kind === 'other' && id !== 'sandbox_2') || (is && kind === 'guide' && id !== 'rogue_4') ||
        !Array.isArray(rows) || !rows.length || rows.length > 3000) return false;
    const seen = new Set();
    for (const row of rows) {
      const operation = id === 'rogue_1' && kind === 'boss' && /^ro1_b_[6-9]$/.test(row?.id);
      if (!row || typeof row !== 'object' || Object.keys(row).some(key =>
          !(transcript ? scriptFields : fields).has(key) && !(operation && key === 'lines')) ||
          !identifier(row.id) || seen.has(row.id) || !text(row.title) || row.title.length > 256 ||
          (kind === 'challenge' && (!text(row.detail) || !text(row.text))) ||
          (row.text !== undefined && !text(row.text)) || (row.detail !== undefined && !text(row.detail)) ||
          (row.next !== undefined && (!is || kind !== 'choice' || !identifier(row.next))) ||
          (row.entrance !== undefined && (is || kind !== 'scene' || row.entrance !== true)) ||
          (row.choices !== undefined && (kind !== 'scene' || !Array.isArray(row.choices) || !row.choices.length ||
            !row.choices.every(identifier) || row.choices.length !== new Set(row.choices).size))) return false;
      if (operation && row.lines !== undefined && !validLines(row.lines, kind)) return false;
      if (transcript) {
        if (!validLines(row.lines, kind) || (row.aliases !== undefined &&
            (!Array.isArray(row.aliases) || !row.aliases.length || row.aliases.length > 16))) return false;
        for (const key of [row.id, ...(row.aliases ?? [])]) {
          if (!identifier(key) || scripts.has(key)) return false;
          scripts.add(key);
        }
      }
      seen.add(row.id);
    }
  }
  const scenes = new Set(value.scene?.map(row => row.id));
  const choices = new Set(value.choice?.map(row => row.id));
  return !value.scene?.some(row => row.choices?.some(key => !choices.has(key))) &&
    !value.choice?.some(row => row.next && !scenes.has(row.next));
}

export function validLoreRoutes(id, groups, routes) {
  if (routes === undefined) return true;
  const positions = id === 'act1sandbox' ? [0,4,4] : id === 'sandbox_1' ? [1,3,5,7,7,7,7] : [];
  if (!positions.length || !Array.isArray(routes) || routes.length !== positions.length) return false;
  const parts = new Set(groups.dialogue?.map(row => row.id));
  const used = new Set();
  for (const [index, route] of routes.entries()) {
    if (!only(route, ['id','title','after','parts']) || !identifier(route.id) || used.has(route.id) ||
        !text(route.title) || route.title.length > 256 || route.after !== positions[index] ||
        !Array.isArray(route.parts) || !route.parts.length || !route.parts.every(key => parts.delete(key))) return false;
    used.add(route.id);
  }
  return true;
}
