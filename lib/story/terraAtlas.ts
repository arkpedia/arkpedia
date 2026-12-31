import measurements from './terraSites.json';
import previews from './terraPreviews.json';

// Screen coordinates on story-map/terra.webp (see arkpedia-image-assets,
// sources/story-terra.json). These are reading-group targets on an illustrated
// relief, not surveyed city positions, political borders or a claim about every
// scene. Nomadic cities and a few small nations are offset for legibility.
export const TERRA_WIDTH = 1200;
export const TERRA_HEIGHT = 760;

// Only project points authored on the north-up lattice. The site export
// already contains the yawed mesh outlines, tile positions and emitters.
export const TERRA_YAW = -8 * Math.PI / 180;
export const GROUND_DEPTH = .75;
const cos = Math.cos(TERRA_YAW), sin = Math.sin(TERRA_YAW);
export function terraYaw(x: number, y: number, inverse = false) {
  const dx = x - TERRA_WIDTH / 2, dy = y - TERRA_HEIGHT / 2;
  const s = inverse ? -sin : sin;
  return {
    x: TERRA_WIDTH / 2 + cos * dx - s * dy / GROUND_DEPTH,
    y: TERRA_HEIGHT / 2 + cos * dy + GROUND_DEPTH * s * dx,
  };
}

// Leave space for the 40px-tall country buttons at the 0.9 overview scale.
const wideLabels = {
  sami: { x: 335.36, y: 168 },
  ursus: { x: 629.66, y: 177 },
  chernobog: { x: 680, y: 232 },
  'ursus-yan-border': { x: 755, y: 220 },
  lungmen: { x: 828.79, y: 199.12 },
  sui: { x: 939.11, y: 158.06 },
  yan: { x: 939.11, y: 158.06 },
  higashi: { x: 1015, y: 118 },
  kazimierz: { x: 517.5, y: 215 },
  kjerag: { x: 414, y: 339 },
  columbia: { x: 278.63, y: 366.46 },
  'rhine-lab': { x: 335.67, y: 218.09 },
  bolivar: { x: 170, y: 329 },
  kazdel: { x: 811.47, y: 379.82 },
  leithania: { x: 623.0, y: 278.31 },
  victoria: { x: 536, y: 360 },
  siracusa: { x: 708.14, y: 401.9 },
  laterano: { x: 659.63, y: 497.98 },
  'rim-billiton': { x: 816.77, y: 522.88 },
  siesta: { x: 485.49, y: 550.24 },
  tara: { x: 525, y: 469 },
  minos: { x: 374.96, y: 384.56 },
  sargon: { x: 300.89, y: 572.63 },
  iberia: { x: 628.7, y: 625.93 },
  aegir: { x: 660, y: 719 },
};

export const TERRA_ANCHORS = Object.fromEntries(
  Object.entries(wideLabels).map(([id, { x, y }]) => [id, terraYaw(x, y)]),
);

export const TERRA_LABELS: Record<string, string> = {
  chernobog: 'Chernobog',
  lungmen: 'Lungmen',
  'ursus-yan-border': 'Ursus–Yan border',
  'chernobog-lungmen': 'Chernobog · Lungmen',
  'walk-in-the-dust': 'Sargon · Ursus · Victoria',
  kazimierz: 'Kazimierz',
  leithania: 'Leithanien',
  kazdel: 'Kazdel',
  iberia: 'Iberia',
  sui: 'Yan',
  'rhine-lab': 'Columbia',
  aegir: 'Ægir',
  bolivar: 'Bolívar',
  sargon: 'Sargon',
  columbia: 'Columbia',
  sami: 'Sami',
  siesta: 'Siesta',
  tara: 'Tara',
  'rhodes-island': 'Rhodes Island',
  'infy-icefield': 'Infy Icefield',
  'southern-sea': 'Southern sea',
  'lungmen-outskirts': 'Lungmen outskirts',
  victoria: 'Victoria',
};

// Native English events without a node on the source board. Geographic
// previews link straight to the chapter dialog, with no implied reading order.
export const TERRA_LIBRARY_PLACES: Record<string, string> = {
  act21mini: 'bolivar',
  act50side: 'sargon',
};

