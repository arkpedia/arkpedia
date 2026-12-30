import { SKILL_KINDS } from '@/lib/tier-list/endfieldPreview';
import type { BuildData, BuildSkill } from './build';
import { rewardIcon, type RewardItem, type RewardList, type CatalogueTile, oroberylIcon, previewSlide, previewTile, versionGuide, versionPath, versionSlug, versionUpdate, videoThumbnail, type VersionVideo, type Highlight, type Patch, type Registration, type VersionReward, type AnnouncementKind } from './versions';
import { skinGallery, type Skin, type SkinRecord } from './skins';
import { skportTools } from './skport';
import type albums from '@/data/endfield-albums.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { archiveSections, sectionKeys, type Artwork, type Section } from './archive';
import { narrativeArtwork, type StoryLink } from './operatorStories';
import { bannersOnly, readCalendar, type Calendar, type Face } from './calendar';
import { facesOf, operatorsOf, type Catalogue } from './catalogue';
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

const patchGuide = (records: PageRecords) => records.read<{
  versions: Patch[];
  previews?: Patch[];
  videos?: VersionVideo[];
  operatorStories?: StoryLink[];
  skins?: SkinRecord[];
}>('endfield-patches.json');
type Guide = Awaited<ReturnType<typeof patchGuide>>;
const videoFor = (guide: Guide, version: string) =>
  guide?.videos?.find(video => video.version === version && /^[a-zA-Z0-9_-]{11}$/.test(video.youtubeId)) ?? null;

// An announced title, image or preview alone never creates a detail route.
// Keep the sitemap, search, version arrows and direct requests in agreement.
async function versionRows(records: PageRecords, catalogue: Catalogue, news?: NewsPost[], saved?: Guide) {
  const [guide, posts] = await Promise.all([saved === undefined ? patchGuide(records) : saved, news ?? newsOf(records)]);
  return catalogue.patches.map(patch => {
    const changes = versionGuide(guide, patch.version);
    // A preview can precede the official notes. Completed guides already pin their notice.
    const update = changes && !guide?.previews?.includes(changes) ? null : versionUpdate(patch.title, posts);
    return { patch, changes, update, published: !!(changes || update), video: videoFor(guide, patch.version) };
  });
}

