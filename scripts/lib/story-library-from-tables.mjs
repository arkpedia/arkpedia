/**
 * The story library's missing groups, from the English game tables, while Timo's catalogue cannot be
 * read (arknights.timo.beer answers GitHub's runners with HTTP 403 since 2026-11-14).
 *
 * Timo builds its catalogue from the same tables -- story_review_table, uniequip_table and the
 * operators -- so this hands timoLibrary (the reader's own rules, scripts/lib/timo-library.mjs) a
 * catalogue made of those tables, and keeps what it says only where the published library has
 * nothing:
 *
 *   - a main story chapter, side story or vignette, once its review group's startTime has passed,
 *     linked to the start of the chapter in Timo's reader with no sections: the reader adds opening
 *     videos and battle scenes the tables do not have, which move its section numbers (14 of 18
 *     main chapters and 23 of 52 side stories differ, measured 2026-12-07), so a section link would
 *     open the wrong part;
 *   - an operator record or module story, with its one section: those match the published library
 *     exactly (372 of 372 records, 481 of 481 modules), titles included;
 *
 * both only for an operator Arkpedia has a released Global record for. Timo's library leaves out
 * operators the game marks isNotObtainable (the 0 of 853 published records and modules), and so
 * does this. Integrated Strategies, Reclamation Algorithm and the side content are Timo's own
 * curation and are never added here.
 *
 * Nothing published is changed or removed. Each added entry carries `from: 'tables'`, so the
 * next run (which reads the library back from arkpedia-data) recomputes those instead of taking
 * them for Timo's, and Timo's catalogue replaces them the day it can be read again.
 */
import { timoLibrary } from './timo-library.mjs';

/** Timo's names that the operator table does not give: the base Amiya is named for her class,
 *  because her other forms (char_patch_table) share her name. */
const TIMO_NAMES = { char_002_amiya: 'Amiya (Caster)' };
const ORDER = ['main', 'side', 'mini', 'rogue', 'sandbox', 'extra', 'record', 'module'];
const ADDED = new Set(['main', 'side', 'mini', 'record', 'module']);
const ID = /^[a-zA-Z0-9_-]{1,80}$/;
const DAY = 86_400_000;

/** The reader's order (timoLibrary's sort): category, then main chapters by number and records
 *  and modules by title; everything else keeps its place. */
export function compareEntries(a, b) {
  return ORDER.indexOf(a.category) - ORDER.indexOf(b.category)
    || (a.category === 'main' && b.category === 'main' ? Number(a.id.slice(5)) - Number(b.id.slice(5))
      : ['record', 'module'].includes(a.category) && a.category === b.category ? a.title.localeCompare(b.title) : 0);
}

/** Whether an operator record is on Global by `now`. Conservative: an exact releaseAt, or a
 *  release date two days past (lib/operators/operatorAvailability.ts's operatorRelease waits for the
 *  UTC-7 day to end); an estimate, a future flag or no date at all is not released. */
