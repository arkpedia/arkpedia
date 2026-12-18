import { SKILL_KINDS } from '@/lib/tier-list/endfieldPreview';
import type { BuildData, BuildSkill } from './build';
import { versionPath, versionSlug, type Highlight, type Patch } from './versions';
import { skportTools } from './skport';
import type albums from '@/data/endfield-albums.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { archiveSections, sectionKeys, type Artwork, type Section } from './archive';
import { bannersOnly, readCalendar, type Calendar, type Face } from './calendar';
import { facesOf, operatorsOf, storyPath, type Catalogue } from './catalogue';
import { cleanNews, type NewsPost } from './news';
import { operatorPath, operatorSlug, summary, type Operator, type OperatorSummary } from './operators';
import { actorPack, operatorPageRecord, type Captions, type OperatorRecord, type TranslationPack } from './records';
import { profileOf, weaponsOf, type OperatorProfile, type Reference, type Weapon } from './reference';

/*
 * What each page of Arkpedia Endfield is drawn from. The pages are in two places while they move
 * (docs/features/endfield.md): the static export reads the snapshot it is built with (./files.ts),
 * and the main app reads the published data release (lib/edition/endfieldPages.ts). Both give their
 * records here, so a page cannot say one thing on one site and another on the other.
 *
 * An address in these props is the edition's own ("/operators/ardelia"); the component that links
 * it puts it where the page is (./siteHref.ts).
 */
export interface PageRecords {
  /** A record of data/, or null where this release has none. */
  read<T>(file: string): Promise<T | null>;
  /** Whether a picture is there to show. */
  art(): Promise<(path: string) => boolean>;
}
/** Null: the release has nothing to draw the page from. */
export type PageBuilder<P, Q = unknown> = (records: PageRecords, params: Q) => Promise<P | null>;

async function required<T>(records: PageRecords, file: string): Promise<T> {
  const value = await records.read<T>(file);
  if (value === null) throw new Error(`The data release has no ${file}`);
  return value;
}
const catalogueOf = (records: PageRecords) => required<Catalogue>(records, 'endfield-tier-list.json');
const albumsOf = (records: PageRecords) => required<typeof albums>(records, 'endfield-albums.json');
const referenceOf = (records: PageRecords) => records.read<Reference>('endfield-reference.json');
const newsOf = async (records: PageRecords) => cleanNews((await records.read<{ posts: NewsPost[] }>('endfield-news.json'))?.posts ?? []);
/** Null before the importer's first endfield-events run: the pages then wait for the live copy. */
const eventsOf = async (records: PageRecords) => readCalendar(await records.read('endfield-events.json'));

/** data/endfield-operators: an archive per operator. */
export const ARCHIVES = 'endfield-operators';
/** An operator's archive. A new operator is on the roster before the importer has theirs. */
async function archiveOf(records: PageRecords, id: string): Promise<OperatorRecord | null> {
  if (!/^chr_[a-z0-9_]+$/i.test(id)) throw new Error(`Invalid operator id ${id}`);
  const record = await records.read<OperatorRecord>(`${ARCHIVES}/${id}.json`);
  if (record && record.id !== id) throw new Error(`Mismatched archive for ${id}`);
  return record;
}

/** A new album's cover is its YouTube thumbnail until the image repository has the square one. */
const featuredAlbums = (list: typeof albums) => list.map(({ albumId, albumName, coverFilename, coverUrl }) => ({
  name: albumName, href: `/music/discover?facet=album%3A${encodeURIComponent(albumId)}`, type: 'Music',
  image: coverFilename ? encodeAssetPath(`/album-covers/${coverFilename}`) : coverUrl,
})).reverse();

