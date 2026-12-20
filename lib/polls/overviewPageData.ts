import { packPageProps } from '@/lib/content/pageRows';
import { artPath, TIER_RARITIES } from '@/lib/tier-list/catalogue';
import type { MakerSample } from '@/lib/tier-list/makerSamples';
import type { PollBanner, PollPortrait } from './pull-poll';
import type { PollSkin } from './skin-poll';

export interface PollLeader {
  id: string;
  name: string;
  operator?: string;
  image: string | null;
  rank: number;
  href?: string;
}

export interface PollOverviewProps {
  now: number;
  pullBanners?: PollBanner[];
  pullPortraits?: Record<string, PollPortrait>;
  showcase: { image: string; name: string; operator: string }[];
  previousArt: string[];
  skins?: PollSkin[];
  previousLeaders?: PollLeader[];
  makerSamples?: MakerSample[];
}

type OverviewWire = Omit<PollOverviewProps, 'skins' | 'pullPortraits'> & {
  __pollArt: true;
  skins: (Omit<PollSkin, 'image'> & { image: PollSkin['image'] | number })[];
};

export function encodePollProps(props: PollOverviewProps) {
  if (!Array.isArray(props.skins) || props.skins.some(skin =>
    !skin || (skin.image !== null && typeof skin.image !== 'string'))) return props;

  // The overview uses saved picks for progress only. Its banner art has no
  // verdict stamp, the only part of BannerArt that consults portraits.
  const { pullPortraits, ...overview } = props;
  const skins = props.skins.map(skin => {
    const rarity = TIER_RARITIES.find(stars => skin.image === artPath(skin.operator, stars, skin.name));
    return rarity ? { ...skin, image: rarity } : skin;
  });
  const wire: OverviewWire = { ...overview, skins, __pollArt: true };
  return packPageProps(wire, ['skins', 'pullBanners']);
}

/** Runs after the common row decoder. Older pages already carry complete artwork paths. */
export function restorePollProps(props: PollOverviewProps | OverviewWire): PollOverviewProps {
  if (!('__pollArt' in props)) return props;
  const { __pollArt, ...overview } = props;
  return {
    ...overview,
    skins: props.skins.map(skin => ({
      ...skin,
      image: typeof skin.image === 'number' ? artPath(skin.operator, skin.image, skin.name) : skin.image,
    })),
  };
}