// Per-story focus when the setting differs from the board's reading group.
// EN gamedata/excel/stage_table.json (GT-1, CB-ST2, 5-2, 6-1, 6-7, 7-1, 7-4)
// and gamedata/story (2-1, 3-1, act6d5_st01, BB-ST-1). Multi-region stories
// use named labels without coordinates. See also the Terra Wiki pages
// /wiki/{Episode_03/Synopsis,Sal_Viento,Children_of_Ursus/Synopsis,
// A_Walk_in_the_Dust/Synopsis}.
export const TERRA_PLACES: Record<string, string> = {
  main_2: 'lungmen',
  main_3: 'ursus-yan-border',
  main_4: 'chernobog', // The ruined satellite town outside Chernobog.
  main_5: 'lungmen',
  main_6: 'chernobog-lungmen',
  main_7: 'chernobog-lungmen',
  main_15: 'rhodes-island',
  act18d0: 'walk-in-the-dust',
  act5d0: 'lungmen',
  act13mini: 'lungmen',
  act6d5: 'lungmen',
  '1stact': 'kazimierz',
  act18d3: 'iberia',
  act17side: 'iberia',
  act39side: 'iberia',
  act34side: 'aegir',
  act10d5: 'chernobog',
  act33side: 'kazdel',
  act9d0: 'kazdel',
  act43side: 'columbia',
  act36side: 'sami',
  act41side: 'tara',
  act22side: 'tara',
  act8mini: 'rhodes-island',
  act7d5: 'rhodes-island',
  act4d0: 'chernobog',
  act13d0: 'rhodes-island',
  act15d5: 'lungmen',
  act7mini: 'iberia',
  act11mini: 'siesta',
  rogue_3: 'infy-icefield',
};

// A reading group can span several nations. Label the actual miniature
// separately, keeping the source board and its links in their authored order.
const scenePlaces: Record<string, string> = {
  main_3: 'lungmen-outskirts',
  main_6: 'lungmen',
  main_7: 'chernobog',
  act18d0: 'sargon',
  rogue_1: 'victoria',
  act45side: 'victoria',
  rogue_2: 'southern-sea',
};
export function scenePlace(story: string, group: string) {
  return scenePlaces[story] ?? TERRA_LIBRARY_PLACES[story] ?? TERRA_PLACES[story] ?? (story && group === 'rhine-lab' ? 'columbia' : group);
}

// x/y anchor each tile on the atlas. The focus circle encloses its projected
// model vertices (including outlying masts and flags), excluding cast shadows.
// Use that circle only for framing. Moving the tile itself breaks alignment.
export const YAN_SCROLL = 'who-is-real';
export const TERRA_EFFECTS = ['glow', 'water', 'wake', 'mist', 'steam', 'beacon', 'snow', 'fireworks'] as const;
export type TerraEffect = typeof TERRA_EFFECTS[number];
export function closeEffect(kind: TerraEffect) {
  return kind === 'beacon' || kind === 'snow' || kind === 'fireworks';
}
export interface TerraSite {
  key: string; story: string; localOnly: boolean;
  x: number; y: number; size: number;
  // The model origin can lie on the joint between two central hexes.
  // Each support tile retains its own world centre and elevation.
  ground?: {
    x: number; y: number; z: number; cells: [number, number, number][];
    region: string | null; surface: 'land' | 'shore' | 'sea' | 'canal';
  };
  focus: { x: number; y: number; radius: number };
  bounds: number[];
  outline: [number, number][];
  effects: {
    kind: TerraEffect;
    x: number; y: number; width: number; height: number; angle: number; color: string;
  }[];
}

export const LANDMARK_FILL = .88;

// Convert the measured tile to the selection control's 200-unit viewBox.
// The exporter yaws the support cells before foreshortening, then raises
// the whole platform. Its centre differs from the framing circle on towers.
export function landmarkRing({ ground, focus, outline }: TerraSite) {
  if (!ground) return;
  const scale = 100 * LANDMARK_FILL / focus.radius;
  const u = (x: number) => 100 + (x - focus.x) * scale;
  const v = (y: number) => 100 + (y - focus.y) * scale;
  const reach = Math.max(...ground.cells.map(([x, y]) =>
    Math.hypot(x - ground.x, (y - ground.y) / GROUND_DEPTH)));
  // One projected hex extends 6.5 units from its centre to the north tip.
  // Leave a narrow gap between the support perimeter and the inner stroke.
  const radius = (reach + 6.5 / GROUND_DEPTH) * 1.04 * scale;
  return {
    x: u(ground.x), y: v(ground.y + 7 - ground.z), radius,
    // Let the front arc sweep across the upper floors as the centre
    // clears the roof. The projected front lip trails it by half a radius.
    rise: v(ground.y + 7 - ground.z) - v(Math.min(...outline.map(([, y]) => y))) + radius * .23,
    silhouette: outline.map(([x, y]) => u(x) + ',' + v(y)).join(' '),
  };
}

