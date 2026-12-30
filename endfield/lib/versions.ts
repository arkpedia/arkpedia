import type { NewsPost } from './news';
import { endOf, startOf, statusOf, type Version } from './calendar';
import { HOUR_MS } from '@/lib/time/servers.mjs';
import { servers, type Server } from './server';

// Dotted paths below /endfield/ are media URLs on the main site.
export const versionSlug = (version: string) => version.replaceAll('.', '-');
export const versionPath = (version: string) => `/versions/${encodeURIComponent(versionSlug(version))}`;

export interface VersionVideo {
  version: string;
  youtubeId: string;
  kind: 'livestream' | 'preview' | 'trailer';
  startsAt?: string;
}

export const previewPath = (video: VersionVideo) => `/endfield/previews/${video.youtubeId}.webp`;
export const videoThumbnail = (video: VersionVideo, hasArt?: (path: string) => boolean) =>
  hasArt?.(previewPath(video)) ? previewPath(video) : `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`;

// A broadcast announcement isn't the update. Prefer the notes, even when a
// lower-priority article was pinned or published later.
const updateKinds = [
  'Version Update Notes', 'Version Pre-Download & Update Notice',
  'Version Update & Maintenance Preview', 'New Version Guide Page Release Details',
];
const normalize = (text: string) => text.replaceAll('’', "'").toLowerCase().trim();
export function versionUpdate(title: string, posts: NewsPost[]) {
  for (const kind of updateKinds) {
    const expected = normalize(`[${title}] ${kind}`);
    const match = posts.find(post => normalize(post.title) === expected);
    if (match) return match;
  }
  return null;
}

export const highlightGroups = ['headhunting', 'events', 'pass', 'equipment', 'gameplay', 'quality'] as const;
export type HighlightGroup = typeof highlightGroups[number];
interface PreviewCopy { summary?: string; amount?: string }
export interface CatalogueTile {
  name: string; href: string; image: string; rarity: number;
  type?: string; element?: string; profession?: string;
}
export interface Highlight extends PreviewCopy, RewardList {
  /** Sign-ins that finish when maintenance starts can close before launch. */
  preUpdate?: boolean;
  /** Avoid adding rows to older readers that number every compactTitle in order. */
  rewardTitle?: string;
  rewardId?: string;
  endsAt?: string;
  /** One source slide can cover activities with different dates and amounts. */
  rewardRows?: { title: string; when?: string; items: RewardItem[] }[];
  targets?: { id?: string; name: string }[];
  catalogue?: CatalogueTile[];
  title: string; description: string; image?: string; source?: string; showcase?: string; group?: HighlightGroup;
  element?: string; profession?: string; rarity?: number; type?: string; tile?: string;
}

export function guideSections(highlights: Highlight[], program: Highlight[]) {
  const sections = highlightGroups.map(group => ({ group, items: highlights.filter(item => item.group === group) }));
  // Keep old highlights and new categories readable on releases without a matching group.
  return [
    ...sections,
    { group: 'highlights' as const, items: highlights.filter(item => !item.group || !highlightGroups.includes(item.group)) },
    { group: 'program' as const, items: program },
  ].filter(section => section.items.length);
}
export interface RewardItem {
  label: string;
  amount: string;
  icon?: string;
}
export interface RewardList {
  items?: RewardItem[];
  compactTitle?: string;
  when?: string;
}
export interface Registration extends PreviewCopy, RewardList {
  url: string;
  source: string;
  endsAt: string;
  description: string;
  details?: string;
  image?: string;
}
export interface VersionReward extends Highlight {
  code?: string; redeemSteps?: string; notesOnly?: boolean; selector?: boolean;
}

/** Keep published fragment IDs even when the free picks sit beside the login gift.
 * A compact title opts an activity into the listing. Other drops (e.g. equipment
 * also awarded by an event) remain on their own detail page only. */
