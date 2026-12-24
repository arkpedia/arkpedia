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
  /** Some in-game entry backgrounds ship as two halves with a separate character. */
  rightArt?: string;
  foreground?: string;
  noticeUrl?: string;
  sourceUrl?: string;
  /** CSS object-position x for the artwork in a narrow slice, such as `50%`. */
  focus: string;
  /** A theme Global has not run: its records come from the CN tables, in the game's Chinese. */
  cnOnly?: boolean;
}

// Old releases used ending CGs in the season strip. Substitute the launch artwork
// even when reading those records, and keep unknown seasons text-only until safe.
const entry = (topic: number, file = 'bg') =>
  `/content-art/integrated-strategies/topics/rogue_${topic}_update/entrykeyvisuals/rogue_kv_default/${file}.webp`;
// Global IS numbers start with Fungimist. The game's permanent topic IDs start with Phantom.
export const FALLBACK_THEMES: readonly Theme[] = [
  { id: 2, name: 'Phantom & Crimson Solitaire', short: 'Phantom', art: '/content-art/integrated-strategies/topics/rogue_1/modecommon/bg/rg1_mode_bg1.webp',
    rightArt: '/content-art/integrated-strategies/topics/rogue_1/modecommon/bg/rg1_mode_bg2.webp', focus: '47%' },
  { id: 3, name: 'Mizuki & Caerula Arbor', short: 'Mizuki', art: entry(2, 'rg2_home_bg1'),
    rightArt: entry(2, 'rg2_home_bg2'), foreground: entry(2, 'rg2_home_role'), focus: '50%' },
  { id: 4, name: 'Expeditioner’s Jǫklumarkar', short: 'Sami', art: entry(3, 'rl3_home_kv_1_2'), focus: '48%' },
  { id: 5, name: 'Sarkaz’s Furnaceside Fables', short: 'Sarkaz', art: entry(4), focus: '50%' },
  { id: 6, name: 'Sui’s Garden of Grotesqueries', short: 'Sui', art: entry(5), focus: '47%' },
  { id: 7, name: 'The Black Flow of the Drowning Seekers', short: 'Black Flow', art: entry(6), focus: '50%' },
];

export const THEMES_FILE = 'is-planner/themes.json';

const validArt = (image: unknown): image is string =>
  typeof image === 'string' && /^\/content-art\/[\w./-]+\.webp$/.test(image) && !image.includes('..');
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

/** The themes in a release record, or null when it is missing or any entry is unusable.
 *  One bad entry rejects the whole list: a half-applied list would hide a theme silently. */
export function parseThemes(raw: unknown): Theme[] | null {
  const rows = (raw as { themes?: unknown } | null)?.themes;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 20) return null;
  const themes: Theme[] = [];
  for (const row of rows as Record<string, unknown>[]) {
    const { id, name, short, art: image, rightArt, foreground, focus, cnOnly, noticeUrl, sourceUrl } = row ?? {};
    if (!Number.isInteger(id) || (id as number) < 1 || (id as number) > 99) return null;
    if (!text(name, 80) || !text(short, 40)) return null;
    if (!validArt(image) || (rightArt !== undefined && !validArt(rightArt)) || (foreground !== undefined && !validArt(foreground))) return null;
    if (typeof focus !== 'string' || !/^\d{1,3}%$/.test(focus)) return null;
    if (cnOnly !== undefined && typeof cnOnly !== 'boolean') return null;
    if (themes.some(theme => theme.id === id)) return null;
    const fallback = FALLBACK_THEMES.find(theme => theme.id === id);
    const legacy = [image, rightArt, foreground].some(path => typeof path === 'string' && /\/cg\//i.test(path));
    const banner = legacy
      ? { art: fallback?.art ?? '', focus: fallback?.focus ?? '50%',
        rightArt: fallback?.rightArt, foreground: fallback?.foreground }
      : { art: image, focus, rightArt, foreground };
    themes.push({ id: id as number, name: name as string, short: short as string, art: banner.art, focus: banner.focus,
      ...(banner.rightArt && { rightArt: banner.rightArt }), ...(banner.foreground && { foreground: banner.foreground }),
      ...(typeof noticeUrl === 'string' && noticeUrl.startsWith('https://') && { noticeUrl }),
      ...(typeof sourceUrl === 'string' && sourceUrl.startsWith('https://') && { sourceUrl }),
      ...(cnOnly && { cnOnly: true }) });
  }
  return themes.sort((a, b) => a.id - b.id);
}

/** The season a link asks for, when the list offers it. */
export function themeSeason(value: unknown, themes: readonly Pick<Theme, 'id'>[]) {
  if (typeof value !== 'string' || !/^[1-9]\d?$/.test(value)) return undefined;
  const season = Number(value);
  return themes.some(theme => theme.id === season) ? season : undefined;
}