// Keep half-unit crop origins in the transform. Snapping CSS left/top to a
// device pixel before the world camera scales it can move a tower several
// screen pixels away from the same hex on the baked relief.
export function tileTransform({ x, y, size }: Pick<TerraSite, 'x' | 'y' | 'size'>) {
  return `translate(${x - size / 2}px, ${y - size / 2}px)`;
}

// Rebuild with scripts/build/sync-story-terra.ts. Art credits identify the
// source material, which need not be the place where that story happens.
export const TERRA_SITES = measurements as TerraSite[];
export const TERRA_LANDMARKS: Record<string, TerraSite> = Object.fromEntries(TERRA_SITES.map(site => [site.key, site]));
TERRA_LANDMARKS.yan = TERRA_LANDMARKS.sui;
export const TERRA_STORY_SITES: Record<string, string> = Object.fromEntries(TERRA_SITES
  .filter(site => site.key !== 'lungmen' || site.story !== 'main_4').map(site => [site.story, site.key]));

// The first entry names the location or vignette shown by a miniature.
// Further entries are search aliases. The reader's group title and the
// reading order stay independent of the selected scene. Sources are the
// native EN location stamps and section titles, plus the image producer's
// sources/story-terra.json cues. For 16-2 and 16-3 the EN stamp says Bresk.
export const TERRA_SITE_NAMES: Record<string, string[]> = {
  main_2: ['District 5', 'District Five', 'Inspection and Quarantine Zone'],
  main_3: ['Abandoned mine', 'Reunion mining base', 'Ursus–Yan border'],
  main_4: ['Satellite town', 'Satellite city'],
  main_5: ['Lungmen harbor', 'Lungmen harbour'],
  main_6: ['Lungmen lower levels'],
  main_7: ['Core City'],
  main_8: ['Command tower'],
  main_9: ['County Hillock'],
  main_10: ['Londinium', 'Industrial district'],
  main_11: ['Highbury', 'Munitions Factory No. 11', 'Londinium'],
  main_12: ['Glasgow boxing gym', 'Glasgow’s boxing gym', 'Norport Borough', 'Londinium'],
  main_13: ['Spine waystation', 'The Spine', 'Waystation'],
  main_14: ['The Shard', 'Londinium'],
  main_15: ['Landship', 'Rhodes Island landship', 'Flight deck'],
  main_16: ['Bresk', 'Blesk', 'Far North'],
  main_17: ['Zelgrad, Lab Six', 'Zelgrad', 'Lab Six', 'Lab 6'],
  '1stact': ['Dewville'],
  act4d0: ['Destroyer', 'Chernobog outskirts', 'Outskirts of Chernobog'],
  act5d0: ['Ring Expressway', 'Lungmen Ring Expressway', 'Sunset Boulevard', 'Sauin'],
  act6d5: ['Lungmen Park', 'Lunar New Year'],
  act7d5: ["Today's Kitchen", 'Rhodes Island cafeteria', 'Compartment 2'],
  act10d5: ['Peterheim Middle School'],
  act11d0: ['Wolumonde', 'Rathaus'],
  act12d0: ['Acahualla'],
  act13d0: ['Crisscrossing Shadows', 'Rhodes Island Landship', 'Human Resources Department'],
  act13d5: ['Grand Knight Territory', 'Kawalerielki'],
  act15d0: ['Mansfield State Prison'],
  act15d5: ['No Sequel', 'Lungmen Bridge'],
  act17d0: ['Long Spring'],
  act18d0: ['Reefsteep Black Market', 'Reefsteep', 'Ibut', 'Central Sargon'],
  act18d3: ['Sal Viento'],
  act7mini: ['Forgotten Lighthouse', 'North of Iberia', 'Deserted Coastal Town'],
  act8mini: ['Memoria, bridge', 'Memoria', 'Rhodes Island bridge', 'Lungmen to Leithanien', 'Columbian frontier', 'Spes', 'Columbian wastelands'],
  act10mini: ['Green Spark', 'Caladon'],
  act11mini: ['Harmony in Difference', 'Siesta hotel'],
  act13mini: ['Luo Park'],
  act14mini: ['Yishan Temple', 'Moushan Village'],
  act18mini: ['The Gastrell', 'Adhaint an Ghrian', 'Londinium'],
  act19mini: ['Mangshan Town', 'Mangshan market'],
  act20mini: ['The Red Wine Murder', 'Nuova Volsinii', 'Wine cellar'],
  act21mini: ['Coffee plantation', 'Soil Sickness', 'Blackflow', 'The Great Pandemic'],
  act12side: ['Dossoles'],
  act13side: ['Grand Knight Territory', 'Kawalerielki'],
  act14side: ['Mount Karlan', 'Holy mountain'],
  act15side: ['Shangshu'],
  act17side: ['Eye of Iberia', 'Gran Faro', 'Golden flagship'],
  act18side: ['Vyseheim', 'Concert hall'],
  act19side: ['Test Site 359', 'Trimounts outskirts'],
  act20side: ['Zeruertza', 'Great Aquapit'],
  act21side: ['Volsinii', 'Old Volsinii'],
  act22side: ['King Gaeil’s palace', 'Taran camp'],
  act23side: ['Yumen', 'Observation tower'],
  act24side: ['Roka'],
  act25side: ['Trimounts'],
  act26side: ['Sanctilaminium Ambrosii', 'Abbey', 'Monastery'],
  act27side: ['Old Siesta', 'White Volcano', 'White Volcano diner'],
  act28side: ['Davistown', 'Mining basin'],
  act29side: ['Twin Spires', 'Zwillingstürme'],
  act30side: ['Lake Silberneherze', 'Lake Silberneherze Station'],
  act31side: ['Dahuang', 'Dahuang dam'],
  act32side: ['Galería Krysztauowa', 'Dossoles'],
  act34side: ['Milliarium'],
  act35side: ['Menat-Ha’mait'],
  act36side: ['Sami camp', 'Jungle Detox Stew', 'Kebab & Prophecy'],
  act37side: ['Palace of Westhaleg', 'Westhaleg', 'Londinium'],
  act38side: ['Nuova Volsinii', 'Carnevale'],
  act39side: ['Iberian Salt Flat', 'Cuna de Nene', 'Saltship'],
  act40side: ['Baizao', 'Yu’s restaurant'],
  act41side: ['Na Saoirsí', 'Samhain', 'Red Dragon’s Lair'],
  act42side: ['Shrine of Nurtury'],
  act43side: ['Wrankwood', 'Wrankwood studio', 'Film set'],
  act44side: ['Mitsukue', 'Jinda'],
  act46side: ['Karlan Pass'],
  act47side: ['Propeller Paradise', 'Air Expo Columbia'],
  act48side: ['Delphi Canal', 'Athenius'],
  act49side: ['Sky Mirror Pavilion'],
  act50side: ['Houei', 'Gyorin', 'Sandstorm Rising'],
  act51side: ['Katorga Raion'],
  rogue_1: ['Crimson castle', 'Calais-Blason'],
  rogue_2: ['Caerula Arbor', 'Southern sea'],
  act45side: ['Castle of Dreams', 'Victorian forest'],
  rogue_3: ['Stargate', 'North Pole', 'Infy Icefield', 'Polar threshold', 'Joklumarkar', 'Jøklumarkar'],
};