export function releasedOnGlobal(record, now) {
  if (!record || record.isFuture === true || record.releaseEstimate) return false;
  if (typeof record.releaseAt === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(record.releaseAt)) {
    const at = Date.parse(record.releaseAt);
    if (Number.isFinite(at)) return at <= now;
  }
  const match = String(record.characterInfo?.['Release Date'] ?? '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  return !!match && Date.UTC(+match[1], +match[2] - 1, +match[3]) + 2 * DAY <= now;
}

function checkTables({ review, characters, uniequip }) {
  const groups = Object.values(review ?? {});
  if (groups.length < 100 || ['MAINLINE', 'ACTIVITY', 'MINI_ACTIVITY'].some(type => !groups.some(group => group?.entryType === type))) throw new Error('The English story_review_table is incomplete.');
  if (Object.keys(characters ?? {}).filter(id => id.startsWith('char_')).length < 300) throw new Error('The English character_table is incomplete.');
  if (Object.keys(uniequip?.equipDict ?? {}).length < 300 || !uniequip?.charEquip) throw new Error('The English uniequip_table is incomplete.');
}

/**
 * The library with the tables' missing groups added.
 *   library:   { entries, chapters } as published (data/story-library.json, data/story-chapters.json)
 *   tables:    { review, characters, uniequip }, the English excel tables
 *   operators: Map of internalName -> Arkpedia operator record
 * Answers { entries, chapters, added, mismatched, compared }. Throws when an input is incomplete, or
 * when the tables no longer reproduce what Timo published (its rules changed): yesterday's stays.
 */
export function libraryFromTables(library, tables, operators, now) {
  if ((library.entries ?? []).length < 400) throw new Error('No complete story library exists to add to.');
  checkTables(tables);
  const { review, characters, uniequip } = tables;
  const ops = Object.fromEntries(Object.entries(characters).filter(([id, character]) => id.startsWith('char_') && !character?.isNotObtainable)
    .map(([id, character]) => [id, [TIMO_NAMES[id] ?? character.name, character.appellation]]));
  const built = timoLibrary({ review, ops, equip: { charEquip: uniequip.charEquip, equipDict: uniequip.equipDict } });

  // Recompute only categories managed here. Native IS scripts have their own section order.
  const fromTables = new Set(library.entries.filter(entry => entry.from === 'tables' && ADDED.has(entry.category)).map(entry => entry.id));
  const entries = library.entries.filter(entry => !fromTables.has(entry.id));
  const chapters = Object.fromEntries(Object.entries(library.chapters ?? {}).filter(([id]) => !fromTables.has(id)));
  const published = new Map(entries.map(entry => [entry.id, entry]));

  // The guard: where Timo published a group, the tables must say what it said.
  let compared = 0;
  const mismatched = [];
  for (const entry of built.entries) {
    const timo = published.get(entry.id);
    if (!timo || !ADDED.has(entry.category)) continue;
    compared++;
    const sections = ['record', 'module'].includes(entry.category) && JSON.stringify(chapters[entry.id] ?? []) !== JSON.stringify(built.chapters[entry.id] ?? []);
    if (timo.title !== entry.title || timo.url !== entry.url || timo.category !== entry.category || sections) mismatched.push(entry.id);
  }
  if (compared < 400 || mismatched.length > compared * 0.02) {
    throw new Error(`The tables reproduce Timo's library for only ${compared - mismatched.length} of ${compared} groups (for example ${mismatched.slice(0, 5).join(', ')}); its rules have changed.`);
  }

  const characterOf = Object.fromEntries(Object.keys(characters).filter(id => id.startsWith('char_')).map(id => [id.split('_').slice(2).join('_'), id]));
  const operatorOf = entry => entry.category === 'module' ? uniequip.equipDict[entry.id]?.charId : characterOf[/^story_(.+)_set_\d+$/.exec(entry.id)?.[1]];
  const added = [];
  for (const entry of built.entries) {
    if (published.has(entry.id) || !ADDED.has(entry.category) || !ID.test(entry.id)) continue;
    const group = review[entry.id];
    if (['main', 'side', 'mini'].includes(entry.category)) {
      const type = { main: 'MAINLINE', side: 'ACTIVITY', mini: 'MINI_ACTIVITY' }[entry.category];
      if (group?.entryType !== type || !(group.startTime > 0 && group.startTime * 1000 <= now)) continue;
      added.push({ ...entry, from: 'tables' });
    } else {
      if (entry.category === 'record' && group?.entryType !== 'NONE') continue;
      const operator = operatorOf(entry);
      if (!ops[operator] || !releasedOnGlobal(operators.get(operator), now) || !built.chapters[entry.id]?.length) continue;
      added.push({ ...entry, from: 'tables' });
      chapters[entry.id] = built.chapters[entry.id];
    }
  }
  // Each in its place in the reader's order; what was published keeps its own.
  for (const entry of added) {
    const at = entries.findIndex(other => compareEntries(other, entry) > 0);
    entries.splice(at < 0 ? entries.length : at, 0, entry);
  }
  return { entries, chapters, added, mismatched, compared };
}
