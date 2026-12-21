/** Integrated Strategies themes the planner offers, in the order the strip shows them.
 *
 * The list comes from the data release (`source/data/is-planner/themes.json` in arkpedia-data),
 * so a new theme needs only its records there, never an app release. The fallback below is the
 * list as of this build: it serves when the release has no list yet or a malformed one.
 * `id` is the community number (Phantom is IS2); the game's topic is `rogue_<id - 1>`. */
export interface Theme {
  id: number;
  name: string;
  short: string;
  art: string;
  /** CSS object-position x for the artwork in a narrow slice, such as `50%`. */
  focus: string;
  /** A theme Global has not run: its records come from the CN tables, in the game's Chinese. */
  cnOnly?: boolean;
}

const art = '/content-art/integrated-strategies/';
// Global IS numbers start with Fungimist. The game's permanent topic IDs start with Phantom.
export const FALLBACK_THEMES: readonly Theme[] = [
  { id: 2, name: 'Phantom & Crimson Solitaire', short: 'Phantom', art: art + 'cg/24_rl01.webp', focus: '41%' },
  { id: 3, name: 'Mizuki & Caerula Arbor', short: 'Mizuki', art: art + 'cg/pic_rogue_2_50.webp', focus: '53%' },
  { id: 4, name: 'Expeditioner’s Jǫklumarkar', short: 'Sami', art: art + 'cg/pic_rogue_3_33.webp', focus: '39%' },
  { id: 5, name: 'Sarkaz’s Furnaceside Fables', short: 'Sarkaz', art: art + 'cg/pic_rogue_4_34.webp', focus: '49%' },
  { id: 6, name: 'Sui’s Garden of Grotesqueries', short: 'Sui', art: art + 'cg/pic_rogue_5_48.webp', focus: '50%' },
];

export const THEMES_FILE = 'is-planner/themes.json';

const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

/** The themes in a release record, or null when it is missing or any entry is unusable.
 *  One bad entry rejects the whole list: a half-applied list would hide a theme silently. */
export function parseThemes(raw: unknown): Theme[] | null {
  const rows = (raw as { themes?: unknown } | null)?.themes;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 20) return null;
  const themes: Theme[] = [];
  for (const row of rows as Record<string, unknown>[]) {
    const { id, name, short, art: image, focus, cnOnly } = row ?? {};
    if (!Number.isInteger(id) || (id as number) < 2 || (id as number) > 99) return null;
    if (!text(name, 80) || !text(short, 40)) return null;
    if (typeof image !== 'string' || !/^\/content-art\/[\w./-]+\.webp$/.test(image) || image.includes('..')) return null;
    if (typeof focus !== 'string' || !/^\d{1,3}%$/.test(focus)) return null;
    if (cnOnly !== undefined && typeof cnOnly !== 'boolean') return null;
    if (themes.some(theme => theme.id === id)) return null;
    themes.push({ id: id as number, name: name as string, short: short as string, art: image, focus, ...(cnOnly && { cnOnly: true }) });
  }
  return themes.sort((a, b) => a.id - b.id);
}

/** The season a link or saved tab asks for, when the list offers it. */
export function themeSeason(value: unknown, themes: readonly Pick<Theme, 'id'>[]) {
  if (typeof value !== 'string' || !/^[1-9]\d?$/.test(value)) return undefined;
  const season = Number(value);
  return themes.some(theme => theme.id === season) ? season : undefined;
}