export interface HomeProps {
  news: NewsPost[];
  calendar: Calendar | null;
  faces: Record<string, Face>;
  patches: Catalogue['patches'];
  version: string;
  music: { name: string; href: string; image: string }[];
  archive: { section: Section; name: string; image: string; href: string }[];
}
export const homeData: PageBuilder<HomeProps> = async records => {
  const [catalogue, list, news, events] = await Promise.all([catalogueOf(records), albumsOf(records), newsOf(records), eventsOf(records)]);
  return {
    news: news.slice(0, 3), calendar: bannersOnly(events), faces: facesOf(operatorsOf(catalogue)),
    patches: [...catalogue.patches].reverse(), version: catalogue.dataVersion,
    music: featuredAlbums(list).slice(0, 3),
    archive: (['stories', 'maps', 'bosses', 'gamemodes'] as const).map(section => ({
      section, name: section === 'maps' ? 'Interactive map' : archiveSections[section],
      image: encodeAssetPath(catalogue[section][0].image), href: `/archive?section=${section}`,
    })),
  };
};

// The official walkthrough is optional. The tools still work when the post leaves the feed.
export interface SkportProps { walkthrough: NewsPost | null }
export const skportData: PageBuilder<SkportProps> = async records => ({
  walkthrough: (await newsOf(records)).find(post => post.id === '3836') ?? null,
});

export interface NewsProps { posts: NewsPost[] }
export const newsData: PageBuilder<NewsProps> = async records => ({ posts: await newsOf(records) });

export interface CalendarProps { calendar: Calendar | null; faces: Record<string, Face>; weapons: Record<string, { name: string; image: string }> }
export const calendarData: PageBuilder<CalendarProps> = async records => {
  const [catalogue, reference, calendar] = await Promise.all([catalogueOf(records), referenceOf(records), eventsOf(records)]);
  return { calendar, faces: facesOf(operatorsOf(catalogue)),
    weapons: Object.fromEntries(weaponsOf(reference).map(({ id, name, image }) => [id, { name, image }])) };
};

export interface ArchiveProps { sections: Record<Section, Artwork[]> }
export const archiveData: PageBuilder<ArchiveProps> = async records => {
  const catalogue = await catalogueOf(records);
  const operators = new Map(catalogue.operators.map(op => [op.id, op.name]));
  const sections = {} as ArchiveProps['sections'];
  for (const section of sectionKeys) {
    sections[section] = catalogue[section].map(item => {
      const operator = 'operatorId' in item ? operators.get(item.operatorId) : null;
      return { ...item, image: encodeAssetPath(item.image), ...(operator && { operator }) };
    });
  }
  sections.patches.reverse();
  return { sections };
};

async function summaries(records: PageRecords) {
  const [catalogue, reference] = await Promise.all([catalogueOf(records), referenceOf(records)]);
  return { operators: operatorsOf(catalogue).map(op => summary(op, reference?.operators[op.id])), weapons: weaponsOf(reference) };
}

type BuildRecord = BuildData & { skillRanks?: Record<string, Pick<BuildSkill, 'metrics' | 'ranks'>> };
const buildRecord = (records: PageRecords) => records.read<BuildRecord>('endfield-builds.json');
export type Equipment = Pick<BuildData, 'gear' | 'sets'>;
export const gearData: PageBuilder<Equipment> = async records => {
  const data = await buildRecord(records);
  return data ? { gear: data.gear, sets: data.sets } : null;
};

export interface OperatorBuildProps {
  data: BuildData;
  operators: (Pick<OperatorSummary, 'id' | 'name' | 'image' | 'type' | 'rarity' | 'element' | 'profession'> & {
    skills: BuildSkill[];
  })[];
  weapons: Pick<Weapon, 'id' | 'name' | 'type' | 'image' | 'rarity' | 'maxLevel'>[];
}
export const operatorBuildData: PageBuilder<OperatorBuildProps> = async records => {
  const [build, catalogue, reference, has] = await Promise.all([
    buildRecord(records), catalogueOf(records), referenceOf(records), records.art(),
  ]);
  if (!build) return null;
  const { skillRanks, ...data } = build;
  const operators = operatorsOf(catalogue).filter(op => data.operators[op.id]).map(({ id, name, image, rarity, details }) => {
    const skills = SKILL_KINDS.map(kind => {
      const skill = details.skills.find(s => s.kind === kind)!;
      const rows = skillRanks?.[skill.id] ?? { metrics: [], ranks: [] };
      return { id: skill.id, kind, name: skill.name, icon: has(`/endfield/skill/${skill.id}.webp`), ...rows };
    });
    return { id, name, image, rarity, type: data.operators[id].weaponType, element: details.element, profession: details.profession, skills };
  });
  const weapons = weaponsOf(reference).filter(w => data.weapons[w.id]).map(({ id, name, image, type, rarity, maxLevel }) =>
    ({ id, name, image, type, rarity, maxLevel }));
  return operators.length ? { data, operators, weapons } : null;
};