export interface HomeProps {
  news: NewsPost[];
  calendar: Calendar | null;
  faces: Record<string, Face>;
  patches: { version: string; title: string; image: string; published: boolean; video: VersionVideo | null }[];
  music: { name: string; href: string; image: string }[];
  archive: { section: Section; name: string; item: Artwork; href: string }[];
}
export const homeData: PageBuilder<HomeProps> = async records => {
  const [catalogue, list, news, events] = await Promise.all([catalogueOf(records), albumsOf(records), newsOf(records), eventsOf(records)]);
  const [guide, hasArt] = await Promise.all([patchGuide(records), records.art()]);
  const rows = await versionRows(records, catalogue, news, guide);
  const pending = (guide?.videos ?? []).filter(video => !rows.some(row => row.patch.version === video.version)
    && /^\d+\.\d+$/.test(video.version) && videoFor(guide, video.version) === video);
  return {
    news: news.slice(0, 3), calendar: bannersOnly(events), faces: facesOf(operatorsOf(catalogue)),
    patches: [...pending.map(video => ({ version: video.version, title: '', image: videoThumbnail(video, hasArt), published: false, video })),
      ...rows.reverse().map(({ patch, published, video, update }) => ({
        version: patch.version, title: patch.title, published, video,
        image: hasArt(patch.image) ? patch.image : update?.cover || (video ? videoThumbnail(video, hasArt) : ''),
      }))],
    music: featuredAlbums(list).slice(0, 3),
    archive: (['stories', 'maps', 'bosses', 'gamemodes'] as const).map(section => ({
      section, name: section === 'maps' ? 'Interactive map' : archiveSections[section],
      item: { ...catalogue[section][0], image: encodeAssetPath(catalogue[section][0].image) }, href: `/archive?section=${section}`,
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

async function operatorStories(records: PageRecords, catalogue: Catalogue, hasArt: (path: string) => boolean, saved?: Guide) {
  const guide = saved === undefined ? await patchGuide(records) : saved;
  if (!guide?.operatorStories?.length) return [];
  const calendar = await eventsOf(records);
  return narrativeArtwork(catalogue, guide.operatorStories, calendar, hasArt);
}

const briefing = 'https://endfield.gryphline.com/version_briefing/latest';
const videoSource = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}(?:&t=\d+s)?$/;
function guideHighlight(version: string, item: Highlight, hasArt: (path: string) => boolean, latest: boolean): Highlight {
  const { title, description, image, group, summary, amount, profession, element } = item;
  const showcase = item.showcase && videoSource.test(item.showcase) ? item.showcase : undefined;
  // The official briefing points at the newest version. Keep older showcases stable.
  const source = !latest && item.source?.startsWith(briefing) ? showcase : item.source;
  return {
    title, description, ...(group && { group }),
    ...(summary && { summary }), ...(amount && { amount }),
    ...(profession && { profession }), ...(element && { element }),
    ...(previewSlide(version, image) && hasArt(image) && { image }),
    ...(source && (videoSource.test(source) || source.startsWith('https://endfield.gryphline.com/') ||
      /^https:\/\/x\.com\/AKEndfield\/status\/\d+$/.test(source)) && { source }),
    ...(showcase && showcase !== source && { showcase }),
  };
}

export interface SkinsProps { skins: (Skin & { guidePath?: string })[]; reveal: VersionVideo | null }
export const skinsData: PageBuilder<SkinsProps> = async records => {
  const [catalogue, guide, hasArt] = await Promise.all([catalogueOf(records), patchGuide(records), records.art()]);
  const rows = await versionRows(records, catalogue, undefined, guide);
  const published = rows.filter(row => row.published).map(row => row.patch.version);
  const skins = skinGallery(guide?.skins ?? [], operatorsOf(catalogue), hasArt, (version, title) => {
    const item = versionGuide(guide, version)?.highlights.find(highlight => highlight.title === title);
    return item && guideHighlight(version, item, hasArt, version === published.at(-1));
  }).map(skin => {
    if (skin.guide?.startsWith(briefing) && skin.version !== published.at(-1)) delete skin.guide;
    return published.includes(skin.version) ? { ...skin, guidePath: versionPath(skin.version) } : skin;
  });
  // Older releases may have the original announcement but no outfit records yet.
  const reveal = videoFor(guide, '2.0');
  return { skins, reveal: reveal?.kind === 'livestream' ? reveal : null };
};

export interface ArchiveProps { sections: Record<Section, Artwork[]> }
export const archiveData: PageBuilder<ArchiveProps> = async records => {
  const catalogue = await catalogueOf(records);
  const hasArt = await records.art();
  const sections = {} as ArchiveProps['sections'];
  for (const section of sectionKeys) {
    sections[section] = section === 'characterStories' ? await operatorStories(records, catalogue, hasArt)
      : catalogue[section].map(item => ({ ...item, image: encodeAssetPath(item.image) }));
  }
  sections.patches = sections.patches.filter(item => hasArt(item.image)).reverse();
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
  story: Artwork | null;
  hasSkins: boolean;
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
  const [reference, record, has, guide] = await Promise.all([referenceOf(records), archiveOf(records, operator.id), records.art(), patchGuide(records)]);
  const story = (await operatorStories(records, catalogue, has, guide)).find(entry => entry.operatorId === operator.id);
  return {
    operator, profile: profileOf(reference, operator.id, has), record: record && operatorPageRecord(record),
    directory: operators.map(({ name, image }) => ({ name, image })),
    hasSkins: !!guide?.skins?.some(skin => skin.operatorId === operator.id),
    story: story ? { id: story.id, name: story.name, image: story.image } : null,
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
  const roster = operatorsOf(catalogue);
  const operators = roster.flatMap(({ id, name, image, details }) => {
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
  const hasArt = await records.art();
  const guide = await patchGuide(records);
  const stories = await operatorStories(records, catalogue, hasArt, guide);
  const versions = (await versionRows(records, catalogue, undefined, guide)).filter(row => row.published);
  const published = new Map(versions.map(({ patch, update, video }) =>
    [patch.id, hasArt(patch.image) ? encodeAssetPath(patch.image) : update?.cover || (video ? videoThumbnail(video, hasArt) : '/essential-icons/Arkpedia.webp')]));
  const archive = sectionKeys.flatMap<Destination>(section => section === 'characterStories'
    ? stories.map(({ id, name, operator, image }) => ({
      href: `/archive?section=${section}&item=${encodeURIComponent(id)}`, name, owner: operator, image, type: archiveSections[section],
    }))
    : catalogue[section].filter(item => section !== 'patches' || published.has(item.id)).map(({ name, id, image }) => ({
      href: section === 'patches' ? versionPath(id) : `/archive?section=${section}&item=${encodeURIComponent(id)}`, name,
      image: section === 'patches' ? published.get(id)! : encodeAssetPath(image), type: section === 'maps' ? 'Map art' : archiveSections[section],
    })));
  for (const { patch, changes } of versions) {
    for (const [kind, items] of Object.entries(changes?.announced ?? {})) {
      for (const [index, item] of items.entries()) {
        archive.push({
          name: item.title, type: 'Preview', owner: patch.name,
          href: `${versionPath(patch.version)}#${kind}-${index}`,
          image: previewSlide(patch.version, item.image) && hasArt(item.image) ? item.image : published.get(patch.id)!,
        });
      }
    }
  }
  const map = {
    name: 'Interactive map', type: 'Maps', href: '/archive?section=maps', image: encodeAssetPath(catalogue.maps[0].image),
  };
  const tools: Destination[] = skportTools.map(({ title, href, detail }) => ({
    name: title, href, owner: detail, type: 'Tool', image: '/essential-icons/Arkpedia.webp',
  }));
  const skins = skinGallery(guide?.skins ?? [], roster, hasArt);
  if (skins.length) {
    tools.push({ name: 'Skins', href: '/skins', type: 'Database', owner: 'Operator outfits', image: skins[0].icon });
    for (const skin of skins) tools.push({
      name: skin.name, owner: skin.operator, type: 'Skin', image: skin.icon,
      href: skin.image ? `/skins?item=${skin.id}` : `/skins?q=${encodeURIComponent(skin.operator)}`,
    });
  }
  const build = await buildRecord(records);
  const gear = (build?.gear ?? []).map(({ id, name, image }) => ({
    name, href: `/gear?item=${encodeURIComponent(id)}`, type: 'Gear', image,
  }));
  if (build) {
    tools.push({ name: 'Gear', href: '/gear', type: 'Database', owner: 'Equipment sets and stats', image: gear[0]?.image || '/essential-icons/Arkpedia.webp' });
  }
  return [...operators, ...weapons, ...featuredAlbums(list), map, ...tools, ...archive, ...gear];
}

export const versionSlugs = async (records: PageRecords) =>
  (await versionRows(records, await catalogueOf(records))).filter(row => row.published).map(row => versionSlug(row.patch.version));

export interface VersionProps {
  patch: Catalogue['patches'][number];
  video: VersionVideo | null;
  update: NewsPost | null;
  hasArtwork: boolean;
  launchDate: string | null;
  registration: Registration | null;
  oroberyl?: string;
  rewards: VersionReward[];
  paidOffers: Highlight[];
  trailer: VersionVideo | null;
  announced: Record<AnnouncementKind, Highlight[]>;
  skins: Skin[];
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
  program: Highlight[];
}

export const versionData: PageBuilder<VersionProps, string> = async (records, slug) => {
  const catalogue = await catalogueOf(records);
  const guide = await patchGuide(records);
  const rows = (await versionRows(records, catalogue, undefined, guide)).filter(row => row.published);
  const index = rows.findIndex(row => versionSlug(row.patch.version) === slug);
  if (index < 0) return null;
  const { patch, video, changes, update } = rows[index];
  // Link the notes on a detailed preview without replacing the artwork with a news card.
  const notice = changes && update ? update.url : changes?.notice;
  const [calendar, reference, hasArt] = await Promise.all([eventsOf(records), referenceOf(records), records.art()]);
  const schedule = calendar?.versions.find(x => x.version === patch.version);
  const hasArtwork = hasArt(patch.image);
  const operators = operatorsOf(catalogue);
  const faces = facesOf(operators);
  const weapons = weaponsOf(reference);
  const findArt = (art: Artwork[], id: string) => {
    const item = art.find(x => x.id === id);
    return item ? [{ ...item, image: encodeAssetPath(item.image) }] : [];
  };
  const stories = catalogue.stories.filter(x => x.version === patch.version);
  const slide = (image?: string) => previewSlide(patch.version, image) && hasArt(image) ? { image } : {};
  const deadline = (date?: string): date is string =>
    !!date && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(date) && Number.isFinite(Date.parse(date));
  const drops = (items: RewardItem[]) => items.map(({ label, amount, icon }) => ({
    label, amount, ...(rewardIcon(icon) && hasArt(icon) && { icon }),
  }));
  const loot = ({ items, when, compactTitle }: RewardList) => ({
    ...(when && { when }), ...(compactTitle && { compactTitle }),
    ...(items?.length && { items: drops(items) }),
  });
  const signup = changes?.registration;
  const registration = signup?.url.startsWith('https://endfield.gryphline.com/version_briefing/') &&
    signup.source.startsWith('https://endfield.gryphline.com/') && deadline(signup.endsAt) ? {
      url: signup.url, source: signup.source, endsAt: signup.endsAt, description: signup.description,
      ...(signup.summary && { summary: signup.summary }), ...(signup.amount && { amount: signup.amount }),
      ...(signup.details && { details: signup.details }), ...slide(signup.image), ...loot(signup),
    } : null;
  const highlight = (item: Highlight) => guideHighlight(patch.version, item, hasArt, index === rows.length - 1);
  const activity = (item: Highlight) => ({
    ...highlight(item), ...loot({ ...item, compactTitle: item.rewardTitle ?? item.compactTitle }),
    ...(item.preUpdate && { preUpdate: true }),
    ...(item.rewardId && /^[a-z]+$/.test(item.rewardId) && { rewardId: item.rewardId }),
    ...(deadline(item.endsAt) && { endsAt: item.endsAt }),
    ...(item.rewardRows?.length && { rewardRows: item.rewardRows.map(({ title, when, items }) => ({
      title, ...(when && { when }), items: drops(items),
    })) }),
  });
  const skins = skinGallery((guide?.skins ?? []).filter(skin => skin.version === patch.version), operators, hasArt);
  const announced = (kind: AnnouncementKind): Highlight[] => {
    const entries = changes?.announced?.[kind] ?? [];
    const catalogue: (CatalogueTile & { id: string })[] = kind === 'operators'
      ? operators.map(({ id }) => ({ id, ...faces[id] }))
      : kind === 'weapons' ? weapons.map(({ id, name, rarity, type, image }) =>
        ({ id, name, rarity, type, image, href: `/weapons?item=${encodeURIComponent(id)}` })) : [];
    // Only catalogue rows can supply a link. Never construct an address from
    // an announcement. A shared pass slide can resolve one weapon at a time.
    const claimed = new Set<string>();
    const rows: Highlight[] = entries.map(item => {
      const tile = previewTile(patch.version, item.image);
      const links = (item.targets ?? [{ name: item.title }]).flatMap(target => {
        const matches = catalogue.filter(row => row.name === target.name && (!target.id || target.id === row.id));
        if (matches.length !== 1 || claimed.has(matches[0].id)) return [];
        const { id, ...link } = matches[0];
        claimed.add(id);
        return [link];
      });
      return {
        ...highlight(item),
        ...(links.length && { catalogue: links }),
        ...(tile && hasArt(tile) && { tile }),
        ...(item.rarity && Number.isInteger(item.rarity) && item.rarity > 0 && item.rarity <= 6 && { rarity: item.rarity }),
        ...(item.type && { type: item.type }),
      };
    });
    if (kind === 'operators' || kind === 'weapons') {
      // The released roster may include items without a preview slide.
      if (changes?.announced) for (const id of changes[kind]) {
        const match = catalogue.find(row => row.id === id);
        if (!match || claimed.has(id)) continue;
        const { id: matched, ...link } = match;
        claimed.add(matched);
        rows.push({ title: link.name, description: '', catalogue: [link] });
      }
    }
    return rows;
  };
  return {
    patch: { ...patch, image: !hasArtwork && video ? videoThumbnail(video, hasArt) : encodeAssetPath(patch.image) },
    video, hasArtwork, update: changes ? null : update, registration,
    ...(registration && hasArt(oroberylIcon(patch.version)) && { oroberyl: oroberylIcon(patch.version) }),
    paidOffers: changes?.paidOffers?.map(activity) ?? [],
    rewards: (changes?.rewards ?? []).map(item => ({
      ...highlight(item), ...loot(item),
      ...(item.image && skins.some(skin => skin.image === item.image) && { image: item.image }),
      ...(item.redeemSteps && { redeemSteps: item.redeemSteps }),
      ...(item.selector && { selector: true }), ...(item.notesOnly && { notesOnly: true }),
      ...(deadline(item.endsAt) && { endsAt: item.endsAt }),
      ...(item.code && { code: item.code }),
    })),
    launchDate: changes?.launchDate && /^\d{4}-\d{2}-\d{2}$/.test(changes.launchDate) && Number.isFinite(Date.parse(changes.launchDate)) ? changes.launchDate : null,
    trailer: changes?.trailerId && /^[\w-]{11}$/.test(changes.trailerId) && changes.trailerId !== video?.youtubeId
      ? { kind: 'trailer', version: patch.version, youtubeId: changes.trailerId } : null,
    announced: { operators: announced('operators'), weapons: announced('weapons'), areas: announced('areas'), bosses: announced('bosses') },
    skins,
    previous: rows[index - 1]?.patch.version ?? null,
    next: rows[index + 1]?.patch.version ?? null,
    calendar: schedule ? { versions: [schedule] } : null,
    start: changes?.start ?? null, end: changes?.end ?? null,
    notice: notice?.startsWith('https://endfield.gryphline.com/') && notice !== registration?.source ? notice : null,
    operators: (changes?.operators ?? []).flatMap(id => faces[id] ? [{ id, ...faces[id] }] : []),
    weapons: (changes?.weapons ?? []).flatMap(id => {
      const weapon = weapons.find(x => x.id === id);
      return weapon ? [{ id, name: weapon.name, image: weapon.image, rarity: weapon.rarity, type: weapon.type }] : [];
    }),
    areas: (changes?.areas ?? []).flatMap(id => findArt(catalogue.maps, id)),
    bosses: (changes?.bosses ?? []).flatMap(id => findArt(catalogue.bosses, id)),
    stories: changes?.stories.map(item =>
      ({ ...activity(item), art: item.imageId ? findArt(stories, item.imageId)[0] ?? null : null })) ??
      stories.map(x => ({ title: x.name, description: '', art: findArt(stories, x.id)[0] })),
    highlights: changes?.highlights.map(activity) ?? [],
    program: changes?.program?.map(activity) ?? [],
  };
};
