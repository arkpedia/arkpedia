import type { Artwork } from './archive';
import type { Operator } from './operators';
import type { Highlight } from './versions';

interface SkinPrice { origeometry: number; usd: number }
interface SkinOffer {
  type: 'login' | 'bundle';
  source: string;
  priceSource?: string;
  discount: SkinPrice;
  regular: SkinPrice;
}

export interface SkinRecord {
  id: string;
  operatorId: string;
  accessoryTitle?: string;
  weaponShellGuideTitle?: string;
  version: string;
  name?: string;
  image?: string;
  artwork?: string;
  obtain?: string;
  details?: string;
  offer?: SkinOffer;
  source?: string;
  guide?: string;
  portrait?: string;
  weaponShell?: string;
}

export interface Skin extends Artwork {
  operator: string;
  accessory?: Highlight;
  weaponShellGuide?: Highlight;
  icon: string;
  artwork?: string;
  portrait?: string;
  weaponShell?: string;
  version: string;
  obtain?: string;
  details?: string;
  offer?: SkinOffer;
  source: string | null;
  guide?: string;
}

const officialSource = (url?: string) =>
  !!url && /^https:\/\/(?:www\.youtube\.com\/watch\?v=|endfield\.gryphline\.com\/)/.test(url);

export const skinPrice = ({ origeometry, usd }: SkinPrice) => `${origeometry} Origeometries or $${usd.toFixed(2)}`;

export const skinOfferLabel = (offer: SkinOffer) => offer.type === 'login' ? 'Free login gift' : skinPrice(offer.discount);

/** Never substitute an operator portrait, potential or story cover for outfit art. */
export function skinGallery(records: SkinRecord[], operators: Operator[], hasArt: (path: string) => boolean,
  findHighlight?: (version: string, title: string) => Highlight | undefined): Skin[] {
  return records.flatMap(({ id, operatorId, name, image, artwork, version, obtain, details, offer, source, guide, portrait, weaponShell, accessoryTitle, weaponShellGuideTitle }) => {
    const owner = operators.find(op => op.id === operatorId);
    if (!owner || !/^[a-z0-9_-]+$/.test(id)) return [];
    const accessory = accessoryTitle && findHighlight?.(version, accessoryTitle);
    const weaponShellGuide = weaponShellGuideTitle && findHighlight?.(version, weaponShellGuideTitle);
    return [{
      id, operator: owner.name, icon: owner.image, version, name: name || `${owner.name} skin`,
      image: image === `/endfield/skins/${id}.webp` && hasArt(image) ? image : '',
      ...(artwork === `/endfield/skins/${id}-artwork.webp` && hasArt(artwork) && { artwork }),
      ...(portrait && { portrait }), ...(weaponShell && { weaponShell }),
      ...(weaponShellGuide && { weaponShellGuide }),
      ...(obtain && { obtain }), ...(details && { details }), ...(accessory && { accessory }),
      ...(offer && officialSource(offer.source) && {
        offer: { ...offer, priceSource: officialSource(offer.priceSource) ? offer.priceSource : offer.source },
      }),
      ...(guide?.startsWith('https://endfield.gryphline.com/') && { guide }),
      source: source && officialSource(source) ? source : null,
    }];
  });
}