export interface OperatorsProps { operators: OperatorSummary[] }
export const operatorsData: PageBuilder<OperatorsProps> = async records => ({ operators: (await summaries(records)).operators });

export interface WeaponsProps { weapons: Weapon[] }
export const weaponsData: PageBuilder<WeaponsProps> = async records => {
  const weapons = weaponsOf(await referenceOf(records));
  return weapons.length ? { weapons } : null;
};

export interface WeaponOperatorsProps { weapons: Weapon[]; operators: OperatorSummary[] }
export const weaponOperatorsData: PageBuilder<WeaponOperatorsProps> = async records => {
  const { weapons, operators } = await summaries(records);
  return weapons.length ? { weapons, operators } : null;
};

export interface OperatorProps {
  operator: Operator;
  profile: OperatorProfile | null;
  record: OperatorRecord | null;
  story: string | null;
  directory: Pick<Operator, 'name' | 'image'>[];
  /** The skills whose game icon is there to show. */
  icons: string[];
}
export const operatorSlugs = async (records: PageRecords) => operatorsOf(await catalogueOf(records)).map(op => operatorSlug(op.name));
export const operatorData: PageBuilder<OperatorProps, string> = async (records, slug) => {
  const catalogue = await catalogueOf(records);
  const operators = operatorsOf(catalogue);
  const operator = operators.find(op => operatorSlug(op.name) === slug);
  if (!operator) return null;
  const [reference, record, has] = await Promise.all([referenceOf(records), archiveOf(records, operator.id), records.art()]);
  const story = catalogue.characterStories.find(entry => entry.operatorId === operator.id);
  return {
    operator, profile: profileOf(reference, operator.id, has), record: record && operatorPageRecord(record),
    directory: operators.map(({ name, image }) => ({ name, image })), story: story ? storyPath(story.id) : null,
    icons: operator.details.skills.map(({ id }) => id).filter(id => has(`/endfield/skill/${id}.webp`)),
  };
};

export const captionLocales = { jp: 'JP', kr: 'KR', cn: 'CN' } as const satisfies Record<string, TranslationPack>;
/** An operator's dialogue in another language, asked for only when its voice pack is chosen. */
export const captionsData: PageBuilder<Captions, { id: string; locale: keyof typeof captionLocales }> = async (records, { id, locale }) => {
  const record = await archiveOf(records, id);
  const code = captionLocales[locale];
  return record && { code, lines: Object.fromEntries(record.lines.flatMap(({ id, translations }) => translations?.[code] ? [[id, translations[code]]] : [])) };
};

/** `type` is the record's kind (the chip); `owner` is what it belongs to, under its name. */
export interface Destination { href: string; image: string; name: string; type: string; owner?: string }

