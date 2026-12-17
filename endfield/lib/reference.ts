import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { potentialUrl, type PotentialArt } from './media';

/* data/endfield-reference.json: what the extended tables add to an operator, and every weapon. */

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

export interface Reference { operators: Record<string, OperatorProfile>; weapons: Weapon[] }

export function weaponsOf(reference: Reference | null): Weapon[] {
  return (reference?.weapons ?? []).map(weapon => ({ ...weapon, image: encodeAssetPath(weapon.image) }));
}

/** Only offer the artwork that is there to show: a new operator's record can come before their pictures. */
export function profileOf(reference: Reference | null, id: string, has: (path: string) => boolean): OperatorProfile | null {
  const profile = reference?.operators[id];
  if (!profile) return null;
  const potentialArt = (profile.potentialArt ?? []).flatMap(art => {
    if (!has(potentialUrl(art.id))) return [];
    const thumbnail = potentialUrl(art.id, true);
    return [has(thumbnail) ? { ...art, thumbnail } : art];
  });
  return { ...profile, potentialArt };
}
