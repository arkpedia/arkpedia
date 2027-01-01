// The companion has no episode addresses of its own. The only native
// routes it may name are the 108 existing Il Siracusano solo actions.
export const writingSections = {
  act13d5: { news: 15 },
  act13side: { news: 18, diaries: 4, commissions: 36, representatives: 9 },
  act17side: { logs: 172, landmarks: 26, encounters: 153, notices: 23 },
  act21side: { profiles: 10, solos: 49, locations: 29, possessions: 10, evidence: 12, reviews: 50 },
  act25side: { reports: 12, facilities: 4 },
  act42side: { orders: 12, firearms: 4, workshop: 5 },
  main_14: { recordings: 5, hidden: 1, squads: 3, fronts: 4, objectives: 11, incidents: 28, dispatches: 30 },
  main_17: { clues: 19, terminal: 3 },
};

const text = value => typeof value === 'string' && !!value.trim() && value.length <= 8192;
const identifier = value => typeof value === 'string' && /^\w{1,100}$/.test(value);
const copy = new Set(['title', 'subtitle', 'condition', 'prestige', 'text', 'success', 'failure', 'outcome']);
const option = new Set(['id', 'title', 'text', 'success', 'failure']);
const link = new Set(['part', 'path', 'caption']);
const keys = (value, allowed) => !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => allowed.has(key));
const fields = new Set(['id', 'after', 'options', 'links', ...copy]);
const list = rows => Array.isArray(rows) && rows.length > 0 && rows.length <= 32;

export function validWritingGroups(id, groups) {
  if (!Object.hasOwn(writingSections, id) || !groups || typeof groups !== 'object') return false;
  const expected = writingSections[id];
  if (Object.keys(groups).join() !== Object.keys(expected).join()) return false;
  const addresses = new Set();
  const paths = new Set();
  for (const [kind, count] of Object.entries(expected)) {
    const rows = groups[kind];
    if (!Array.isArray(rows) || rows.length !== count) return false;
    const seen = new Set();
    for (const entry of rows) {
      if (!keys(entry, fields) || !identifier(entry.id) || seen.has(entry.id) || !text(entry.text) ||
          Object.entries(entry).some(([field, value]) => copy.has(field) && !text(value))) return false;
      seen.add(entry.id);
      if (entry.after !== undefined && (typeof entry.after !== 'string' || !/^[A-Z0-9]+(?:-[A-Z0-9]+){1,4}$/.test(entry.after))) return false;
      if (entry.options !== undefined && (!['incidents', 'encounters'].includes(kind) || !list(entry.options) ||
          entry.options.some(row => !keys(row, option) || !identifier(row.id) || !text(row.title) || !text(row.text) ||
            !Object.values(row).every(text)))) return false;
      if (entry.links === undefined) continue;
      if (kind !== 'solos' || !list(entry.links)) return false;
      for (const route of entry.links) {
        if (!keys(route, link) || !text(route.caption) || !Number.isSafeInteger(route.part) ||
            route.part < 25 || route.part > 132 || addresses.has(route.part) || !text(route.path) || paths.has(route.path) ||
            !/^activities\/act21side\/task\/text_[a-z0-9_]+$/.test(route.path)) return false;
        addresses.add(route.part);
        paths.add(route.path);
      }
    }
  }
  return id !== 'act21side' || addresses.size === 108;
}