/** The header's search, requested only when its dialog opens. */
export async function searchIndex(records: PageRecords): Promise<Destination[]> {
  const [catalogue, reference, list] = await Promise.all([catalogueOf(records), referenceOf(records), albumsOf(records)]);
  const operators = operatorsOf(catalogue).flatMap(({ id, name, image, details }) => {
    const href = operatorPath(name);
    const voices = Object.entries(reference?.operators[id]?.voices ?? {});
    return [
      { href, name, image, type: 'Operator' },
      ...details.skills.map(skill => ({ href: `${href}?skill=${skill.kind}`, name: skill.name, image, type: 'Skill', owner: name })),
      ...voices.filter(([, actor]) => !!actor).map(([language, actor]) => ({
        href: `${href}?voice=${actorPack(language)}#voiceLines`, name: actor, image, type: 'Voice actor', owner: `${name} · ${language}`,
      })),
    ];
  });
  const weapons = weaponsOf(reference).map(({ id, name, image }) => ({
    name, href: `/weapons?item=${encodeURIComponent(id)}`, type: 'Weapon', image,
  }));
  const archive = sectionKeys.flatMap(section =>
    catalogue[section].map(({ name, id, image }) => ({
      href: section === 'patches' ? versionPath(id) : `/archive?section=${section}&item=${encodeURIComponent(id)}`, name,
      image: encodeAssetPath(image), type: section === 'maps' ? 'Map art' : archiveSections[section],
    })));
  const map = {
    name: 'Interactive map', type: 'Maps', href: '/archive?section=maps', image: encodeAssetPath(catalogue.maps[0].image),
  };
  const tools: Destination[] = skportTools.map(({ title, href, detail }) => ({
    name: title, href, owner: detail, type: 'Tool', image: '/essential-icons/Arkpedia.webp',
  }));
  const build = await buildRecord(records);
  const gear = (build?.gear ?? []).map(({ id, name, image }) => ({
    name, href: `/gear?item=${encodeURIComponent(id)}`, type: 'Gear', image,
  }));
  if (build) {
    tools.push({ name: 'Gear', href: '/gear', type: 'Database', owner: 'Equipment sets and stats', image: gear[0]?.image || '/essential-icons/Arkpedia.webp' });
  }
  return [...operators, ...weapons, ...featuredAlbums(list), map, ...tools, ...archive, ...gear];
}

export const versionSlugs = async (records: PageRecords) => (await catalogueOf(records)).patches.map(patch => versionSlug(patch.version));

export interface VersionProps {
  patch: Catalogue['patches'][number];
  previous: string | null;
  next: string | null;
  calendar: Calendar | null;
  start: string | null;
  end: string | null;
  notice: string | null;
  operators: (Face & { id: string })[];
  weapons: Pick<Weapon, 'id' | 'name' | 'type' | 'rarity' | 'image'>[];
  areas: Artwork[];
  bosses: Artwork[];
  stories: (Highlight & { art: Artwork | null })[];
  highlights: Highlight[];
}

export const versionData: PageBuilder<VersionProps, string> = async (records, slug) => {
  const catalogue = await catalogueOf(records);
  const index = catalogue.patches.findIndex(x => versionSlug(x.version) === slug);
  const patch = catalogue.patches[index];
  if (!patch) return null;
  const [guide, calendar, reference] = await Promise.all([
    records.read<{ versions: Patch[] }>('endfield-patches.json'), eventsOf(records), referenceOf(records),
  ]);
  const changes = guide?.versions.find(x => x.version === patch.version);
  const schedule = calendar?.versions.find(x => x.version === patch.version);
  const faces = facesOf(operatorsOf(catalogue));
  const weapons = weaponsOf(reference);
  const findArt = (art: Artwork[], id: string) => {
    const item = art.find(x => x.id === id);
    return item ? [{ ...item, image: encodeAssetPath(item.image) }] : [];
  };
  const stories = catalogue.stories.filter(x => x.version === patch.version);
  return {
    patch: { ...patch, image: encodeAssetPath(patch.image) },
    previous: catalogue.patches[index - 1]?.version ?? null,
    next: catalogue.patches[index + 1]?.version ?? null,
    calendar: schedule ? { versions: [schedule] } : null,
    start: changes?.start ?? null, end: changes?.end ?? null,
    notice: changes?.notice?.startsWith('https://endfield.gryphline.com/') ? changes.notice : null,
    operators: (changes?.operators ?? []).flatMap(id => faces[id] ? [{ id, ...faces[id] }] : []),
    weapons: (changes?.weapons ?? []).flatMap(id => {
      const weapon = weapons.find(x => x.id === id);
      return weapon ? [{ id, name: weapon.name, image: weapon.image, rarity: weapon.rarity, type: weapon.type }] : [];
    }),
    areas: (changes?.areas ?? []).flatMap(id => findArt(catalogue.maps, id)),
    bosses: (changes?.bosses ?? []).flatMap(id => findArt(catalogue.bosses, id)),
    stories: changes?.stories.map(({ title, description, imageId }) =>
      ({ title, description, art: imageId ? findArt(stories, imageId)[0] ?? null : null })) ??
      stories.map(x => ({ title: x.name, description: '', art: findArt(stories, x.id)[0] })),
    highlights: changes?.highlights ?? [],
  };
};
