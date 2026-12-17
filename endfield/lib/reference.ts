import { existsSync, readFileSync } from 'node:fs';
import type { OperatorRecord } from './records';
import { resolve } from 'node:path';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { readCalendar, type Calendar } from './calendar';
import { cleanNews, type NewsPost } from './news';
import { potentialUrl, type PotentialArt } from './media';

export interface OperatorProfile {
  weaponType: string;
  primary: string;
  secondary: string;
  tags: string[];
  voices: Record<string, string>;
  profile: string;
  potentialArt?: PotentialArt[];
}

export interface Weapon {
  id: string;
  name: string;
  type: string;
  rarity: number;
  image: string;
  maxLevel: number;
  baseAtk: number;
  maxAtk: number;
  description: string;
  skills: { name: string; description: string }[];
}

interface Reference { operators: Record<string, OperatorProfile>; weapons: Weapon[] }

// The Next CLI runs in endfield/, while repository tests run at the app root.
const root = existsSync('endfield/next.config.js') ? '.' : '..';

function snapshot<T>(...parts: string[]): T | null {
  const path = resolve(root, 'data', ...parts);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

// Earlier data releases only carry the operator and music catalogues.
export function readReference() {
  return snapshot<Reference>('endfield-reference.json');
}

export function readWeapons(): Weapon[] {
  return (readReference()?.weapons ?? []).map(weapon => ({ ...weapon, image: encodeAssetPath(weapon.image) }));
}

/** Only offer verified files actually staged for this export. */
export function readOperatorProfile(id: string): OperatorProfile | null {
  const profile = readReference()?.operators[id];
  if (!profile) return null;
  const staged = (url: string) => existsSync(resolve(root, 'endfield/public', url.slice(1)));
  const potentialArt = (profile.potentialArt ?? []).flatMap(art => {
    if (!staged(potentialUrl(art.id))) return [];
    const thumbnail = potentialUrl(art.id, true);
    return [staged(thumbnail) ? { ...art, thumbnail } : art];
  });
  return { ...profile, potentialArt };
}

// Read exactly one file at static generation time. Other operators' archives stay out of this page.
export function readOperatorRecord(id: string) {
  if (!/^chr_[a-z0-9_]+$/i.test(id)) throw new Error(`Invalid operator id ${id}`);
  const record = snapshot<OperatorRecord>('endfield-operators', `${id}.json`);
  if (record && record.id !== id) throw new Error(`Mismatched archive for ${id}`);
  return record;
}

export function readNews(): NewsPost[] {
  const posts = snapshot<{ posts: NewsPost[] }>('endfield-news.json')?.posts ?? [];
  const clean = cleanNews(posts);
  // The build is the place to hear about a bad record: a reader's page only leaves it out.
  if (clean.length !== posts.length) {
    const bad = posts.find(post => !clean.some(({ id }) => id === post.id));
    throw new Error(`Invalid official news record ${bad?.id}`);
  }
  return clean;
}

/** Null before the importer's first endfield-events run: the pages then wait for www's copy. */
export function readEvents(): Calendar | null {
  const value = snapshot<Calendar>('endfield-events.json');
  return value && readCalendar(value);
}