export function terraSearchKey(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/['’\u0300-\u036f]/g, '').replace(/æ/g, 'ae')
    .replace(/[-.,\s]+/g, ' ').trim();
}

/** Only silhouettes printed on the relief respond to clicks on the base
 * image. Local models have their own controls after their tile decodes. */
export function nearestLandmark(x: number, y: number, reach = Infinity) {
  let best: string | undefined;
  for (const { key, focus, localOnly, outline } of TERRA_SITES) {
    if (localOnly) continue;
    const distance = Math.hypot(x - focus.x, y - focus.y);
    if (distance >= reach || distance > focus.radius + .02) continue;
    // The enclosing circles of neighbouring sites can overlap. Their
    // measured convex outlines are disjoint, including on the outer tiles.
    if (outline.every(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length];
      return (bx - ax) * (y - ay) >= (by - ay) * (x - ax);
    })) { best = key; reach = distance; }
  }
  return best;
}

// Both layouts have their own clear spaces. Swap them together with the
// regional miniatures. Moving individual labels across the map can run a
// name straight over a building between the two positions.
const closeLabels: Record<string, number[]> = previews.labels;
export const COMPACT_PINS = new Set<string>(previews.compact);

export function countryLabel(id: string, regional: boolean) {
  // Leave the waterfront clear for its story title. The small junction
  // between the lower levels and District 5 names the city as a whole.
  if (regional && id === 'lungmen') return terraYaw(778.61, 219.58);
  const close = regional && closeLabels[id === 'yan' ? 'sui' : id];
  return close ? { x: close[0], y: close[1] } : TERRA_ANCHORS[id];
}
