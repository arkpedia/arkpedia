// Keep the browser and backup files readable by the original build simulator.
// Account snapshots omit repeated parameter names, URL escapes and the empty
// deep-link "piece". The whole account is compressed once, on the server.
export const loadoutKey = 'arkpedia:endfield:loadouts:v1';
export const nameLimit = 40;
export const loadoutLimit = 100;
export const loadoutBytes = 48 * 1024;
const fields = ['operator', 'level', 'potential', 'nodes', 'skills', 'weapon', 'gear', 'essence'];
const slots = (value: string, count: number, pattern: RegExp) => {
  const parts = value.split(',');
  return parts.length <= count && parts.every(part => part === '' || pattern.test(part));
};

// Accept retired and newer game IDs without bundling a second catalogue in the
// account client. These are the only values the build simulator writes.
function validRows(rows: unknown): rows is string[][] {
  if (!Array.isArray(rows)) return false;
  const names = new Set<string>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== fields.length + 1 || row.some(v => typeof v !== 'string')) return false;
    const [name, operator, level, potential, nodes, skills, weapon, gear, essence] = row;
    if (!name || name !== name.trim() || name.length > nameLimit || names.has(name.toLowerCase())) return false;
    names.add(name.toLowerCase());
    if (!/^chr_[a-zA-Z0-9_]{1,48}$/.test(operator) || !/^(?:[1-9]|[1-8]\d|90)$/.test(level)
      || !/^[0-5]$/.test(potential) || !/^[0-4]$/.test(nodes)
      || (skills && !/^(?:[1-9]|1[0-2])(?:,(?:[1-9]|1[0-2])){3}$/.test(skills))
      || (weapon && !/^wpn_[a-zA-Z0-9_]{1,48}~(?:[1-9]|[1-8]\d|90)~[0-5]$/.test(weapon))
      || !slots(gear, 4, /^item_equip_[a-zA-Z0-9_]{1,64}(?:~[0-3]){1,3}$/)
      || !slots(essence, 3, /^[a-zA-Z0-9_]{1,32}~[1-6]$/) || (!weapon && essence)) return false;
  }
  return true;
}

export function fitsLoadouts(rows: string[][]) {
  return rows.length <= loadoutLimit && new TextEncoder().encode(JSON.stringify(rows)).length <= loadoutBytes;
}

export function validCloudLoadouts(input: unknown): input is string[][] {
  return validRows(input) && fitsLoadouts(input);
}

// Validate before projecting. Never truncate an existing library to fit a limit.
// Older, larger collections can still be backed up in full.
export function compactLoadouts(input: unknown): string[][] | null {
  if (!Array.isArray(input)) return null;
  const rows = [];
  for (const pair of input) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[1] !== 'string') return null;
    const params = new URLSearchParams(pair[1]);
    const keys = [...params.keys()];
    if (params.get('piece') || new Set(keys).size !== keys.length || keys.some(key => key !== 'piece' && !fields.includes(key))) return null;
    rows.push([pair[0], ...fields.map(key => params.get(key) ?? '')]);
  }
  return validRows(rows) ? rows : null;
}

export function expandLoadouts(input: unknown) {
  if (!validCloudLoadouts(input)) throw new Error('Invalid Endfield loadouts');
  return input.map(([name, ...values]) => {
    const [operator, level, potential, nodes, skills, weapon, gear, essence] = values;
    const params = new URLSearchParams({ operator, level, potential, nodes, piece: '', skills, weapon, gear, essence });
    return [name, params.toString()];
  });
}