export function guideRewardRows(rewards: VersionReward[], activities: Highlight[]) {
  const [first, ...rest] = rewards.filter(item => !item.code && !item.notesOnly)
    .map((item, index) => ({ id: index ? `reward-${index}` : 'anniversary', detail: item,
      title: item.selector ? item.title : item.compactTitle || item.title, when: item.when, items: item.items }));
  const gifts = first ? [first, ...rest.filter(row => row.detail.selector), ...rest.filter(row => !row.detail.selector)] : [];
  const extra = activities.flatMap(detail => {
    const rows = detail.rewardRows?.length ? detail.rewardRows
      : detail.compactTitle && detail.items?.length ? [{ title: detail.compactTitle, when: detail.when, items: detail.items }] : [];
    return rows.map(row => ({ ...row, detail }));
  });
  // Keep the original numbered activity links when a sign-in expires or a
  // new activity is inserted. New sources can provide their own stable key.
  const counts = new Map<string, number>();
  const activitiesWithIds = extra.map(row => {
    const key = row.detail.rewardId ?? (row.detail.preUpdate ? 'preupdate' : 'activity');
    const index = counts.get(key) ?? 0;
    counts.set(key, index + 1);
    return { ...row, id: `${key}-${index}` };
  });
  return [...activitiesWithIds.filter(row => row.detail.preUpdate), ...gifts,
    ...activitiesWithIds.filter(row => !row.detail.preUpdate)];
}

// The registration cutoff is unrelated to pre-maintenance codes. A date without a
// time only tells us when launch day has passed in the publisher’s calendar.
export function previewCodeVisible(now: number, endsAt: string | undefined, start: string | null, launchDate: string | null) {
  if (endsAt) return now < Date.parse(endsAt);
  if (start && start.includes('T') && Number.isFinite(Date.parse(start))) return now < Date.parse(start);
  return !launchDate || new Date(now + servers.asia.offset * HOUR_MS).toISOString().slice(0, 10) <= launchDate;
}

export type AnnouncementKind = 'operators' | 'weapons' | 'areas' | 'bosses';

/** Version preview slides belong to this guide only, never to the operator or weapon catalogue. */
export const previewSlide = (version: string, image?: string): image is string =>
  !!image && image.startsWith(`/endfield/patches/${version}/`) && /^\/endfield\/patches\/\d+\.\d+\/[a-z0-9_-]+\.webp$/.test(image);

export const rewardIcon = (image?: string): image is string =>
  !!image && /^\/endfield\/(?:[a-zA-Z0-9_-]+(?:\.\d+)?\/)+[a-zA-Z0-9_-]+\.webp$/.test(image);

/** Clean preview art is optional. The original slide stays available for zoom. */
export const previewTile = (version: string, image?: string) =>
  previewSlide(version, image) ? image.replace(/\.webp$/, '-tile.webp') : undefined;
export const oroberylIcon = (version: string) => `/endfield/patches/${version}/oroberyl.webp`;

/** Editorial additions only. A rerun or an earlier rate-up is not a new operator. */
export interface Patch {
  version: string;
  notice: string;
  launchDate?: string;
  trailerId?: string;
  registration?: Registration;
  rewards?: VersionReward[];
  paidOffers?: Highlight[];
  announced?: Partial<Record<AnnouncementKind, Highlight[]>>;
  start?: string;
  end?: string;
  operators: string[];
  weapons: string[];
  areas: string[];
  bosses?: string[];
  stories: (Highlight & { imageId?: string })[];
  highlights: Highlight[];
  program?: Highlight[];
}

/** An announcement with only artwork, a title or a stream keeps the homepage player. */
export function versionGuide(guide: { versions: Patch[]; previews?: Patch[] } | null, version: string) {
  const full = guide?.versions.find(item => item.version === version);
  const preview = guide?.previews?.find(item => item.version === version && (item.stories.length || item.highlights.length || item.rewards?.length ||
    Object.values(item.announced ?? {}).some(items => items.length)));
  if (!preview || !full) return full ?? preview;
  // A launch record can arrive before all the announced items do. Retain the
  // guide, applying live dates, roster and any newer editorial descriptions.
  const combine = <T extends Highlight>(older: T[], newer: T[]) =>
    [...new Map([...older, ...newer].map(row => [row.title, row])).values()];
  return {
    ...preview, ...full,
    announced: { ...preview.announced, ...full.announced },
    stories: combine(preview.stories, full.stories),
    highlights: combine(preview.highlights, full.highlights),
  };
}

/** Upcoming activities first, followed by those ending soonest. History reads in launch order.
 * Banners have a separate timeline on the calendar. */
export function activities(schedule: Version, server: Server, now: number) {
  const historical = now >= Date.parse(schedule.end);
  const order = { upcoming: 0, live: 1, ended: 2 };
  return schedule.entries.filter(x => x.group === 'event' || x.group === 'gameplay')
    .sort((a, b) => {
      if (historical) return startOf(a, server) - startOf(b, server);
      const left = statusOf(a, server, now);
      const right = statusOf(b, server, now);
      return order[left] - order[right] ||
        (left === 'live' && ((endOf(a, server) ?? Infinity) - (endOf(b, server) ?? Infinity))) ||
        startOf(a, server) - startOf(b, server);
    });
}
